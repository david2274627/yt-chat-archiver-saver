# 2026-12-12 T6-c：彈出視窗的優化面板（PoC）＋ v60 小修

> 依據：`docs/review-2026-11-17.md` 第 42～42.5 節。規格升為 **v61**。
> v60 小修的細節在 `docs/reports/2026-11-30-t7a-backend.md` 的「v60」一節；本報告的實測步驟與回報格式**一併涵蓋 v60**。

## 摘要
- **v60 小修（A～E）已完成**：
  - `imageHosts()`。
  - 超級貼圖／禮物延遲補送改用自己的額度。原本和頭像共用 60 個監看額度，大型直播時被頭像用完，**這可能就是貼圖存成空字串的原因**。
  - 舊網址 `viewer.html` 自動導向後台。
  - 投票展開／收合只記開始與停止。
  - `test-chat-input` 不再依賴 ResizeObserver。
- **T6-c 彈出視窗的優化面板 PoC 已完成**：
  - 面板蓋在訊息列表範圍：上緣是頂部列下緣，下緣是底部互動區上緣。
  - 輸入列、`$`、表符選單、投票卡都不蓋，頂部列也保留。
  - www、studio 與降落自動開的彈出視窗走同一條路。
  - 記錄在 `docs/poc-popout-panel.md`。
  - 依賴 YouTube 結構的部分都是「**模擬頁：邏輯檢查通過；真實結構待實機**」。
- **42.4（重播時合併自己送出的暫時 id 紀錄）這一輪沒有做**，排在下一輪。依指示「T6-c 完成後寫報告，然後 ⏸」，在這裡停下。
- 自動測試全部通過，含新的 `test-popout-panel` 10／10 與 `test-content-popout` 2／2。
- 已推送到 `main`。

## Commit
| commit | 內容 |
|---|---|
| `1c8f58d` | 審查十一第 42～42.5 節、診斷摘要 12-11（docs） |
| `6ca0ba3` | v60 B：`viewer.html` 以頂層頁面開啟時導向 `backend.html` |
| `744230e` | v60 C、D：投票展開／收合只記開始與停止；`scan` 也比對大小 |
| `44b54c2` | v60 A：`imageHosts()`、超級貼圖／禮物延遲補送的獨立額度、`CAPTURE_REV` 60 |
| `eb0f7e3` | v60 文件：SPEC v60、CHANGELOG、測試清單、dom-notes 2.11、v60 報告一節 |
| `fe6d2a7` | **T6-c**：`src/popout-panel.js`、content／viewer／theme／manifest、測試 |
| `740e9e3` | T6-c：P6 紀錄名稱修正 |
| （本 commit） | SPEC v61、`docs/poc-popout-panel.md`、CHANGELOG、測試清單、dom-notes 5.4、本報告 |

## T6-c 做法（細節見 `docs/poc-popout-panel.md`）
- 彈出視窗沒有外框可裁切，所以在聊天室頁面裡**蓋一層面板**。
  - 面板是 `body` 底下的 `position: absolute` 元素，沒有用 `position: fixed`。
  - 左右對齊聊天室。
- **上緣是頂部列的下緣**：頂部列不蓋，本套件的開關按鈕和 YouTube 的 ⋮ 選單都在。嵌入式面板會蓋住頂部列，這是兩者的差別。
- **下緣是底部互動區的頂端**，沿用嵌入式的量測（輸入列、`$`、投票卡、購買流程）。
  - 表符選單或購買流程展開時，面板縮到選單上方。
  - 原生置頂列和嵌入式一樣隱藏（置頂內容看面板的置頂卡），所以面板多出那一段高度。
- **退讓**：視窗矮於 200px，或面板剩不到 80px（`$` 流程中除外）時，面板隱藏、原生聊天室還原，頂部列按鈕變灰。
- **開關**：預設開啟。頂部列按鈕或面板的「關閉優化面板」都可以關，關閉只對這次頁面有效。
- **時間碼**：沒有播放器，面板一律跟隨最新；點時間碼會以新分頁開那部影片的 watch 頁。
- **studio**：面板裡的檢視器會辨認父頁是 www 還是 studio。
  - 為了讓 studio 的彈出視窗能內嵌面板，`web_accessible_resources` 加了 `https://studio.youtube.com/*`。
  - Chrome 只允許寫 `/*`，所以等於整個 studio 網域都**可以內嵌**面板頁。面板頁用的是每次都不同的動態網址，其他網頁猜不到。
  - 收錄的權限沒有放寬，仍只有 `studio.youtube.com/live_chat*`。**如果你不希望這樣，請告訴我，可以改成 studio 不顯示面板。**
- 只在直播的彈出視窗啟用。`/live_chat_replay` 的彈出視窗不啟用。

## 驗證（自動，以不快取的本機伺服器 `127.0.0.1` 重新讀取）
| 測試頁 | 結果 |
|---|---|
| `test-popout-panel.html`（新） | ✅ 10／10 |
| `test-content-popout.html`（新） | ✅ 2／2 |
| `test-viewer.html` | ✅ 65／65（新增 `hostOrigin`） |
| `test-chat-input.html` | ✅ 13／13 |
| `test-content-chat.html`／`test-panel.html`／`test-e2e-panel.html` | ✅ 7／12／8 |
| `test-capture.html` | ✅ 65／65（修訂 61） |
| `test-db.html` | ✅ 89／89（重新注入清單含 `popout-panel.js`） |
| `test-sessions.html`／`test-diag-page.html` | ✅ 11／11 |
| `node tools/check-scope.js`（6 個檔案） | ✅ 沒有問題 |

`test-popout-panel` 用 `elementFromPoint` 檢查以下各點：
- 輸入列、投票卡範圍點到的是原生元素。
- 訊息列表範圍點到的是面板。
- 頂部列可以點。

這是「可打字、可點」的模擬。實際能否打字、開 `$` 要實機確認。

## 已結案（只記錄）
- 38.1／38.2 投票原地展開：142px、bottomZoneHeight 203、收合回到 101（dom-notes 2.11 已標已驗證）。
- 40 第 2 點補抓：requests 4、checked 10、ended 8、live 2、failed 0。
- 40.2 第 4 點／40.3：重新整理沒有 live-offline。
- 42.2：收合的投票列露出。
- 測試清單已標 ✅。

## 降落的判讀（42 E）
- 降落以 **P4** 的 `raid-popout` 判讀，**不需要勾 P6**（P6 的 `raid-popout` 與 P4 重複）。
- 但這一輪的彈出視窗面板紀錄在 **P6**（`popout-panel-open` 等）。測試彈出視窗面板時請勾 P6。

## 事件
- 寫測試時，一個 `cd` 讓工作目錄短暫停在 `tools/tests/popout-fixtures`。之後都改用絕對路徑，沒有寫錯位置。
- Claude 的瀏覽器面板自動開了一個 `file://` 的測試頁分頁（我沒有要求），已關閉，改在我自己的分頁以本機伺服器執行。
- `test-content-popout.html` 會把網址列改成 `/live_chat?is_popout=1&v=…`（模擬彈出視窗）。重新整理會 404，要重新開原網址（已寫在 `tools/tests/README.md`）。
- 測試伺服器 PID 28780 已依 PID 結束，我開的分頁已關閉。

## 實測步驟（依環境分組）
> 先按 🔄（**不要按「移除」**），已開著的 YouTube 分頁、彈出視窗都要重新整理。P1 應顯示 `rev 61`。
> 診斷記錄：彈出視窗面板請勾 **P6、P7**；投票請勾 P7；降落請勾 **P4**；斷線請勾 P4、P9、P10。

### 【不限】
1. 在 SW 的 Console 執行 `await YTCAS_BG.imageHosts()`，貼 `notAllowed` 和 `emptySticker`（v60 A）。
2. 在網址列開 `chrome-extension://<擴充功能 ID>/src/viewer.html?v=<某場>`：應自動變成後台（有側欄），並打開那一場（v60 B）。

### 【任何直播】彈出視窗的優化面板（T6-c）
3. 在聊天室 ⋮ 選「在彈出式視窗中開啟聊天室」。面板應蓋住訊息列表，頂部列（含本套件按鈕、⋮）和輸入列看得到。
4. 在彈出視窗**打字送出**一則：輸入列可用，送出的訊息出現在面板。
5. 點 `$`：`$` 選單完整可見、可操作；關閉後面板恢復原高度。
6. 開表符選單：選單完整可見；選一個表符；關閉後面板恢復。
7. 在面板上捲動、點名字篩選、點時間碼（應以新分頁開 watch 頁）。
8. 按頂部列的本套件按鈕：面板消失、原生聊天室回來；再按一次面板回來。
9. 把彈出視窗拉到很矮（約 200px 以下）：面板消失、原生聊天室回來；拉高後面板回來。
10. 深色／淺色：YouTube 外觀切換後，面板外觀是否跟著（外觀設定為「自動」時）。
11. 有沒有東西被面板蓋住但你需要的？例如超級留言跑馬燈，或頂部列下方的其他東西。

### 【任何直播】（有投票時）
12. 彈出視窗：投票卡露出、可點開投票。
13. 嵌入式（v60 D）：點開投票再收合，P7 `poll-structure` 應有 `expand` 與 `collapse` 各一組 `start`／`end`。

### 【任何直播】（有機會時）
14. studio 的彈出視窗：面板是否出現、輸入列可用。
15. 主播降落：
    - P4 應有 `raid-popout`。
    - meta 重新抓取 kind 應為 `missing`。
    - 新直播的標題要正確。
    - 自動開的彈出視窗也要有面板。
16. 主播斷線（不重新整理）：
    - P4 `live-offline` 應為 false。
    - 斷線恢復後重新取得錨點。
    - P9 記憶體沒有異常增加。

## 回報格式
```
電腦：
rev（P1）：
1. imageHosts：notAllowed＝　　emptySticker＝
2. viewer.html 導向：OK／NG
3. 彈出視窗面板出現、頂部列與輸入列可見：OK／NG
4. 打字送出：OK／NG
5. $：OK／NG
6. 表符選單：OK／NG
7. 捲動／點名字／點時間碼：OK／NG
8. 頂部列按鈕關閉與開啟：OK／NG
9. 很矮時退讓、恢復：OK／NG
10. 深淺色跟隨：OK／NG
11. 被蓋住的東西（如有）：
12. 彈出視窗投票卡：OK／NG／沒遇到
13. P7 poll-structure start／end：OK／NG／沒遇到
14. studio 彈出視窗：OK／NG／沒遇到
15. 降落：OK／NG／沒遇到（附 P4）
16. 斷線：OK／NG／沒遇到（附 P4／P9／P10）
截圖或診斷檔：
```

## 下一步
- **42.4**：寫入重播訊息時，同一場、暫時 id、直播來源、同作者同內容、時間差 ≤ 60 秒的紀錄自動合併到正式 id。
  - 正式 id 為主，暫時 id 進別名。
  - 兩個正式 id 不合併。
  - 同作者 60 秒內送兩次相同內容時，依時間順序一對一配對。

⏸
