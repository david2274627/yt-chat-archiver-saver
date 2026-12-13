# T6-c：彈出視窗的優化面板 PoC（SPEC F-19 第 6 點，v61）

> 狀態：**實機驗收通過**（2026-12-13，審查十一 43.1，www 與 studio 彈出視窗）。降落時自動開的彈出視窗尚未遇到，仍待實機。
> （原狀態：模擬頁：邏輯檢查通過；真實結構待實機。）
> 程式碼：`src/popout-panel.js`（commit `fe6d2a7`）。測試：`tools/tests/test-popout-panel.html`（10 項）、`tools/tests/test-content-popout.html`（2 項）。

## 1. 為什麼不能沿用 F-10
嵌入式聊天室在 `ytd-live-chat-frame` 裡：面板插在 `iframe#chatframe` 前面，聊天室 iframe 用 `clip-path` 只露出底部互動區。

彈出視窗（`/live_chat?is_popout=1&v=…`，www 與 studio）本身就是聊天室頁面，**沒有外框、沒有可以裁切的 iframe**。改成在聊天室頁面裡蓋一層面板。

## 2. 做法
| 項目 | 做法 |
|---|---|
| 面板 | `<div id="ytcas-popout-panel">` 內含檢視器 iframe：`viewer.html?embed=1&host=popout&v=<videoId>` |
| 位置 | 掛在 `body`，`position: absolute`（**不用 fixed**，10.1 原則 6），`z-index: 2019`；左右＝`yt-live-chat-renderer` 的左右 |
| 上緣 | 頂部列（`yt-live-chat-header-renderer`）的下緣。**頂部列不蓋**：本套件的開關按鈕、YouTube 的 ⋮ 選單（F-12、參與者等）都留著 |
| 下緣 | 底部互動區的頂端。量測沿用嵌入式的 `chat-input.js`（`measure`：白名單、投票卡、`$` 流程、覆蓋層 60% 規則） |
| 彈窗 | 表符選單、購買流程展開 → 面板縮到彈窗上方 8px（與嵌入式 `clipState` 的 popup 規則相同） |
| 退讓 | 視窗高度 < 200px，或剩餘高度 < 80px（`$` 流程進行中除外）→ 面板隱藏、原生聊天室還原；頂部列按鈕顯示「聊天室太小，無法使用優化面板」 |
| 原生元素 | 面板開啟時以 `visibility: hidden` 隱藏 `#item-list` 與置頂列（`yt-live-chat-banner-manager`），投票卡照樣露出；**頂部列不隱藏**（嵌入式會隱藏） |
| 開關 | 預設開啟。頂部列按鈕在本頁切換（不經 top frame）；面板的「關閉優化面板」也可以關。關閉只對這次頁面有效 |
| 時間軸 | 沒有播放器：不送 `VOD_TIME`，面板一律跟隨最新。時間碼按下去以新分頁開 watch 頁（`host=popout`） |
| 收錄 | 不受影響（擷取、修剪、F-12 照舊）。收錄狀態直接轉給面板（`CAPTURE_STATUS`） |
| 範圍 | 只在直播的彈出視窗（`/live_chat`，網址有 `v`）啟用。`/live_chat_replay` 的彈出視窗不啟用 |

### 觸發與更新
- `chat-input.js` 的 `create`（ResizeObserver、投票搬動的 MutationObserver、點擊／按鍵後、500ms 保底輪詢）照舊運作。量到的 `CHAT_INPUT_STATE` 直接交給本頁的控制器，不走 `postMessage`。
- 另有視窗 `resize` 與每秒一次的看門狗，處理頂部列高度與 renderer 位置的變化。

### studio 網域
- 面板 iframe 的父頁是 `https://studio.youtube.com`。檢視器以 `location.ancestorOrigins[0]` 判斷父頁，允許清單是 `C.PANEL_HOST_ORIGINS`（www、studio），其他一律當成 www。`theme.js` 同步改為接受 studio。
- `web_accessible_resources.matches` 加了 `https://studio.youtube.com/*`。Chrome 規定這裡的路徑只能寫 `/*`，所以是整個 studio 網域都**可以內嵌** `viewer.html`。
  - 內嵌網址是 `use_dynamic_url` 產生的動態網址，其他網頁無法預先知道。
  - `content_scripts` 與 `host_permissions` 仍只有 `studio.youtube.com/live_chat*`。
- **已決定**（使用者 2026-12-13 21:16，審查十一 43.1）：接受上述 `web_accessible_resources` 範圍。

## 3. 驗收（SPEC 第 8 節 T6-c）與模擬頁結果
| 驗收項目 | 模擬頁 | 實機 |
|---|---|---|
| 可以打字（輸入列上面沒有面板） | ✅ `elementFromPoint` 在輸入列範圍點到的是原生元素 | ✅ 2026-12-13 |
| 可以開 `$`、表符選單 | ✅ `$` 流程時面板跟著縮、表符選單時進入 popup 模式 | ✅ 2026-12-13 |
| 面板可捲動、點擊 | ✅ 訊息列表範圍點到的是面板 iframe | ✅ 2026-12-13（捲動、點名字、點時間碼） |
| 投票卡露出 | ✅ 面板下緣移到投票卡上方，投票卡可點 | ✅ 2026-12-13 |
| 頂部列按鈕關閉／開啟 | ✅ 真實 `content.js` 以彈出視窗身分載入 | ✅ 2026-12-13 |
| 自動開的彈出視窗（降落）也有面板 | 同一程式路徑（`is_popout=1&v=`） | 待測（降落還沒遇到） |
| 視窗很矮時退讓、恢復 | ✅ | ✅ 2026-12-13 |
| 深淺色跟隨 | — | ✅ 2026-12-13 |
| studio 彈出視窗 | — | ✅ 2026-12-13 |

## 4. 待實機確認
> 2026-12-13 實測結果：第 2、3、4、5 點已確認沒有問題（跑馬燈沒有被蓋住；深淺色跟隨；`$`、表符選單正常；studio 面板可以載入）。第 1、6 點使用上沒有發現問題。

1. 彈出視窗的 `body` 是否會捲動（目前以 `scrollX`／`scrollY` 換算；不會捲動就沒有影響）。
2. 頂部列高度。實機若有 `#ticker`（超級留言跑馬燈）在頂部列下方，會被面板蓋住；面板本身有超級留言篩選。
3. 深色模式：彈出視窗的 `<html>` 是否有 `dark` 屬性。目前只看這個屬性，面板外觀設定為「自動」時，跟隨它。
4. 表符選單、`$` 選單在彈出視窗中的位置（嵌入式已驗證，彈出視窗沿用同一套選擇器）。
5. studio 彈出視窗中，面板 iframe 是否能載入（`ancestorOrigins` 是否為 studio）。
6. 視窗縮放時的反應速度：ResizeObserver＋看門狗（最慢 1 秒）。

## 5. 診斷
- P6 `popout-panel-open`／`popout-panel-close`／`popout-panel-pause`／`popout-panel-resume`、`popout-layout`（`mode`：input／popup／none／small）。只有原因代碼與數字。
- P7 `zone-structure`：與嵌入式相同，彈出視窗也會記。
