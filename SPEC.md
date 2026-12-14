# YT 加強版聊天室套件 — 開發規格書（給 Claude Code）

| 項目 | 內容 |
|---|---|
| 規格版本 | **v68**（前版：v67；原始交接文件 v18 見 `docs/handover-v18.md`） |
| 目標套件版本 | **3.0.0**（全新重寫；前版 2.6.0 不沿用程式碼） |
| 開發方式 | **本機 Claude Code**，於使用者電腦的 Chrome 實測 |
| 目標環境 | Google Chrome 桌面版，Manifest V3 |
| 專案代號 | `yt-chat-archiver-saver` |
| 最後更新 | 2026-11-22 |

> **給 Claude Code 的閱讀順序**：第 0 節 → 第 1 節（目標）→ 第 4 節（資料模型與訊息協定）→ 第 6 節（F-10 技術設計）→ **第 10 節（UI 視覺設計）** → 第 8 節（任務清單，依序執行）。共通規則見 `CLAUDE.md`，本機操作流程見 `docs/HANDOFF.md`。

---

## 0. 本版重點（TL;DR）

- **全新重寫**：不沿用 v2.6.0 程式碼，依本規格從零實作。v2.6.0 的 F-01～F-09 行為已驗證可行，作為功能需求照做；**所有 UI 樣式全部重新設計**（第 10 節）。
- **風險最高的 F-10 最先驗證**：開發第一步就是 clip-path PoC（T1），結果決定走方案 A 或 B，再往下蓋其他功能。
- **F-10 採方案 A**：原生 iframe 維持完整高度 + CSS `clip-path` 動態裁切（第 6 節）。v13～v18 的「壓扁 iframe」路線全部禁止。
- 方案 B（自建輸入框、呼叫 `youtubei/v1/live_chat/send_message`）列為**備案**，只在 T1 失敗時啟動，且不處理金流。
- **設計先行**：寫 UI 程式前先產出靜態設計稿（`design/`），經使用者確認再實作。
- **v21 調整**：viewer 可直接唯讀 IndexedDB（3.2）；frame 間 origin 檢查區分 youtube.com 與擴充功能 origin、補訊息 id 與直播 offset 規則（4.3）；圖片白名單加入 gstatic；匯出 HTML 圖片內嵌為 data URL，並新增對應 host_permissions（7）。
- **v22 調整**：收起狀態 clip 改為從 `iframe#chatframe` 底邊往上露出 `inputHeight`（6.2、T1）；新增 top frame 付款視窗偵測（6.3）；新增 **F-11 v2.6.0 舊資料遷移與 JSON 匯入**，v3 資料庫改名 `ytcas-v3`（4.1、5.A）；`web_accessible_resources` 只開放 `src/viewer.html`（7）；T9 加入移除 PoC。
- **v23 調整**：T1 通過，**F-10 定案方案 A**；面板改為插入 `ytd-live-chat-frame` 內、clip 改套在 `iframe#chatframe`（6.2、6.4，修正劇院模式錯位）；頁面層付款視窗開啟期間 clip 維持解除（6.2、6.4）；`inputHeight` 一律動態量測（6.3）；新增 10.1 原則 6「不遮擋影片與頁面主體」與第 7 節「版面侵入」；F-09 新增待決事項（預設開啟）；F-11 遷移資料時間碼為盡力而為。
- **v24 調整**：F-09 依目前 YouTube 版面（聊天室右上角 `✕`、無「隱藏聊天室」列、影片下方「聊天室／開啟面板」卡片）改為**多重錨點**，並決定**預設開啟、不記住關閉狀態**（5.C、6.5）；新增 frame 訊息 `TOGGLE_PANEL`（4.3）；頁面層付款視窗選擇器定案為 `#buyFlowDivId`，移除萬用規則（6.3、6.4）；第 9 節加入 Holodex+ 相容性測試。v23 依據的審查內容有遺失，本版補回。另依 v23 PoC 補測：`inputHeight` 改為 **`bottomZoneHeight`（底部互動區高度，含置頂列、投票卡）**（4.3、6.2、6.3）；6.2 新增「聊天室摺疊」狀態，劇院模式／窄版面監看要求（6.4）；F-07 與原生置頂列的關係、F-02 置頂來源待確認；6.5 AC 新增第 12、13 條；第 9 節新增置頂列／投票卡必測情境。
- **v25 調整**（依 `docs/youtube-dom-notes.md` 實機結構）：依賴 YouTube DOM 的功能一律以該筆記為準（第 9 節）；底部互動區改為**白名單**量測並加合理性退回（6.3）；F-09 頂部列按鈕位置定案（`#live-chat-header-context-menu` 前）；彈窗選擇器定案（6.3）；F-02 直播訊息改讀 `#timestamp`、身分改讀 `author-type` 屬性、未知訊息元件存為 `system`；F-03 以 `@handle` 為鍵；新增 **F-12 自動切換「即時聊天室」**；1.3 新增「只能保存 YouTube 實際送到分頁的訊息」；6.4 版面狀態判斷屬性。
- **v26 調整**（v24.1 PoC 補測，`docs/review-2026-11-15-2.md`）：**T1 通過並關閉**（第 8 節）；投票卡 `#chat > #action-panel` 入白名單、合理性規則調整、面板最小高度與退讓（6.2、6.3）；iframe 搬移重載後的重新初始化流程與看門狗（6.4）；**劇院模式一律退讓，但擷取與修剪持續運作**（6.2、6.4、6.5 AC 14）；退讓時的按鈕樣式（10.4）；F-02 重播以 `#timestamp` 取得 `videoOffsetSec`、略過佔位元素、新增收到贈送會員；F-12 重播同樣適用。
- **v27 調整**（`docs/review-2026-11-15-3.md`）：**D1 選定方向 B「柔和現代感」**（10.9）；主題系統改為 `themeMode` 自動／淺色／深色，存 `chrome.storage.sync`、所有介面即時同步（10.2，取代舊版）；新增 frame 訊息 `THEME`（4.3）；新增 **F-13 YouTube 禮物（Jewels）訊息**（`gift` 類型，膠囊改為 4 個）；新增 **F-14 重複收錄與合併規則**（一場一份存檔、訊息以 id 合併、後備指紋去重、`capture_sessions` 收錄紀錄、刪除訊息標記、**待機室／結束後聊天 `phase`**）；資料模型與 `DB_VERSION` 2（4.1）；1.3 新增「沒開分頁的時段不會被收錄」；第 8 節 T2／T3 對應調整。
- **v28 調整**（`docs/review-2026-11-15-4.md`）：**D2 通過**；F-01 修剪改為**數量觸發為主、計時器保底**（背景分頁節流），F-02 批次以筆數為主、**啟動時回溯擷取既有訊息**；3.2 新增 **Service Worker 休眠對策**（立即寫入、佇列持久化、content script 重試）；1.3 新增聊天室關閉時不收錄、VOD 只收錄播放過的部分；新增 **F-15 收錄範圍與暫停**、**F-16 儲存空間管理**、**F-17 每週自動備份**、**F-18 VOD 版本（原始收錄與剪輯版分開）**、**F-19 彈出式聊天室視窗**；F-14 合併規則依 F-18 修正（原始時間碼永不改寫），並補上別名 id 與跨來源限制；新增權限 `alarms`、`downloads`、`notifications`、`offscreen`（T7 加入 manifest）；第 8 節 T2／T3／T7 擴充，新增 T6-c、T7-b、T8.5。
- **v29 調整**（`docs/review-2026-11-15-5.md` 第 3 節，併入 T3）：第 7 節新增**寫入效能指標**與壓力測試頁（`tools/tests/test-stress.html`）；F-11 新增後台「重新執行舊資料遷移」入口（T7）；F-14／3.2 明訂**刪除通知的先後順序**；3.1 新增擷取引擎 `src/capture.js`；4.3 新增 frame 訊息 `STREAM_INFO_REQUEST`／`STREAM_INFO`／`CAPTURE_STATUS`（top frame 提供場次資訊與影片長度給 chat frame）；F-02 直播時間戳以擷取時間補足秒數；F-19 關閉彈出視窗後的自動接手分為 T3（展開聊天室、恢復收錄）與 T5（預設開啟面板）；測試頁一律攔截 `fetch` 與 `XMLHttpRequest`（`tools/tests/README.md`）。
- **v30 調整**（`docs/review-2026-11-15-6.md` 第 3 節，T3.1）：**F-12 改為開始收錄時執行**（擷取端擁有，T5 只做面板說明）；F-19 彈出視窗關閉改以 **`chrome.tabs.onRemoved`** 偵測（`pagehide` 為輔助，重新整理不誤觸接手）。
- **v31 調整**（`docs/review-2026-11-16.md`）：T3.3 F-01 修剪**一律從最舊節點移除**（未擷取者先擷取）、`pending` 硬上限 200、回溯擷取時機與診斷欄位；T3.2 診斷輸出分級（第 7 節「相容」、`warnOnce` 等級）。
- **v32 調整**（`docs/review-2026-11-16.md` 追加二，T3.4）：F-02 只處理 `#items` 的直接子節點（v31 以前會把訊息內部的徽章、圖示等存成 `system`）；清除已寫入的垃圾紀錄 `cleanupJunkSystem`。
- **v33 調整**（`docs/review-2026-11-16.md` 追加三，T3.5）：子元件標籤改為規則式判斷；`viewer-engagement` 同一場次以內容去重；沒有寫入任何訊息的收錄紀錄不計入；清除預覽列出保留的標籤。
- **v34 調整**（`docs/review-2026-11-16.md` 追加五，T3.6）：**F-13 禮物元件 `yt-gift-message-view-model`**；清除規則白名單優先、只清 T3.4 部署前的子元件紀錄；欄位完整度統計；**開播／結束判斷改為 background 重新抓取 watch 頁 meta**，`startedAt` 依來源等級可被覆蓋（`startedAtSource`），`startPending` 期間不得以預定時間寫入；`recomputeStream` 維護函式。
- **v35 調整**（`docs/review-2026-11-16.md` 追加六，T3.7）：開播／結束的 meta 重新抓取加上 `chrome.alarms` 每 1 分鐘排程；重新抓取先 `credentials: 'omit'`、取不到 meta 時以 `include` 重試一次；新增 **F-20 診斷記錄模式**；`alarms`、`downloads` 權限提前加入。
- **v36 調整**（`docs/review-2026-11-16.md` 追加七，T3.8）：Console 輸出不得含訊息文字等個資（CLAUDE.md）；F-20 P8 只記 `warnOnce` key 與預先定義的說明、其他訊息只保留 ASCII；原始診斷檔放 `docs/diag/raw/`（不進 git），只 commit 摘要；**新增 `scripting` 權限**：擴充功能更新後自動重新注入已開著的 YouTube 分頁；斷線分頁偵測；診斷控制頁改為單一切換按鈕與「記錄 N 分鐘／指定結束時間」二選一。
- **v37 調整**（`docs/review-2026-11-16.md` 追加八，T3.9）：重新注入擴大到**首次安裝**與 **Service Worker 每次啟動時的斷線分頁檢查**（第 7 節「權限」）；`scripting` 權限在 Chrome 不顯示額外警告，記錄為「使用者已同意」；F-20 P3 只記有聊天室的分頁；F-08 新增**長期直播**（`startDate` 遠早於 DVR 可回放範圍）的顯示備註。
- **v38 調整**（T4 實作時確定的細節）：新增 `src/viewer-core.js`（3.1）；F-05 膠囊數字反映目前的篩選條件；F-06 比對範圍；F-07 多則置頂的呈現；時間碼規則（offset 未知、長期直播）；SC 文字色以對比度選擇；後台分頁在 T7 之前以場次下拉選單切換。
- **v39 調整**（`docs/review-2026-11-17.md` 第 5 節，T4.1）：F-07 置頂的「同一則」改為作者＋正規化內容，寫入時合併、既有重複可整理（`pinnedLastAt`）；T4 場次選單訊息數即時更新；重新注入後新舊實例改以 DOM 事件交接（第 7 節「權限」）；SC 文字色依對比度（10.3、10.4）定為已決。
- **v40 調整**（`docs/review-2026-11-17.md` 第 6、9 節，T4.2）：F-20 新增 **P9 記憶體**探針；第 9 節新增記憶體**對照測試**（停用／啟用本套件、關閉 DevTools）；F-03 頻道頁沒有 `og:title` 時以 `include` 重試一次、失敗原因統計。
- **v41 調整**（T5 實作時確定的細節）：新增 `src/panel.js`（3.1）；frame 訊息 `PANEL_READY`／`PANEL_CLOSE`／`PANEL_STATE`、`VOD_TIME` 帶直播 DVR 範圍、`CAPTURE_STATUS` 帶 F-12 結果（4.3）；F-08 直播中以 DVR 範圍換算、直播邊緣 15 秒內維持跟隨到底；F-09 T5 的裁切為全隱藏（動態露出輸入區在 T6）；F-18 連結影片的 `offsetShift` 定義；PoC content script 自 T5 起不再載入。
- **v42 調整**（`docs/review-2026-11-17.md` 第 10、13 節，T5.1）：top → 面板訊息同時送往兩個可能的 origin（`use_dynamic_url`，4.3）；面板的推播後備（資料庫補讀）、計數口徑、使用者捲動的判定（F-08）；直播訊息以到達時間記錄（`tsSource`，F-02）；頭像延遲載入、同場次同作者補頭像、`fillAvatars`（F-02）；退讓時不留任何定位樣式（6.2）；窄面板的「全部」保留文字（F-05）。
- **v43 調整**（`docs/review-2026-11-17.md` 第 15、16 節，T5.2）：直播的「在最新」判定（播放器徽章→延遲基準）、DVR 換算扣掉基準、播放器 seek 時解除同步暫停、範圍外提示、直播同步的容許誤差（F-08）；`VOD_TIME` 加 `seeks`／`liveHead`／`badge`、`PANEL_STATE` 也送給面板（4.3）；連線狀態的實際筆數與每秒刷新；補讀後備在退讓／分頁隱藏時暫停、整場讀取間隔 2 分鐘；「在後台開啟此場次」由 background 開啟（`RT.OPEN_VIEWER`）。
- **v44 調整**（`docs/review-2026-11-17.md` 第 17、18 節，T5.3）：「在後台開啟此場次」改開不在 `web_accessible_resources` 的 `backend.html`（F-08）；VOD 同步以 replay offset 為準、live 來源依中位數差校正、清單依同步時間排序、點時間碼後藍框標在被點的那則（F-08）；直播倒轉的目標以跳轉當下為錨點、「同步微調」（直播延遲，依頻道記住）、進入頁面時已不在最新沿用記住的基準（F-08）；訊息連結保留完整網址（F-02 `runs` 的 `link`）；圖片網址正規化、超級貼圖延遲載入補送與 `stickerAlt`（F-02）；F-20 P9 補量面板、取樣間隔可設定。
- **v45 調整**（`docs/review-2026-11-17.md` 第 19～21 節，T5.4）：直播倒轉改用**牆上時間錨點**（完全不用 `seekEnd`）、本頁沒量過錨點時提示先回到最新、同步微調顯示「藍框提早／延後 N 秒」（F-08）；待機室不做時間軸同步、不顯示同步微調（F-08）；VOD 清單依 phase 分段排序、時間碼可否點擊面板與後台一致（F-08）；頁面狀態提示 `notice`（F-14）；日期顯示規則（F-08）；禮物送禮者的 `@handle` 後備 `authorSource`、`@handle` 連結、禮物結構保留（F-13、F-20）；`fixPhases`／`fixGiftAuthors` 兩段式維護函式；面板頭像快取上限；F-20 P10 直播時鐘、診斷匯出檔名格式。
- **v46 調整**（`docs/review-2026-11-17.md` 第 23、24 節，T5.5）：新增 10.1 原則 7「**面板內的提示不得遮蓋聊天內容與選單**」，同步提示改為版面內的一列、「回到播放位置」顯示時清單底部留白；待機室判定改為 `isWaitingRoom`（不論播放器回報什麼）；「目標 X → Y」的判讀與實測方法（F-08）；診斷匯出顯示實際檔名、被其他擴充功能改寫時的後備下載（F-20）；禮物依實機結構專用解析、禮物卡名稱列與操作與一般訊息一致（F-13、F-05）；會員里程碑卡片與 tokens（10.3、10.4）；跨日分隔線（F-08、10.4）。
- **v47 調整**（`docs/review-2026-11-17.md` 第 25、26 節，T5.6）：**預定開播時間在未來＝待機室**（不論 `startedAt`）、開播訊號來源完整清單、聊天事件不是開播訊號、錯誤 `startedAt` 降級與 `fixPhases` 兩段式清除（F-14）；直播錨點的有效條件（徽章「最新」且播放中穩定 3 秒、期間沒有 seek；取樣後 5 秒內被 seek 到非最新就作廢；網址帶 `t=` 時等點「直播」或穩定 10 秒）（F-08）；頭像點擊以新分頁開作者頻道（F-05）；SC 文字色沿用 YouTube 給的文字色變數、取不到才用對比度規則（F-02、10.3）；10.1 原則 7 註明「回到播放位置」浮動按鈕的例外。
- **v48 調整**（`docs/review-2026-11-17.md` 第 27、28 節，T5.7）：DOM 給的 `@handle` 長度下限 1、與內文推斷的嚴格規則分開（F-05）；直播時間只精確到分鐘的「≈」標記、背景分頁的時間精度限制、P1 `tsSource` 分布與背景擷取筆數（F-02、F-08、F-20）；待機室→開播不重新整理時的轉換與提早開播（F-14）；`meta-actual` 必須同時確認 `scheduledFuture` 為 false（F-14）。
- **v49 調整**（T6，第 6 節）：**F-10 完整實作**——chat frame 量測底部互動區與彈窗（`src/chat-input.js`）、`CHAT_INPUT_STATE` 新欄位、`CHAT_INPUT_REQUEST`、`PANEL_INSET`（4.3）；top frame 的 clip 狀態機、頁面層付款視窗沿用前一個狀態、面板剩餘高度 < 80px 退讓、面板底部留白（6.7）；`COLLAPSE_MIN_H` 定案 200；F-20 診斷頁「記錄 N 分鐘」送時長（`durationMs`）。
- **v50 調整**（`docs/review-2026-11-17.md` 第 29、30 節，T6.1）：**自己送出的訊息**暫時節點→正式節點合併為一筆、沿用到達時間、`fixOwnDuplicates` 兩段式（F-14）；**`$` 流程**：`#panel-pages`／`$` 選單／購買流程可見一律算有互動區、`purchase` 期間不退讓、P7 `zone-structure`（6.8）；**表符選單**展開時裁切頂端取彈窗與底部互動區的最上方 − 8（6.2、6.8）；**置頂選 A**：面板開啟時不露出原生置頂列、面板置頂卡可展開看完整內容且連結可點（6.2、6.5 AC 12、F-07）；**窄視窗**讀不到徽章時以本頁錨點判斷是否在最新、不直接當成倒轉，錨點存在 top frame（`LIVE_ANCHOR`、`VOD_TIME.anchorA`）（F-08、4.3）；T8 記憶體對照加入 T6 前後 chatframe 的 DOM 節點與 heap（第 8 節）。
- **v51 調整**（`docs/review-2026-11-17.md` 第 31、32 節，T6.2）：直播／待機室訊息的時間**不得在未來**、回溯擷取依 DOM 順序重建跨日日期、`clock-ambiguous`、`fixFutureTimes`（F-02）；等待開播期間一律暫定 `pre`、直播／待機室清單也依 phase 分段（F-14）；VOD 校正後 < 0 顯示「影片開頭之前」（F-08）；待機室→開播實測約 10 秒、`firstStartSource`（F-14）；頻道名稱可見優先、網路錯誤退避、`channelInfo`（F-03）；SC 金額原樣顯示、`scTiers`（10.3）。
- **v52 調整**（`docs/review-2026-11-17.md` 第 33 節，T6.3）：自己送出的訊息的暫時節點規則再收緊（直播來源、文字、到達時間、30 秒）、id 先清空再設定時也能合併（F-14）；降落的資料正確性（videoId 綁定、導航後的 microdata、降落＝結束、`streamCompare`／`fixRaidLeak`／`fixStreamMeta`，F-14）；降落自動開彈出視窗、`studio` 彈出視窗（F-19）；投票卡結構記錄（6.8）；取消置頂、置頂卡 ✕、「📌 置頂」膠囊（F-07、F-05、10.4）；篩選／搜尋欄預設收起（F-06、10.4）；VOD 的「影片開頭之前」只用於 live、開播前顯示「開播前 …」（F-08）。
- **v53 調整**（`docs/review-2026-11-17.md` 第 34 節，T6.3.1）：videoId 不一致期間每次定時檢查都判斷是否為新聊天室、30 秒看門狗與「聊天室切換中」、必要時重新載入聊天室 iframe（F-14）；降落橫幅與進場卡區分（`raidDir`），只有降落出去才是結束訊號，重新抓取確認仍在直播時撤銷暫定結束（F-14、F-19、10.4）；`fixOwnDuplicates` 的作者數、`streamCompare`／`fixRaidLeak` 改用降落出去的那則與新規則（F-14）；取消置頂的 `absent` 偵測（F-07）；投票卡露出的修正已備妥、未啟用（6.8）；T8 加頻道佇列合併寫入（第 8 節）。
- **v54 調整**（`docs/review-2026-11-17.md` 第 35 節，T6.4）：待機室寫入保底（直播來源的 `live` → `pre`）、重播負的影片時間＝`pre`、live／replay 合併以 live 時間判斷、`fixPhases` 涵蓋重播來源與待機室（F-14）；`swap` 合併只限暫時 id、舊 id 仍在新列表絕不合併，離開頁面期間改 id 的節點插回時當成原地改 id（正式 id 為主、暫時 id 為別名），`fixOwnDuplicates` 的 `twinFar` 分布與 `sameMinute`（F-14）；置頂列裡的投票橫幅在面板開啟時露出、算進底部互動區（6.8）。
- **v55 調整**（`docs/review-2026-11-17.md` 第 36、37 節，T6.5）：投票的三種已知位置、在置頂列與 `#action-panel` 之間搬動時立即重新量測（6.8）；`sameMinute` 每分鐘一對一、P7 `in-place` 舊 id 修正（F-14）；`YTCAS_BG.findStream()`（F-14 維護）；等待開播期間的「確認中」（F-08、10.4）；第 8 節新增 **T7-a 後台場次管理**（從 T7 拆出，排在 T6.5 之後、T6-c 之前），T8 加壓力測試長批次的查明。
- **v56 調整**（`docs/review-2026-11-17.md` 第 38 節，T6.6）：置頂列投票原地展開的量測與監看、P7 展開／收合紀錄（6.8）；直播離線時面板顯示最新（F-08）；直播中 meta 重抓時間存 `storage.session`（F-14）；P1 `pageLoadedAt`／`rev`／`tempHidden`（F-20）；第 8 節 T7 記跨電腦的備份考量、T8 記長批次在實際使用時的影響。
- **v57 調整**（`docs/review-2026-11-17.md` 第 37.7、38 節，T7-a）：**後台場次管理**（`src/sessions.js`，第 8 節 T7-a 的實作細節）；frame 訊息 `STREAMS_CHANGED`、`OPEN_STREAMS`；`EXPORT_STREAM` 的 `videoIds`、匯入預覽的 `newStreams`／`newMessages`；「確認中」在預定時間過了 3 小時仍未開播時不再顯示（F-08）。
- **v58 調整**（`docs/review-2026-11-17.md` 第 39 節，T7-a.1）：「先匯出再刪除」只在下載完成才刪；匯入預覽在後台頁計算、寫入分批；沒有結束時間的舊場次補抓結束時間、抓不到標「狀態不明」（`REFRESH_ENDED`、`CORE.staleLive`）；頁面 microdata 已確認（`metaVerified`）時標題與頻道以頁面為準覆蓋（F-14）；`fixStreamMeta` 的 include 重試與 `{ all: true }`；後台捲軸一直顯示。
- **v59 調整**（`docs/review-2026-11-17.md` 第 40、41 節，T7-a.1 小修）：舊場次補抓結束時間在抓取前就記下抓取時間、`endBackfillStats()`；頁面覆蓋標題的副作用（主播改標題）記入 F-14；降落自動開彈出視窗的判斷依序執行並查已開的 `live_chat` 分頁（P4 `raid-popout`）；降落後的新場次沒有標題或開播時間時 background 立即補抓（`metaPollDue` 的 `missing`）；暫時節點沒等到正式 id 時記 P7 `own-temp-final`；超級貼圖／禮物圖片 P7 `img-reject`、`srcset` 後備；直播離線的「8 秒不前進」在播放器真的開始播放後才計算；T8 記憶體對照加入「主播斷線期間」。
- **v60 調整**（`docs/review-2026-11-17.md` 第 42～42.5 節，v59 小修審查）：`imageHosts()`（已存圖片的網域統計）；超級貼圖／禮物圖片的延遲補送改用自己的額度與 30 秒等待；`viewer.html` 以頂層頁面開啟時導向 `backend.html`；P7 投票展開／收合只記開始與停止；38.1／38.2 投票原地展開已驗證。
- **v61 調整**（`docs/review-2026-11-17.md` 第 42 節第 2 點，T6-c）：**彈出視窗的優化面板**（F-19 第 6 點）PoC：面板覆蓋 `#item-list` 範圍（頂部列下緣到底部互動區上緣，body 的 `position: absolute`），頂部列保留；面板 iframe 的父頁 origin 依 `ancestorOrigins`（www／studio）；`web_accessible_resources` 加 studio。記錄於 `docs/poc-popout-panel.md`。
- **v62 調整**（`docs/review-2026-11-17.md` 第 43～43.1 節）：**T6-c 實機驗收通過**（www、studio 彈出視窗；降落自動開的彈出視窗待遇到）；studio 的 `web_accessible_resources` 範圍**使用者已決定接受**（2026-12-13）；`imageHosts()` 依 v60 前／後分開統計空字串比例（`firstSeenAt` 切分，預設 `C.V60_DEPLOYED_AT`）；降落不列頭像（解析器本來就不收作者）；T8 記憶體對照加「彈出視窗＋面板」。
- **v63 調整**（T6-d，使用者 2026-12-13 指示）：F-14 **重播時合併停在暫時 id 的自己送出訊息**（審查十一 42.4）；F-20 **面板的「診斷統計」區塊**（SW Console 才拿得到的統計直接顯示在面板，供 Claude in Chrome 讀取）。
- **v64 調整**（T6-e，使用者 2026-12-13 指示）：Claude in Chrome 讀不到面板 iframe（截圖整片空白、無障礙樹沒有內容）→ **診斷統計畫在 YouTube 頁面本身**（內容腳本，按一下才出現）、**「複製診斷結果」**；面板**載入中狀態、逾時重新載入**與各階段時間（查「打開直播後面板空白一陣子」）。
- **v65 調整**（T6-f，使用者 2026-12-13 指示）：Claude in Chrome 在面板畫出內容後不能截圖、不能點擊該分頁（只能讀文字）→ **網址帶 `#ytcas-diag` 時自動打開頁面上的診斷框**；診斷框加 **42.4 重播合併筆數**（每場 videoId 4 碼與筆數），讓 Claude in Chrome 從頁面確認重播合併結果。
- **v66 調整**（T6-g，使用者 2026-12-14 指示）：記錄 T6-f 實機結果；「複製診斷結果」第一行加「範圍：全部場次」與台北時間（避免貼出來被誤會是單場數字）。
- **v67 調整**（T6-h，使用者 2026-12-14 指示）：記錄 T6-g 實機結果；F-09 開關按鈕**換頁防閃爍**（換頁、換影片或面板被自動移除後 1.5 秒內不改字，使用者點按立即反映）。
- **v68 調整**（使用者 2026-12-14 指示）：記錄 T6-h 實機結果（通過）；記錄 Claude in Chrome 的限制：面板 iframe 畫出後，該分頁的 `javascript_tool` 也被擋（不只截圖與點擊）。

---

## 1. 產品目標與範圍

### 1.1 問題
長時間在 Chrome 觀看 YouTube 直播時，分頁記憶體會飆到 2～4 GB。主因：
1. **直播聊天室 DOM 無限堆積（最大元兇）**：聊天室位於獨立 `<iframe>`（`youtube.com/live_chat`），高流量下 `MutationObserver`、Polymer/Lit 元件狀態、會員貼圖快取、Super Chat 動畫不斷累積。
2. **SPA 狀態累積**：同分頁連續切換影片，舊留言區與事件監聽器未完全釋放。
3. **MSE 緩衝與 GPU 合成層**：頻繁拖拉進度條或開啟環境燈光（Ambient Mode）。

### 1.2 目標
1. 直播觀看期間分頁記憶體維持低水位（聊天室 DOM 上限 45 則）。
2. 完整保存富媒體聊天紀錄到本地（文字、表符、雙時間軸、頭像、SC、置頂、降落）。
3. 提供直播中閱讀/搜尋、直播後 VOD 同步回放、離線匯出。
4. 直播中**不犧牲**原生互動（打字、會員表符、SC、超級貼圖、會員里程碑）。

### 1.3 非目標（Out of scope）
- 不處理 MSE / Ambient Mode 記憶體（可在說明中建議使用者關閉環境燈光）。
- 不做雲端同步、不上傳任何聊天資料到外部伺服器。
- 不自行實作 SC 付款流程（一律交給 YouTube 原生 UI）。
- 不支援 Firefox / Safari / 行動版。
- （v26）**劇院模式下不提供優化面板**（聊天室被 YouTube 壓成 152px 小框，見 6.4）；是否另外提供檢視方式（例如獨立視窗的檢視器）列為 **3.0.0 之後的待議事項**，本版不做。劇院模式下訊息擷取與 DOM 修剪仍持續運作。（v27：使用者 2026-11-15 決定**維持待議**；候選方向為 A 劇院模式時拉高聊天室外框、B Chrome 側邊欄、C 獨立小視窗，評估紀錄見 `docs/review-2026-11-15-3.md` 第 7 節。）
- （v27）**沒有開著分頁的時段不會被收錄**：套件只在聊天室 iframe 存在、分頁開著時擷取；YouTube 也不提供事後補抓待機室或直播結束後聊天的方式（F-14）。中途離開的空檔會在後台的覆蓋範圍上看得到。
- （v28）**聊天室被關閉（`✕`）時不收錄**：擷取依賴聊天室 iframe，按 `✕` 後 iframe 被移除，收錄停止（劇院模式不同：iframe 仍在，照常收錄）。popup 會顯示目前分頁的收錄狀態（10.4）；影片下方卡片的注入按鈕維持「開啟優化面板」（點擊會先展開聊天室）。
- （v28）**VOD 只收錄實際播放過的部分**：重播聊天室隨播放進度逐步出現，跳著看或只看一半就只存到看過的段落（覆蓋範圍條會顯示空檔）。「一次下載整部 VOD 聊天紀錄」需呼叫 YouTube 內部續載介面，較脆弱，列為 **3.0.0 之後的待議功能**。
- （v25）**套件只能保存 YouTube 實際送到此分頁的訊息**：被封鎖、被管理員隱藏、被 YouTube 垃圾訊息過濾的訊息不在存檔內；F-12 會自動切到「即時聊天室」以盡量取得完整訊息流，但仍以 YouTube 實際送出的為限。

---

## 2. 名詞

| 名詞 | 意義 |
|---|---|
| top frame | `https://www.youtube.com/watch?...` 主頁面 |
| chat frame | `https://www.youtube.com/live_chat?...` 或 `live_chat_replay?...` iframe |
| 原生聊天室 / nativeChat | `ytd-live-chat-frame` 與其內的 `iframe#chatframe` |
| 優化面板 | 本套件注入、內嵌於右側欄的 `viewer.html?embed=1` |
| 後台檢視器 | 點擊擴充功能圖示開啟的獨立分頁 `viewer.html` |
| 場次（stream） | 一支影片 `videoId` 對應一個場次 |
| `videoOffsetSec` | 訊息相對影片開始的秒數 |

---

## 3. 架構

### 3.1 檔案結構

```text
yt-chat-archiver-saver/
├── manifest.json     # MV3：storage, unlimitedStorage, tabs；host_permissions 見第 7 節；web_accessible_resources: 僅 src/viewer.html（v22）
├── src/
│   ├── selectors.js  # ★新增：集中管理所有 YouTube DOM 選擇器（YouTube 改版時只改這裡）
│   ├── constants.js  # ★新增：上限數字、機器人名單、訊息類型常數
│   ├── db.js         # IndexedDB 封裝（streams / messages / pinned_messages / channels）
│   ├── background.js # Service Worker：唯一資料庫存取者、推播、頻道名稱/頭像解析
│   ├── capture.js    # v29：擷取引擎（解析、回溯擷取、修剪、批次、重試、刪除偵測）；嵌入式 chat frame 與彈出式聊天室共用，不依賴 chrome.*，測試頁可直接載入
│   ├── content.js    # 三種環境：top watch 頁（按鈕、面板、clip-path、時間軸、場次資訊）／嵌入式 chat frame／彈出式聊天室（v28 F-19）
│   ├── panel.js      # v41（T5）：top frame 的優化面板控制器（插入、退讓、開關錨點、面板訊息、VOD_TIME）；不依賴 chrome.*，content.js 傳入依賴，測試頁以同源模擬頁驗證。v49（T6）clip 狀態機 clipState、頁面層付款視窗偵測、PANEL_INSET
│   ├── chat-input.js # v49（T6）：chat frame 端的底部互動區量測與彈窗偵測（CHAT_INPUT_STATE）、面板開啟時隱藏原生列表（6.2 第 2 點、6.3）；不依賴 chrome.*
│   ├── popup.html / popup.js
│   └── viewer.html / viewer.js / viewer-core.js  # v38：viewer-core.js 為不依賴 DOM 的分類、篩選、搜尋、時間碼邏輯（測試頁共用）
├── docs/
│   ├── handover-v18.md  # 原始交接文件（保留歷史，不再修改）
│   └── test-checklist.md
├── CHANGELOG.md
├── VERSION
└── CLAUDE.md
```

> 全新重寫，直接採用上述 `src/` 結構（`manifest.json` 放 repo 根目錄，路徑指向 `src/`）。另新增：
> - `src/styles/tokens.css`：設計 token（CSS 變數，第 10 節），viewer、popup、匯出 HTML 共用。
> - `src/styles/inject.css`：注入 YouTube 頁面的樣式，所有選擇器加 `ytcas-` 前綴。
> - `src/theme.js`（v27）：主題系統共用模組（10.2）；viewer、popup 以 `<script src="theme.js" data-auto>` 放在 `<head>` 載入。
> - `src/styles/components.css`（v27）：元件樣式（10.4），viewer、popup 共用；`design/mockups.html` 直接載入本檔與 `tokens.css`、`theme.js`，設計稿即實作樣式。
> - `tools/check-contrast.js`（v27）：token 對比度檢查腳本，不打包進套件。
> - `tools/tests/`（v28）：資料層單元測試頁（`test-db.html`，在瀏覽器以真實 IndexedDB 執行，chrome.* 以假物件替代），不打包進套件；`tools/` 不被 manifest 引用即不會進正式版。不使用 npm 相依（CLAUDE.md）。（v29）另有擷取引擎測試頁 `test-capture.html`（模擬聊天室結構只依 `docs/youtube-dom-notes.md` 建構）與寫入壓力測試頁 `test-stress.html`；所有測試頁**一律攔截 `fetch` 與 `XMLHttpRequest`**，不得對外連線（`tools/tests/README.md`）。
> - `src/icons/`：套件圖示 16/32/48/128 px（自行繪製 SVG 轉 PNG，不得使用 YouTube 標誌）。
> - `design/`：靜態設計稿 HTML（第 10.8 節），不打包進套件。

### 3.2 資料流

```text
[chat frame content.js]
   開始收錄時先擷取 #items 內既有訊息（回溯，v28）
   MutationObserver 擷取新訊息 → 解析 → 批次（滿 50 筆立即送；未滿則 1s 保底）chrome.runtime.sendMessage
   MutationObserver 回呼內節點數 > 45 立即修剪已擷取節點；setInterval 3.5s 只作保底（v28）
   監聽輸入區/彈窗狀態 → window.top.postMessage（給 top frame 控制 clip-path）
            │
            ▼
[background.js  Service Worker]  ← 唯一的 IndexedDB「寫入者」
   寫入 IndexedDB → 推播 NEW_MESSAGES 給所有已開啟的 viewer
   頻道 @Handle → 名稱/頭像解析（併發節流、快取 7 天）
            │
            ▼
[viewer.js（內嵌 embed=1 / 後台獨立分頁）]  ← chrome-extension:// 頁面，可直接「唯讀」開啟 IndexedDB
   查詢、篩選、搜尋、置頂卡片、VOD 時間軸同步、匯出
```

**Service Worker 休眠對策**（v28）：MV3 的 background 閒置時會被 Chrome 終止，記憶體內容隨之消失。因此：
1. background 收到 `SAVE_MESSAGES`／`SAVE_PINNED`／`MESSAGE_DELETED` 後**立即寫入 IndexedDB**，回應 `{ ok: true }` 前交易已完成；不在記憶體中累積待寫資料。
2. 頻道名稱解析（F-03）的待辦佇列存在 `chrome.storage.session`（含重試次數與下次可重試時間），被喚醒時（任何事件）自動接續。
3. content script 端 `sendMessage` 失敗（SW 重啟中、無回應或回應 `ok: false` 以外的錯誤）時重試 3 次（間隔 0.5／1／2 秒）；仍失敗的批次留在 content script 端，下一批一起送（上限 2000 筆，超過時丟棄最舊的並記入診斷筆數）。回應 `ok: false` 的批次不重試（`paused` 依 F-15 停止擷取；其他錯誤丟棄並記入診斷筆數）。擴充功能重新載入後，舊頁面裡的 content script 失去連線（`chrome.runtime.id` 不存在）：停止送出，但 **DOM 修剪照常**，直到頁面重新整理。
   - **刪除通知的先後順序**（v29）：content script 偵測到訊息被刪除時，先把該訊息所在的批次送出並等待寫入完成，再送 `MESSAGE_DELETED`；回應 `found: false` 時放入待處理清單，下一批寫入完成後重送一次，仍找不到就放棄（只記筆數）。
4. （v35）**對 YouTube 的抓取與 Cookie**：頻道頁（F-03）先 `credentials: 'omit'`（v40：頁面沒有 `og:title` 時以 `include` 重試一次，見 F-03）；watch 頁（F-19 `FETCH_STREAM_META`、F-14 開播／結束重新抓取）先 `omit`，取不到時間 meta 才以 `include` 重試一次。
5. 長時間工作（F-11 遷移）分批進行，每批獨立交易，進度記在 `chrome.storage.local`，中斷後可重跑（以 id 去重）。

**Origin 隔離原則**：`youtube.com` 頁面內的腳本（content.js）**禁止**直接開 IndexedDB 存聊天資料，一律經由 `background.js`。
**讀寫分工**（v21）：所有寫入（新增、刪除、頻道快取）只由 `background.js` 執行；`viewer.js` 屬擴充功能 origin，為了大量資料效能可直接以 `readonly` 交易查詢 IndexedDB，不經 `sendMessage` 序列化。`QUERY_MESSAGES` 保留給 popup 等輕量查詢。

---

## 4. 資料模型與訊息協定

### 4.1 IndexedDB（DB 名稱 `ytcas-v3`（v22 起；`constants.js` 的 `DB_NAME`），版本號隨 schema 遞增，必須寫 `onupgradeneeded` 遷移）

> v2.6.0 的舊資料庫（`YTLiveChatArchiverDB_V6`，結構見 `docs/legacy-v2.6.0-data.md`）**不得**以 v3 程式升級、修改或刪除，只能唯讀複製（F-11）。

> **v27：`DB_VERSION` 升為 2**（新增 `capture_sessions` 資料表、messages 新欄位與 `[videoId+fp]` 索引）。`onupgradeneeded` 依 `oldVersion` 逐版遷移；v1 既有紀錄補上預設值（`sources: ['live']`、`phase: 'live'`、`offsetSource: 'estimated'`、`deleted: false`）。一場直播／一部影片 = 一份存檔，規則見 F-14。

**streams**（keyPath `videoId`）
```js
{ videoId, title, channelName, channelUrl, isLive: boolean,
  startedAt: number /*ms，實際開播時間；未開播時為 null*/, lastMessageAt: number, messageCount: number,
  // v27（F-14）
  scheduledStartAt: number|null /* 待機室的預定開播時間 */, endedAt: number|null /* 直播結束時間 */,
  liveCaptureCount: number, replayCaptureCount: number /* 由 capture_sessions 彙總，供場次清單顯示 */,
  // v28
  channelHandle: string /* '@xxx' 或空；F-15 依此判斷暫停收錄 */, popoutCaptureCount: number /* F-19 */,
  approxBytes: number /* F-16 估計大小（寫入時累加，重新計數時重算） */,
  versions: Array<{ id: 'v1'|'v2'|…, duration: number|null /*秒*/, firstSeenAt: number, label: string }> /* F-18 */,
  linkedVideos: Array<{ videoId, label, offsetShift: number /*秒*/ }> /* F-18 第 6 點 */,
  // v34（T3.6，F-14 開播判斷）
  startedAtSource: 'signal'|'meta-actual'|'replay'|null /* startedAt 的來源；null = T3.5 以前、遷移或匯入（視同 signal 等級） */,
  endedAtSource: 'signal'|'meta-actual'|null,
  startPending: boolean /* 預定時間已過、尚未確認實際開播；期間 startedAt 為 null */,
  // v47（T5.6，F-14 審查十一 26.1）
  scheduledFuture?: boolean /* 最近一次 meta 說預定開播時間在未來（待機室，不論 startedAt） */,
  startedAtSuspect?: boolean /* 待機室狀態下發現的 startedAt（降級，視同沒有；fixPhases 清除） */,
  liveConfirmedAt?: number /* v48（T5.7）background 重新抓取確認正在直播（isLiveNow＋實際開播時間）的時間；之後舊 meta 說「在未來」不再當成待機室 */ }
```

**messages**（keyPath `id`；索引 `videoId`, `[videoId+videoOffsetSec]`, `[videoId+type]`, `[videoId+fp]`（v27）, `aliasIds`（multiEntry，v28））
```js
{ id /* YouTube 訊息 id，去重用 */, videoId,
  type: 'text'|'superchat'|'supersticker'|'gift'|'membership'|'milestone'|'raid'|'system',  // v27 新增 gift（F-13）
  authorHandle /* '@xxx' 或空 */, authorChannelId /* 'UC...' 或空；v25：直播訊息沒有作者連結，多數情況取不到 */,
  authorUrl /* v25：以 https://www.youtube.com/@handle 組成；有 channelId 時才用 /channel/UC... */,
  authorAvatar, authorBadges: string[] /* 'owner'|'moderator'|'member'|'verified' */,
  runs: Array<{ text } | { emoji: { src, alt, shortcut } }>,  // 富媒體內容
  amount?: string, color?: string,      // SC / 超級貼圖
  stickerSrc?: string,
  stickerAlt?: string,                   // （v44）超級貼圖的描述（img 的 alt），沒有圖時當後備
  giftName?: string, giftImage?: string, giftCount?: number, jewels?: number,  // v27：gift（F-13），聊天室有顯示才存
  authorSource?: 'text',  // v45（F-13）：作者是從內文開頭的 @handle 推出的（禮物結構確認前的後備）
  notice?: boolean,  // v45（F-14，審查十一 21.3）：頁面狀態提示（依元件標籤判斷），不參與 phase
  rawTag?: string,  // v27：type 為 system 時保存原始元件標籤名稱，供 RECLASSIFY_SYSTEM 重新分類（F-13）
  timestampAbs: number /*ms epoch*/, videoOffsetSec: number|null,
  // v27（F-14）
  phase: 'pre'|'live'|'post',            // 待機室／直播中／結束後；pre 的 videoOffsetSec 為負值（開播時間未定時先存 null，開播後回填）
  offsetSource: 'replay'|'estimated',    // replay = 重播 #timestamp 精確值；estimated = 由 startDate 推算
  sources: Array<'live'|'replay'|'import'|'legacy'>,  // 累加，不重複
  firstSeenAt: number, lastSeenAt: number,
  deleted?: boolean, deletedAt?: number, // 被管理員刪除時保留原內容並標記
  fp: string,                            // 後備去重指紋（F-14）
  // v28
  offsets: { v1?: number, v2?: number, … }, // F-18：各版本的 offset；videoOffsetSec 恆等於 offsets.v1（相容）
  aliasIds: string[] }                   // F-14：被後備去重或舊版 id 對應合併進來的其他 id，之後同 id 再出現直接命中
```
> v28 遷移（同屬 `DB_VERSION` 2，因 v1 從未有正式資料）：既有紀錄補 `offsets: { v1: videoOffsetSec }`（有值時）、`aliasIds: []`；streams 補 `versions: []`、`linkedVideos: []`、`approxBytes`、`popoutCaptureCount: 0`。

**pinned_messages**（keyPath `id`；索引 `videoId`）— 結構同 messages，另加 `pinnedAt`（首次置頂）、`pinnedLastAt`（v39：最後一次置頂；同一則合併時更新，見 F-07）。

**capture_sessions**（v27，keyPath `id` 自動遞增；索引 `videoId`）— 每次開始收錄記一筆（F-14）
```js
{ id, videoId, source: 'live'|'replay'|'popout' /* v28：F-19 */, startedAt: number, endedAt: number|null,
  firstOffset: number|null, lastOffset: number|null,  // 本次收錄涵蓋的 videoOffsetSec 範圍（pre 可為負）
  phases: Array<'pre'|'live'|'post'>,                 // 本次收錄涵蓋哪幾段
  added: number, merged: number,                      // 新增筆數／合併（已存在）筆數
  // v28
  versionId: string,          // F-18：本次收錄對應的版本（live／popout 恆為 v1）
  lastWriteAt: number|null,   // 最後一次寫入時間；未收到 CAPTURE_END 時以此補 endedAt
  firstTs: number|null, lastTs: number|null }  // 本次收錄涵蓋的 timestampAbs 範圍（直播收錄的覆蓋範圍以此計算）
```
- **覆蓋範圍合併**（v28，F-19 第 10 節）：同一場所有 session 的範圍（直播收錄用 `timestampAbs`、重播用 offset）合併成區間清單；所有 session 都沒涵蓋的時段為「空檔」。資料層提供 `coverage(videoId)` 回傳 `{ live: 區間[], replay: { [versionId]: 區間[] }, gaps: 區間[] }`，後台以醒目樣式標出空檔。
- 超過 2 分鐘沒有寫入且未結束的 session，在 SW 啟動、`CAPTURE_START`、`LIST_STREAMS` 時以 `lastWriteAt`（無則 `startedAt`）補上 `endedAt`。
- （v33，`docs/review-2026-11-16.md` 追加三 B-1、F-1）**重新載入不算新的一次收錄**：`CAPTURE_START` 時，同一 `videoId`、同一 `source`、同一 `versionId` 的上一筆在 60 秒內結束（或 60 秒內仍有寫入）→ 沿用同一筆（清除 `endedAt`、`reloads` +1、回傳 `resumed: true`），不增加 `liveCaptureCount` 等（`CAPTURE_MERGE_GAP_MS`）。**空的收錄紀錄不計入**：結束時（`CAPTURE_END` 或逾時補結束）`added + merged === 0` 的 session 直接刪除，並扣回場次的收錄次數。F-19 自動接手改以每次 `CAPTURE_START` 換新的 `gen` 判斷「期間是否重新開始收錄」（重新整理會沿用同一個 session id）。

**diag_log**（v35，`DB_VERSION` 3；keyPath `seq` 自動遞增；索引 `ts`）— F-20 診斷記錄，不屬於聊天存檔
```js
{ seq, ts, probe: 'P1'…'P8', kind, ctx: { env, source?, videoId?, tab? }, data /* 已消毒：只有筆數、標籤、屬性名稱、時間 */, sz /* 估計大小 */ }
```

**channels**（keyPath `handleOrId`）
```js
{ handleOrId, displayName, avatar, fetchedAt /* 7 天過期 */ }
```

### 4.2 runtime 訊息（`chrome.runtime.sendMessage`，皆帶 `type` 欄位）

| type | 方向 | payload |
|---|---|---|
| `SAVE_MESSAGES` | chat frame → bg | `{ videoId, stream, messages[] }` |
| `SAVE_PINNED` | chat frame → bg | `{ videoId, message }` |
| `NEW_MESSAGES` | bg → viewers | `{ videoId, messages[] }` |
| `QUERY_MESSAGES` | viewer → bg | `{ videoId, filter }` → 回傳 `messages[]` |
| `LIST_STREAMS` / `DELETE_STREAM` / `EXPORT_STREAM` | viewer/popup → bg | 依名稱 |
| `RESOLVE_CHANNELS` | 面板／後台 → bg | `handles[]`。（v51，T6.2，32.10）畫面上還沒有頻道名稱的作者 → 排到解析佇列最前面（可見優先），回傳 `{ queued, prioritized }`（F-03） |
| `CHANNEL_RESOLVED` | bg → viewers | `{ handleOrId, displayName, avatar }` |
| `CAPTURE_START` / `CAPTURE_END` | chat frame → bg | `{ videoId, source }` → 回傳 `captureSessionId`（v27，F-14；`CAPTURE_END` 在 `pagehide`／導航時送出，送不到時由 bg 以最後寫入時間補 `endedAt`） |
| `RESET_STREAM` | viewer → bg | `{ videoId }`（v27：「清空此場次後重新收錄」，需二次確認） |
| `RECLASSIFY_SYSTEM` | viewer → bg | `{ videoId? }`（v27，F-13：依目前 `selectors.js` 重新分類既存的 `system` 紀錄，一次性） |
| `MESSAGE_DELETED` | chat frame → bg | `{ videoId, id, deletedAt }`（v27，F-14） |

v28 補充與新增（回應一律為 `{ ok: true, ... }` 或 `{ ok: false, error }`）：

| type | 方向 | payload → 回應 |
|---|---|---|
| `CAPTURE_START` | chat frame／彈出視窗 → bg | `{ videoId, source: 'live'|'replay'|'popout', duration?, stream? }` → `{ allowed, reason?, captureSessionId, versionId }`；`allowed: false`（F-15 暫停）時不建 session，content script 只修剪不擷取 |
| `SAVE_MESSAGES` | 同上 | `{ videoId, stream, messages[], captureSessionId?, source }` → `{ added, merged }`；暫停中回 `{ ok: false, error: 'paused' }` |
| `GET_CAPTURE_POLICY` | content／popup → bg | `{ channelHandle? }` → `{ allowed, reason: null|'global'|'channel' }`（F-15） |
| `GET_STORAGE_USAGE` | viewer → bg | `{}` → `{ usage, quota, warnBytes, warn, streams: [{ videoId, title, messageCount, approxBytes }] }`（F-16） |
| `DELETE_STREAMS` | viewer → bg | `{ videoIds[] }`（F-16 批次刪除，需二次確認） |
| `LIST_CAPTURE_SESSIONS` | viewer → bg | `{ videoId }` → `{ sessions[], coverage }` |
| `MIGRATE_LEGACY` | viewer → bg | `{}` → `{ legacyCounts, migratedCounts }`（F-11 手動重新遷移） |
| `IMPORT_DATA` | viewer → bg | `{ data, dryRun? }`（已解析的 JSON 物件；`.json.gz` 由 viewer 先解壓）→ `{ streams, messages, added, merged }`；`dryRun` 為預覽，不寫入 |
| `EXPORT_STREAM` | viewer → bg | `{ videoId? }`（省略 = 全部，供 F-17 備份）→ v3 匯出物件 |
| `SET_VERSION_LABEL` | viewer → bg | `{ videoId, versionId, label }`（F-18） |
| `LINK_VIDEO` / `UNLINK_VIDEO` | viewer → bg | `{ videoId, linkedVideoId, label?, offsetShift? }`（F-18 第 6 點；同一 `linkedVideoId` 再次 LINK 為更新） |
| `FETCH_STREAM_META` | bg 內部 | `{ videoId }`（F-19：彈出視窗缺場次資訊時抓 watch 頁 meta，T3 實作） |
| `DIAG_LOG` | content → bg | `{ records: [{ probe, kind, ctx, data }] }` → `{ accepted, active }`（v35，F-20；記錄中才送） |
| `DIAG_CONTROL` | 擴充功能頁面 → bg | `{ op: 'start'|'stop'|'status'|'export'|'summary'|'clear', opts? }`（v35，F-20；管理操作） |

### 4.3 frame 間訊息（`window.postMessage`）

所有訊息格式：`{ __ytcas: true, type, ... }`。接收端**必須**檢查 `__ytcas === true`、`event.source` 為預期的 frame，以及 `event.origin`：
- chat frame ↔ top frame：`event.origin === 'https://www.youtube.com'`。
- top frame ↔ viewer iframe：top 端檢查 `event.origin` 等於 `new URL(viewerIframe.src).origin` 或 `'chrome-extension://' + chrome.runtime.id`（v22：`use_dynamic_url: true` 時 `chrome.runtime.getURL()` 可能回傳動態 ID，origin 不一定等於 `runtime.id`）；viewer 端檢查 `event.origin === 'https://www.youtube.com'`。

**訊息 id 補救**（v21）：置頂、降落橫幅等取不到 YouTube 訊息 id 時，以 `type + authorHandle/authorChannelId + 內容文字 + timestampAbs` 計算雜湊作為 `id`（前綴 `ytcas-`）。

**直播中 `videoOffsetSec`**（v21）：由直播開始時間（top frame 的 `meta[itemprop="startDate"]` 或等效來源，選擇器放 `selectors.js`）推算 `(timestampAbs - startedAt) / 1000`；取不到時存 `null`。

| type | 方向 | payload |
|---|---|---|
| `CHAT_INPUT_STATE` | chat frame → top | `{ hasInput: boolean, bottomZoneHeight: number, popupOpen: boolean, popupTop: number }`（px，相對 chat frame 視窗；v24 起 `inputHeight` 改名 `bottomZoneHeight`，定義見 6.3）。（v49，T6）另帶 `vh`（量測時的視窗高度，top 據此判斷是否過期）、`inputH`（`#input-panel` 高度）、`src`（`whitelist`／`overlay`／`fallback`／`none`；v50 加 `zone`）、`overlayIgnored`；（v50，T6.1）`purchase`（`$` 流程進行中，6.8）；只有數字、布林與來源代碼 |
| `CHAT_INPUT_REQUEST` | top → chat frame | （v49，T6）要求立即重新量測並回報（面板開啟、iframe 重新載入後） |
| `PANEL_INSET` | top → 面板 iframe | （v49，T6，6.2 第 5 點）`{ bottom: px }`：面板底部被原生互動區蓋住的高度；面板整體 `padding-bottom`，清單與「↓ 恢復自動捲動」都在其上 |
| `TOGGLE_PANEL` | chat frame → top | `{}`（v24：使用者點了聊天室頂部列的 F-09 按鈕；top 端只接受 `event.source === iframe#chatframe.contentWindow` 且 origin 為 youtube.com） |
| `THEME` | top → viewer iframe | `{ theme: 'light'|'dark' }`（v27：top frame 監看 `html[dark]` 的實際外觀，開啟面板時送一次、變更時再送；面板依 `themeMode` 決定是否採用，見 10.2） |
| `VOD_TIME` | top → viewer iframe | `{ currentTime }`（每 250ms 或 `timeupdate`）。（v41）實際送出 `{ currentTime, paused, duration, seekStart, seekEnd, live, at }`：`seekStart`／`seekEnd` 為 `video.seekable` 範圍（直播的 DVR 可回放範圍），`live` 為 `isLiveBroadcast` meta 為 true 且沒有 `endDate`，`at` 為取樣時間（ms）；另在 `seeked` 時立即送出，暫停中且沒有變化時不重送。（v50，T6.1，30.4）另帶 `anchorA`：面板回報過的本頁直播錨點（同一部影片；沒有為 `null`），面板 iframe 重建後沿用（F-08） |
| `LIVE_ANCHOR` | 面板 iframe → top | （v50，T6.1，審查十一 30.4）`{ wallA: number \| null }`：直播牆上時間錨點採用（數字）或作廢（`null`）。top 依影片記住，經 `VOD_TIME.anchorA` 交回（F-08） |
| `SEEK_TO` | viewer iframe → top | `{ seconds }`（v41：影片時間；top 限制在 `seekable` 範圍內） |
| （v42 說明） | top → viewer iframe 的送出方式 | `web_accessible_resources` 設 `use_dynamic_url` 時，面板 iframe 的 `src` 是動態 ID 的網址，面板文件的實際 origin 可能是擴充功能 ID。top 一律以 `src` 的 origin 與 `'chrome-extension://' + runtime.id` **兩者**為 targetOrigin 各送一次（不符的被瀏覽器丟棄，面板只收到一次）。v41 只用 `src` 的 origin，實機上 top → 面板的訊息全部被丟棄（審查十一 13.1 (A)） |
| `PANEL_READY` | viewer iframe → top | `{}`（v41：面板載入完成；top 回送 `THEME`、最近的 `CAPTURE_STATUS` 與 `VOD_TIME`）。（v64）top 收到後隱藏載入中狀態；面板 iframe 設 `src` 後 `C.PANEL.LOAD_TIMEOUT_MS`（10 秒）內沒收到 → 記 `load-timeout`（`attempt`、`ms`、`iframeLoaded`、`loadMs`、`hidden`）並重新設定 `src`，最多 `LOAD_RETRIES`（2）次；之後顯示「重新載入面板」「關閉優化面板」。收到時記 `ready-time`（`ms`、`loadMs`＝iframe `load` 事件的時間、`attempt`、`hidden`）。載入中狀態在 iframe 下層（iframe `z-index: 1`），iframe 畫出內容後自然蓋住 |
| `PANEL_LOADED` | viewer iframe → top | （v64）`{ queryMs, indexMs, firstScreenMs, sinceStartMs, n }`：第一次載入資料完成的各階段時間（只有數字）；top 記到 P4 `panel-loaded`／P6 `popout-panel-loaded` |
| `PAGE_DIAG` | viewer iframe → top | （v64）面板 ⋯「診斷統計」：請 top 在頁面上開／關診斷統計框（F-20）；不在嵌入模式時面板內顯示 |
| `PANEL_CLOSE` | viewer iframe → top | `{}`（v41：面板頂部列的「關閉優化面板」） |
| （v43）`VOD_TIME` 追加欄位 | top → viewer iframe | `seeks`：`video` 的 `seeked` 事件累計次數（面板看到變化就視為使用者跳轉）；`liveHead`：播放器「直播」徽章判定在最新 `true`／不在最新 `false`／讀不到 `null`；`badge`：判定依據（`class`／`disabled`／`behind`／`missing`／`hidden`，只供連線狀態顯示）。徽章選擇器在 `selectors.js`（`top.liveBadge`、`top.liveHeadClass`），**待實機確認** |
| `PANEL_STATE` | top → chat frame；chat frame → top | top → chat：`{ on, paused, reason: null|'theater'|'small' }`（頂部列按鈕的狀態與停用樣式）；chat → top：`{ headerMounted: true }`（頂部列按鈕已掛上，供錨點檢查）。（v43）top → viewer iframe：`{ paused }`（握手時與退讓狀態改變時送出；退讓中面板暫停補讀） |
| `STREAM_INFO_REQUEST` | chat frame → top | `{}`（v29：chat frame 啟動時向 top frame 要場次資訊；收到前每秒重送，最多 30 秒） |
| `STREAM_INFO` | top → chat frame | `{ videoId, title, channelName, channelHandle, channelUrl, startDate, endDate, isLiveBroadcast, duration }`（v29：`startDate`／`endDate` 為 ms 或 `null`；`duration` 為秒（四捨五入）或 `null`，直播中為 `null`。收到 `STREAM_INFO_REQUEST`、`yt-navigate-finish`、`durationchange` 時送出；只送給 `iframe#chatframe.contentWindow`） |
| `CAPTURE_STATUS` | chat frame → top；top → viewer iframe | `{ videoId, capturing: boolean, reason: null|'paused'|'no-items'|'no-video-id'|'disconnected' }`（v29：狀態變化時送出；top frame 用於 F-19 自動接手與之後 popup 狀態）。（v41）另帶 F-12 結果 `f12`、`viewMode`（F-12 結果出來時也送一次）；top 轉送給面板，作為 F-12 說明文字 |

> （v29）嵌入式 chat frame 的網址通常只有 `continuation` 參數、沒有 `v`，所以 `videoId` 以 `STREAM_INFO` 為準；網址有 `v` 時先採用網址值。彈出式聊天室沒有 top frame，`videoId` 取自網址 `v`，場次資訊由 background 的 `FETCH_STREAM_META` 補齊（F-19）。

---

## 5. 功能規格與驗收條件

> 每項都有 **AC（Acceptance Criteria）**，Claude Code 完成後必須逐條自我檢查，並更新 `docs/test-checklist.md`。

### A. 效能與資料收錄

**F-01 直播低記憶體佔用**（v2.6.0 已驗證可行，重寫照做）
- （v28）**數量觸發為主、計時器保底**：Chrome 會節流背景分頁的計時器（可能慢到約每分鐘一次），只靠計時器時背景分頁的 DOM 會持續累積。因此在擷取用的 `MutationObserver` 回呼中（擷取完成後），`#items` 下節點數超過 **45** 就立即 `remove()` 最舊的已擷取節點；另以 `setInterval` 每 3.5 秒保底修剪一次。
- 監聽 `yt-navigate-finish`，切換影片時清除舊 observer、計時器與殘留空白圖片節點。
- （v31，`docs/review-2026-11-16.md` 追加 T3.3）**一律從最舊的節點移除**，不得跳過未擷取的舊節點去移除較新的節點（v29 的「只移除已擷取節點」在列表開頭有一批未擷取節點時會卡住：新訊息一擷取就被移除、舊節點永遠留著）。最舊節點未擷取時：收錄中 → 先擷取再移除（解析失敗標 `skip` 後移除）；暫停、無 videoId、失去連線 → 直接移除；等待場次資訊（`pending`）→ 保留以便回溯，但超過硬上限 **200** 時先解析排入佇列（收錄開始後才送出）再移除最舊的。
- （v31）**回溯擷取的時機**：開始收錄時、YouTube 換掉 `#items` 元素而重新掛上 observer 時、F-12 切換完成後；回溯前先確認目前掛的就是 `chat.items` 對應的元素。另以 3.5 秒保底計時器補掃 observer 漏掉的節點。收錄統計含診斷欄位 `itemsIsCurrent`、`unmarkedNodes`、`observedAdded`、`backfillRuns`、`backfillCaptured`、`lateCaptured`、`dupCaptured`（只有筆數）。
- AC：連續播放高流量直播 2 小時，聊天室訊息節點數恆 ≤ 50；**分頁在背景 30 分鐘後，聊天室訊息節點數仍 ≤ 50**（v28）；切換 3 部影片後無重複 observer（以 console 計數確認）。（v31）連續收錄 5 分鐘後 `#items` 子節點 ≤ 50、其中未擷取數 ≤ 5；新訊息在原生聊天室中可見，直到被更新的訊息推出上限為止（不可一出現就被移除）。

**F-02 完整富媒體歷史保存**（v2.6.0 已驗證可行，重寫照做）
- 保存文字、官方 Emoji、會員貼圖（`src` + `alt`）、雙時間軸、頭像、頻道直連網址。
- 被修剪前一定先完成擷取（擷取在 MutationObserver 回呼內同步完成，修剪只動已擷取節點：以 `data-ytcas-saved="1"` 標記）。
- （v32，`docs/review-2026-11-16.md` 追加二 T3.4）**只有 `#items` 的直接子節點是訊息**。observer 為了刪除偵測帶 `subtree`，`childList` 也會回報訊息內部的後代（徽章、圖示、按鈕、文字 span、`dom-if` 等），必須只處理 `record.target === #items` 的新增；擷取函式開頭另加防呆（父元素不是 `#items` 就略過）。「未知訊息元件」也只對直接子節點輸出。
  - **清除已寫入的垃圾紀錄**（一次性資料庫維護）：Service Worker Console 執行 `YTCAS_BG.cleanupJunkSystem({ dryRun })`（未指定時為預覽 `dryRun: true`，只回傳各 `rawTag` 筆數；v33：`keptByTag` 另列出保留的 `system` 紀錄各 `rawTag` 筆數，方便檢查是否還有漏網的子元件；`dryRun: false` 才刪除並重算場次 `messageCount`）。對象：`type: 'system'`，`rawTag` 不以 `yt-live-chat-`／`ytd-sponsorships-` 開頭或屬於 `selectors.js` 的 `nonMessageTags` 子元件清單（v33：另以規則判斷，`yt-live-chat-*` 中以 `-view-model`、`-badge-renderer`、`-chip` 結尾或含 `-button-` 者一律視為子元件；直接子節點的訊息元件都是 `*-renderer`），`sources` 只含 `live`／`popout`／`replay`，且 `firstSeenAt` ≥ T3 部署時間（`T3_DEPLOYED_AT`，2026-11-15 23:00 +08:00）。舊資料遷移與匯入的紀錄一律不動。（v34，追加五 A-2）**白名單優先**：`messageTypeByTag` 與 `knownMessageTags`（歡迎提示、佔位、跑馬燈）的標籤一律不視為子元件；子元件垃圾只清 `firstSeenAt` 在 T3 部署與 **T3.4 部署（`T34_DEPLOYED_AT`，2026-11-16 01:51 +08:00）** 之間的紀錄（T3.4 起只擷取直接子節點，之後的 `system` 都是真訊息）。
  - （v33，T3.5）**聊天室歡迎／守則提示**（`yt-live-chat-viewer-engagement-message-renderer`）每次重新整理元素 id 都不同：收錄時改以 `constants.js` 的 `viewerEngagementId(videoId, runs)`（`ytcas-ve-` ＋ 場次與正規化內容的雜湊）作為 id，同一場同內容只存一筆。`cleanupJunkSystem` 一併合併既有重複：同一場同內容保留 `firstSeenAt` 最早的一筆、改用內容 id（原 id 記入 `aliasIds`），其餘刪除；範圍限制同上（收錄來源、T3 部署後）。
- 置頂訊息擷取（v25 確認）：新版面置頂列位於輸入列上方，來源仍是 `yt-live-chat-banner-manager`（`chat.bannerContainer`）＞ `yt-live-chat-banner-renderer` ＞ `#contents` 內的 `yt-live-chat-text-message-renderer#<訊息 id>`（結構同一般訊息），見 `docs/youtube-dom-notes.md` 2.4。
- （v42，T5.1，審查十一 13.1 (C)）**直播訊息時間精度**：`#timestamp` 只到分鐘。observer 即時擷取的訊息，若擷取時間與顯示的分鐘（取中點）相差 ≤ 90 秒，`timestampAbs` 用**到達時間**（`tsSource: 'arrival'`）；回溯、補掃、修剪前補擷取的歷史訊息與相差太多的，用顯示時間（`'clock'`：擷取時間落在該分鐘內時為擷取時間，否則為該分鐘的開頭或最後一刻）；解析失敗用擷取時間（`'capture'`）。重播不變。`timestampUsec` 等元件的 JavaScript 屬性由頁面設定，content script 的隔離環境讀不到，不採用。
- （v51，T6.2，審查十一 32.7）**直播／待機室訊息的時間不得在未來**：實機待機室進入頁面時載入的歷史訊息有前幾天的（YouTube 只顯示時間、不顯示日期）。v50 以「晚超過 12 小時才當前一天」判斷，昨天的「下午11:13」在今天 20:22 擷取被當成今天 23:13，還被分到「直播中」。
  - 規則（`capture.js` `clockInfo`／`parseClock`）：每則有一個上限 `ceil`（預設＝擷取時間＋`C.CLOCK_FUTURE_TOL_MS` = 60 秒），取「同一個顯示時間」不晚於 `ceil` 的最近一次（往前推整天）；結果晚於擷取時間（時鐘誤差 60 秒內）→ 擷取時間。沒有上午／下午標記且 ≤ 12 點 → h 與 h＋12 兩種解讀取不晚於 `ceil` 的較晚者。
  - **回溯擷取依 DOM 順序重建日期**：`#items` 依時間排列，從最新一則往回，每一則的 `ceil` ＝下一則（較新）的時間 → 可以重建跨好幾天的日期。重建後早於擷取時間超過 24 小時的標 `tsSource: 'clock-ambiguous'`（中間可能隔了不只一天；面板「≈」的說明加「日期可能不準」）。
  - F-20：P1 `clockFuture`（以「今天」解讀會在未來、往前推了的筆數）、`clockAmbiguous`、`tsSource.ambiguous`；P7 `ts-format`（原因 `future`／`ambiguous`／`unparsed`，`#timestamp` 的形狀：數字 → `d`、上午／下午 → `A`／`P`、其他字元 → `?`，加 `Date.now()`、`getTimezoneOffset()`、`Intl` 時區名稱；不記原文）。
  - background 寫入時的保底：`tsSource` 為 `clock` 的直播訊息晚於寫入時間＋60 秒 → 往前推整天、標 `clock-ambiguous`（還沒重新注入的舊版擷取端）。
  - 既有資料：`YTCAS_BG.fixFutureTimes()` 預覽（筆數、phase 會改變的筆數、最多晚幾分鐘、各場筆數，videoId 4 碼）→ `{ dryRun: false }`：時間晚於該筆 `firstSeenAt`＋60 秒（到達時間、重播來源除外）→ 往前推整天到不晚於寫入時間，phase／offset 依場次重算，標 `clock-ambiguous`（舊資料沒有保存原始文字與 DOM 順序，無法依順序重建），重算場次的 `lastMessageAt`。
  - （v48，T5.7，審查十一 28.3）**背景分頁的限制**：分頁在背景時 Chrome 會節流（計時器在背景 5 分鐘後最多每分鐘一次），YouTube 聊天室的更新會**成批到達**，到達時間不是發送時間。擷取端在 `document.hidden` 時，同一次 observer 回呼新增超過 `C.ARRIVAL_HIDDEN_BATCH_MAX` = 2 則 → 這批**不用到達時間**、改用顯示時間（`clock`）；背景時仍逐則到達（批次 ≤ 2）照常用到達時間。審查提的「到達時間落在顯示的那一分鐘內就採用」不採用：成批到達時，同一分鐘內的到達時間仍可能晚數十秒，秒數看起來精確但是錯的，比只到分鐘更容易誤導。因此**背景分頁的直播訊息可能只有分鐘精度**（實機 `_k5N…` 秒數全是 `:14`）；檢視器以「≈」標示（F-08）。F-20 P1 記錄 `tsSource` 分布（arrival／clock／capture）、背景擷取筆數與批次大小，用來確認實際比例。
  - （v48，審查十一 28.3 第 3 點，使用者 2026-11-22 同意）**「≈」標記**：`tsSource: 'clock'` 且不是重播來源（`offsetSource` 不是 `replay`）的訊息，時間碼前加淡色「≈」（`--ytcas-text-3`，`aria-hidden`；卡片內跟隨卡片文字色），`title` 加「只精確到分鐘（YouTube 只顯示到分鐘）」。面板與後台一致；VOD 排序（顯示影片時間）時不加。
- （v42，T5.1，審查十一第 10 節）**頭像延遲載入**：擷取當下 `yt-img-shadow` 的 `img` 可能還沒有 https 網址（空的或 `data:` 佔位圖）。擷取端監看該 `img` 的 `src` 最多 10 秒，取得後補送同一則（F-14 只補空欄位）；節點被修剪或逾時就放棄，同時監看上限 60。background 寫入時，沒有頭像的訊息以**同場次同作者**（`@handle` 或頻道 id，**不用名稱**）已知的頭像補上。檢視器顯示順序：訊息本身 → 同場次同作者 → `channels`（F-03）→ 首字圓點。既有紀錄：`YTCAS_BG.fillAvatars()`（預覽）／`{ dryRun: false }`。（v45，審查十一 20.3）快取上限：background 每場 5,000 位作者、最多 5 場；面板 `PANEL.AVATAR_CACHE_MAX` = 2,000 位（LRU）。
- （v44，T5.3，審查十一 17.2）**圖片網址正規化**（表符、頭像、超級貼圖、禮物共用）：先用 `src` 屬性值、協定相對網址（`//host/…`）補 `https:`，不行再用瀏覽器已解析的 `.src`；只接受 https（`data:`、`blob:`、`javascript:`、`http:` 丟棄）。超級貼圖的 `img` 套用與頭像相同的延遲載入補送（統計 `stickerLate`／`stickerMissing`），並存 `stickerAlt`；檢視器沒有圖或圖載入失敗時顯示 alt，都沒有才顯示 🏷。既有沒有 `stickerSrc` 的紀錄無法補回。貼圖 `img` 的實際格式待實機確認（dom-notes 2.7）。
- （v44，T5.3，審查十一 17.1）**訊息中的連結**：`runs` 的文字片段可帶 `link: { url }`（`{ text, link: { url } }`）。`#message` 內的 `<a href>`：YouTube 的 `/redirect?…&q=<網址>` 解出 `q`；站內連結（頻道、影片、`#hashtag`）保留為 `https://www.youtube.com/…` 的完整網址；只接受 `http:`／`https:`，其他協定只留文字。background 寫入時（擷取、匯入、遷移）再檢查一次。檢視器以 `<a target="_blank" rel="noopener noreferrer">` 呈現，文字照原樣（可能是截斷的），`title` 為完整網址，一律 `textContent`。匯出包含完整網址；舊版 JSON 的 link 片段一併轉入。既有紀錄只存了截斷的文字，無法補回。連結的 DOM 結構待實機確認（dom-notes 2.8）。
- **時間戳**（v25）：直播訊息的 `span#timestamp` **有值**，`yt-live-chat-renderer[hide-timestamps]` 只是以 CSS 隱藏。擷取時直接讀 `#timestamp` 文字（當地時間字串；實機長度約 7 字元，確切格式待 T3 實作時確認，解析需容許上午／下午與 AM／PM 兩種寫法），配合擷取當下的日期還原 `timestampAbs`；還原結果比擷取時間晚超過 12 小時時視為前一天（跨日校正）；解析失敗時以擷取時間為準。`videoOffsetSec` 仍以 `startDate` 推算（4.3）。（v29）`#timestamp` 只到分鐘：`timestampAbs` 取「擷取時間夾在該分鐘範圍內」的值（`clamp(擷取時間, 該分鐘起點, 起點 + 59.999 秒)`），即時訊息因此保有秒級精度，回溯擷取的舊訊息則落在該分鐘的最後一刻。
- **身分**（v25）：以 `yt-live-chat-text-message-renderer[author-type]`（`owner`／`moderator`／`member`…）為主，`#chat-badges` 內的徽章為輔（例如 `verified`）。
- **未知訊息元件**（v25）：`#items` 下出現不認識的元件標籤時，`console.info('[ytcas] 未知訊息元件', tagName)`（每種標籤一次），並以 `type: 'system'` 保存，不丟棄。尚未在實機出現的類型（SC 文字版、禮物購買、降落、里程碑、投票內部元件）在 `selectors.js` 標「待實機確認」。
- **VOD 重播（`/live_chat_replay`）**（v26，實機確認）：`span#timestamp` 有值（影片時間，如 `1:23`，CSS 隱藏）→ **直接解析為 `videoOffsetSec`**（`h:mm:ss`／`m:ss`）；`timestampAbs` 以 `startedAt + videoOffsetSec` 推算，取不到 `startedAt` 時存擷取時間。
- **略過佔位元素**（v26）：`yt-live-chat-placeholder-item-renderer` 不擷取、不計入未知元件。
- **會員訊息欄位對應**（v26）：`yt-live-chat-membership-item-renderer`（`type: 'membership'`）：`#header #author-photo img#img` → `authorAvatar`；`#header-content #author-name` → 名稱；`#chat-badges` → 徽章；`#header-primary-text`、`#header-subtext` → `runs` 開頭的系統文字（例如加入會員、會員月數；有 `has-primary-header-text` 屬性時 primary 為主標）；`#content #message` → 使用者留言（里程碑訊息，可能為空）；`#timestamp`（此元件為 `div#timestamp`）→ 時間。
- **收到贈送會員**（v26）：`ytd-sponsorships-live-chat-gift-redemption-announcement-renderer` 歸入 `type: 'membership'`（內部結構待實機確認；先保存作者與可見文字）。跑馬燈內的 `yt-live-chat-ticker-sponsor-item-renderer` 不擷取（同一事件已在訊息列表出現）。
- （v28）**批次送出以筆數為主**：累積滿 50 筆立即送出，未滿時以 1 秒計時器保底（背景節流時計時器可能延遲，但筆數觸發不受影響）；送出失敗的重試規則見 3.2。
- （v28）**啟動時回溯擷取**（通則，適用嵌入式、彈出視窗、重播）：聊天室載入時 YouTube 會一次帶出最近一批訊息，`MutationObserver` 只看得到之後新增的節點，因此開始收錄時必須先把 `#items` 內已存在的訊息全部擷取一次；重複的部分由 id 去重（F-14）。
- （v27）禮物訊息見 F-13；重複收錄、合併、刪除標記與 `phase` 見 F-14。
- AC：同一訊息不重複寫入（以 `id` 去重，合併規則見 F-14）；匯出 JSON 與畫面數量一致。

**F-03 全自動頻道名稱解析**（v2.6.0 已驗證可行，重寫照做）
- 無手動改名按鈕。`@Handle` 由 bg 抓頻道頁 `og:title`、`og:image` 解析；併發上限 **3**，失敗指數退避，快取 **7 天**。
- 顯示：主名稱 = 頻道名稱，副標淡色 = `@Handle`。
- （v25）直播訊息沒有作者連結，`authorChannelId` 多數情況取不到：解析與快取（`channels` store 的 `handleOrId`）**以 `@handle` 為鍵**；`authorUrl` 以 `https://www.youtube.com/@handle` 組成。
- AC：解析失敗時退回顯示 `@Handle`，不得顯示空白。
- （v40，T4.2，`docs/review-2026-11-17.md` 9）先以 `credentials: 'omit'` 抓頻道頁；HTTP 成功但沒有 `og:title`（例如被導向同意頁或拿到精簡頁面）時，比照 watch 頁以 `include` 重試一次；HTTP 錯誤（例如 404）不重試。成功紀錄記 `credentialsUsed`；達到重試上限的失敗紀錄記 `failReason`（ASCII 短字串）與 `failInfo`（HTTP 狀態、是否導向 consent 或其他網域、有無 `og:title`／`og:image`、頁面 KB 數、重試結果，只有數字與布林值）。統計：`await YTCAS_BG.channelStats()`（只有筆數與原因分布，不含 handle 與名稱）；失敗紀錄重新排入：`YTCAS_BG.retryFailedChannels()`（預覽）／`{ dryRun: false }`。Console 的失敗記錄只有原因與上述布林值。
- （v51，T6.2，審查十一 32.10）實測（使用者 `channelStats()`）：14,142 個中成功 14,140、最終失敗 2（404），**佇列積壓 574**；另有暫時性的網路錯誤（`Failed to fetch`）。面板「只有 @handle」的主因是積壓，不是解析失敗。
  - **可見優先**：面板每 3 秒把畫面上還沒有頻道名稱的作者 handle（最多 50 個）送 `RESOLVE_CHANNELS`（同一組 30 秒內不重送、分頁在背景不送）；background 排入（還沒排入或快取過期的）並標 `prio`，佇列依 `prio` 新到舊、其餘依加入時間 `addedAt` 處理。
  - **網路錯誤**（`fetch` 本身拋錯、沒有 HTTP 狀態）：不計入該 handle 的嘗試次數（同一個 handle 連 5 次後才照一般失敗計），30 秒後再試；**連續 2 次起整個佇列暫停** 30 秒 × 2^(n−2)（最多 10 分鐘），成功或 HTTP 回應後歸零。**併發維持 3**（`CHANNEL_RESOLVE_CONCURRENCY`），積壓持續偏高時再依處理速度與網路錯誤率評估調到 4～5。
  - `channelStats()` 增加：`netErrors`（累計）、`netErrorsLastHour`、`oldestWaitMin`（佇列中最舊一筆等了幾分鐘；v50 以前排入的沒有時間，另列 `oldestUnknownAge` 筆數）、`perMinLast10`（近 10 分鐘每分鐘處理筆數）、`prioritized`、`inflight`、`concurrency`、`pausedSec`、`consecutiveNetErrors`。只有數字。
  - 單一 handle：`await YTCAS_BG.channelInfo('@handle')` → `status`（`ok`／`stale`／`pending`／`resolving`／`retry`／`failed`／`unknown`）、`hasName`、嘗試次數、網路錯誤次數、`retryAt`、`queuedAt`、`lastTriedAt`、`fetchedAt`、失敗原因代碼與 HTTP 狀態、`credentialsUsed`；**不回傳名稱與頁面內容**。
  - `og:title` 的解碼：全形括號、emoji 原樣保留；數字實體（十進位、十六進位）與具名實體（`&amp;`、`&lt;`、`&gt;`、`&quot;`、`&apos;`、`&#39;`）解一層（測試：「亞瑟Arthur【精華剪輯】」）。

**F-11 v2.6.0 舊資料遷移與 JSON 匯入**（v22 新增）
- **自動遷移**：v3 第一次啟動時（及後台手動「重新遷移」），若偵測到 v2.6.0 的 IndexedDB（`YTLiveChatArchiverDB_V6`，結構與欄位對照見 `docs/legacy-v2.6.0-data.md`），由 background **唯讀開啟並複製轉換**到 `ytcas-v3`。
  - 開啟舊資料庫時**不得**指定版本號或觸發 `onupgradeneeded`；若開啟時意外進入 `onupgradeneeded`（代表舊資料庫不存在），必須 `abort()` 該交易，不得建立空的舊資料庫。
  - **不得**升級、修改或刪除舊資料庫。
  - 以 `id` 去重，可重複執行；完成後在 `chrome.storage.local` 記錄 `legacyMigratedAt`、`legacyCounts`（舊庫各 store 筆數）與 `migratedCounts`（實際寫入／略過筆數）。
  - （v29）自動遷移只在 `legacyMigratedAt` 不存在時執行一次，舊資料庫不存在時也會寫入（`legacyCounts: null`）。為了之後從備份還原舊資料庫、或第一次遷移時舊庫暫時讀不到的情況，T7 後台「設定 → 進階」提供 **「重新執行 v2.6.0 舊資料遷移」** 按鈕：送 `MIGRATE_LEGACY`（強制執行，以 `id` 去重），需二次確認；旁邊顯示上次遷移時間與各 store 筆數（舊庫不存在時顯示「未偵測到舊資料」）。T7 之前可在 Service Worker Console 執行 `YTCAS_BG.autoMigrateLegacy(true)`。
  - 舊資料庫保留；後台提供「刪除舊版資料」按鈕，需二次確認，且僅在遷移筆數核對一致後才可按。
- **JSON 匯入**：後台檢視器「匯入 JSON」，支援 (1) v2.6.0 匯出格式、(2) v3 匯出格式；以 `id` 去重；匯入前顯示預覽（場次數、訊息數、重複數），完成後顯示結果。
- **v3 JSON 匯出**含 `formatVersion` 欄位（初版 `1`），確保可匯入回來。（v28：升為 **`2`**，加入 F-18 的 `versions`、`offsets`、`linkedVideos` 與 `captureSessions`；匯入相容 `1`、`2` 與 v2.6.0 格式；F-17 備份的 `.json.gz` 由 viewer 以 `DecompressionStream` 解壓後匯入。）
- 結構：`{ formatVersion: 2, app: 'ytcas', exportedAt, streams[], messages[], pinnedMessages[], captureSessions[] }`（單一場次與全部備份共用同一格式）。
- **時間碼為盡力而為**（v23）：舊資料的 `timestamp` 是擷取時間，`videoOffsetSec` 可能缺漏或有誤差；遷移資料的 VOD 同步（F-08）為盡力而為，不列入 6.5 AC。
- AC：遷移後舊資料庫筆數不變；v3 場次數與訊息數與舊資料一致；同一檔案匯入兩次不產生重複；匯入格式錯誤時顯示錯誤，不寫入任何資料。
- （v27）遷移與匯入同樣套用 F-14 的合併規則（`sources` 分別記 `legacy`、`import`）。

**F-13 YouTube 禮物（Jewels）訊息**（v27 新增）
- **背景**：YouTube「禮物（Gifts）」是觀眾以 Jewels（在手機 App 購買的虛擬貨幣）送出的動畫貼圖，送出後聊天室會顯示公告；已從直式直播擴展到橫式直播。這與「贈送會員資格（gift memberships）」是**不同的功能**。實機已確認輸入區有 `div#jewels-gifts-button`（`docs/youtube-dom-notes.md` 2.5）。
- **類型 `gift`**（`constants.js` 的 `MSG_TYPE.GIFT`）。欄位：作者、頭像、`giftName`（禮物名稱）、`giftImage`（禮物圖片，需在圖片白名單內）、`giftCount`（數量，若有）、`jewels`（Jewels 數值，聊天室有顯示才存）、`timestampAbs`、`videoOffsetSec`。
- **分類**：`superchat`、`supersticker`、`gift` 歸入「💰 SC／禮物」膠囊；贈送會員（`gift-purchase`）、收到會員（`gift-redemption`）、新會員、里程碑歸入新的「👑 會員」膠囊（F-05）。
- **元件標籤未知**：禮物公告元件尚未在實機出現，`selectors.js` 標「待實機確認」。在取得標籤前，依 F-02「未知元件」規則 `console.info` 一次並存為 `system`。使用者遇到禮物時執行 `docs/poc-clip-path.md` 附錄 D「訊息元件清單」腳本，取得標籤後補 `selectors.js`，並以 `RECLASSIFY_SYSTEM`（4.2）把既存的 `system` 紀錄重新分類：只依保存時記下的元件標籤（`system` 紀錄需保存 `rawTag`）判斷，不重新解析文字；可重複執行，結果寫入診斷（只記筆數）。
- 視覺與 SC 卡片可區分（10.4）。
- （v34，`docs/review-2026-11-16.md` 追加五 A）**元件標籤已取得：`yt-gift-message-view-model`**（2026-11-16 實機，`#items` 的直接子節點）。`messageTypeByTag` 對應 `gift`。內部結構未確認前以通用解析保存（作者、頭像、可見文字 runs、第一張非頭像圖片為 `giftImage`，並保存 `rawTag`）；結構以 `docs/poc-clip-path.md` 附錄 E 腳本取得後再補專用解析（送禮者、禮物名稱、數量）。既有存為 `system` 的紀錄以 `RECLASSIFY_SYSTEM`（SW Console：`YTCAS_BG.reclassifySystem()`）改為 `gift`；重新分類的紀錄一律標 `partial: true`（專屬欄位當初沒有解析）。
- （v45，T5.4，審查十一 20.4）實機 3 則禮物的作者都取不到（顯示「（未知）」），送禮者以 `@handle` 出現在內文開頭。結構確認前：作者取不到時以內文開頭的 `@handle`（只看 `@` 與 handle 字元格式，不比對文字）當送禮者，`authorSource: 'text'`；檢視器顯示為名稱、內文去掉開頭的 `@handle`。內文中**文字就是 `@handle` 的連結**一律指向 `https://www.youtube.com/@handle`（擷取與顯示都套用；不可「看起來能點、點了沒反應」）。**禮物結構**（標籤、屬性名稱、img 網域、尺寸、有無文字、文字是否以 `@` 開頭、連結種類；不含文字與網址）在非記錄期間也保留：content script 每個引擎最多送 5 筆（`RT.GIFT_STRUCTURE`），background 存 `chrome.storage.session` 的最近 5 筆，診斷匯出附 `giftStructures`。既有禮物：`YTCAS_BG.fixGiftAuthors()`（預覽）／`{ dryRun: false }`（補作者與 `@handle` 連結、重算指紋）；禮物名稱與圖片需要原始 DOM，無法重新解析。
- （v46，T5.5，審查十一 24.3）**內部結構已驗證**（2026-11-21，`docs/youtube-dom-notes.md` 5.3），改為**專用解析**（`selectors.js` 的 `chat.gift`）：送禮者 handle＝`#author-name-v2`（`authorSource: 'dom'`；不是 `@handle` 時存為 `authorName`；取不到時才用上面的內文 `@handle` 後備）、頭像＝`#author-photo img`、內文 `runs`＝`#message-v2`（例「贈送星星」，不含 handle）、禮物圖片＝`#gift-image img`：擷取當下沒有 `src`，與超級貼圖相同的延遲補送（`giftLate`／`giftMissing`），`alt` 存為 `giftName`。圖片網域 `www.youtube.com` 加入 `IMAGE_HOST_ALLOWLIST`（`host_permissions` 已有）。數量（`giftCount`）與 `jewels` 目前沒有對應元件，不解析。
- （v46，審查十一 24.4）**檢視器的禮物卡**：左側禮物圖片（`alt`／`title`＝禮物名稱，沒有圖時 🎁），右側**名稱列與一般訊息相同**：時間碼 → 名稱 → 名稱不是 handle 時旁邊灰色的 `@handle`（純文字，與一般訊息相同、不是連結）→ 身分徽章 →「🎁 禮物」；**點名稱＝套用使用者篩選**（F-06，與一般訊息一致；不開頻道頁）。下方內文：有 `runs` 時顯示 `runs`，沒有時顯示「送出 禮物名稱 ×數量」。內文中的 `@handle` 連結（F-02 `runs` 的 `link`）才會開頻道頁，規則與一般訊息相同。
- AC：禮物公告以 `gift` 保存並出現在「💰 SC／禮物」膠囊；與贈送會員不混淆；標籤補上前收錄的 `system` 紀錄在重新分類後改為 `gift`，筆數不變、無重複。

**F-14 重複收錄與合併規則**（v27 新增）
- **原則**：一場直播／一部影片 = 一份存檔（以 `videoId` 為鍵）；同一則訊息只存一次（以 YouTube 訊息 id 為鍵）。重複進入只會**補進缺的**，不會覆蓋，也不會另存一份。

| 情境 | 行為 |
|---|---|
| 同一場直播重新整理／離開再回來 | 同一份存檔；已存在的訊息以 id 略過，新訊息加入 |
| 直播結束後看 VOD 重播 | 同一份存檔（同 `videoId`）。重播訊息與直播收錄的 id 相同 → 合併；不同 → 後備去重 |
| 重複觀看同一部 VOD | 同一份存檔，不產生重複 |
| 兩個分頁同時開同一場 | background 以 `videoId` 為單位序列化寫入，`put` 為冪等，不重複 |
| 訊息被管理員刪除 | 保留原內容，標記 `deleted: true`、`deletedAt`；檢視器顯示「已刪除」標記（可篩選隱藏） |
| v2.6.0 舊資料遷移（F-11）、JSON 匯入 | 同一套合併規則 |

- **欄位合併**（同一 id 再次出現時）：
  - 不覆蓋已有的非空欄位（保留第一次收錄的內容）。
  - 補齊空欄位。例外：`videoOffsetSec` 在既有值為 `estimated`、新值來自重播 `#timestamp` 時，以重播值更新並改記 `offsetSource: 'replay'`。（**v28 依 F-18 修正**：只有在本次重播屬於版本 `v1`（影片長度與 v1 相符，或 v1 長度尚未知）時才更新；`offsetSource` 已是 `replay` 時永不改寫；其他版本只寫入 `offsets.vN`。）
  - 更新 `lastSeenAt`；`sources` 累加（`live`、`replay`、`import`、`legacy`）。
  - （v28）`type` 為 `system` 而新值為已知類型時，改用新值的類型與欄位（等同即時的 `RECLASSIFY_SYSTEM`）。
  - （v28）`deleted: true` 是新資訊，一律採用（`deletedAt` 取較早者）。
  - （v28）`videoOffsetSec` 改變時重算 `fp`。
- **後備去重**（只在 id 不一致時啟用）：
  - 指紋 `fp = hash(type + authorHandle + 正規化後的訊息文字（含表符 alt）+ round(videoOffsetSec / 3))`；同一 `videoId` 內 `fp` 相同且 id 不同時視為同一則，合併到先存在的紀錄，並記錄於診斷（只記筆數）。
  - `videoOffsetSec` 為 `null` 的訊息不做後備去重。
  - （v28）**只跨來源比對**：候選紀錄的 `sources` 已含本次來源時不合併（例如同一位觀眾在直播中 3 秒內連發兩次「草」，兩則都是 `live`，不得被併成一則）。`live` 與 `popout` 視為同一來源類別。
  - （v28）**只在 v1 時間軸比對**：`fp` 以 `videoOffsetSec`（v1）計算；重播屬於 v2 以後的版本時不做後備去重（時間軸不同）。
  - （v28）**別名**：後備去重合併時，把新來的 id 記入候選紀錄的 `aliasIds`；查找順序為 `id` → `aliasIds` 索引 → `fp`，同一則訊息之後再出現時直接命中，不會因跨來源限制而重複寫入。
  - （v28）**v2.6.0 舊 id**：舊 id 形如 `${videoId}_${元素 id}`，元素 id 即 YouTube 訊息 id；遷移時保留原 id，並把去掉 `${videoId}_` 前綴的部分記入 `aliasIds`，之後直播或重播收錄到同一則時以別名合併。
  - **T3 第一步必須先驗證**：同一場直播，直播中收錄的一則訊息與重播中同一則的 id 是否相同（只比對 id，不輸出內容），結果寫入 `docs/youtube-dom-notes.md`。
- （v50，T6.1，審查十一 30.5）**自己送出的訊息**：YouTube 先插入「送出中」的暫時節點，伺服器確認後換成正式節點（id 不同；實際結構待實機確認，dom-notes 2.9）。兩個都存會在面板出現兩則（實機：正式節點被當成延遲到達，時間退回顯示的分鐘）。
  - **擷取端**（`capture.js`）：只看一般文字訊息，配對鍵＝同作者＋同內容（`C.ownKey`，正規化同 `fp`）。正式節點出現時，在最近 90 秒擷取過、尚未配對的訊息中找「看得出是暫時節點」的那一筆：暫時 id（`S.isTempChatId`，格式待實機確認）、被頁面移除（不是本套件修剪、不是列表開頭）、或所在的 `#items` 已被換掉且沒有以同 id 重新出現。找到 → 正式節點**沿用暫時節點的時間**（到達時間、`tsSource`、offset、phase），並帶 `replacesId`。暫時節點晚於正式節點才被移除 → 移除當下補送一次（事後配對）。同一個節點的 id 原地改變 → 一律合併（`replaceInPlace`）。
  - **background**（`db.js` `saveMessages`）：有 `replacesId` → 同作者同內容（原地改 id 時不比對）就合併；沒有提示 → 同場次、同作者同內容、時間差 ≤ 90 秒、**其中一筆是暫時 id** 才合併，每筆正式訊息最多配一筆。合併後以**正式 id 為主**、暫時 id 記入 `aliasIds`，時間取到達時間那一筆；場次筆數扣回。
  - **不可合併**：兩筆都是正式 id（同一個人連續送出相同內容、不同人的「8888」）、不同作者、超過 90 秒、本套件修剪掉的舊節點、列表開頭被 YouTube 移除的節點。`replacesId`／`replaceInPlace` 不存入紀錄。
  - 檢視器收到合併後的紀錄時，清單中以 id 或別名對到的其他筆一併移除，依新的時間重新排列。
  - 既有資料：`YTCAS_BG.fixOwnDuplicates()` 預覽（筆數、各場筆數，videoId 4 碼；暫時 id 總數；「兩筆都是正式 id、同作者同內容 90 秒內」的 id 形狀＝前 4 碼＋長度，用來核對暫時 id 格式，不合併）→ `{ dryRun: false }` 執行並重算筆數。
  - F-20：P1 `own`（`tempSeen`／`replaced`／`inPlace`／`late`／`pageRemoved`）；P7 `own-replace`（種類、新舊 id 的前 4 碼與長度、時間差、是否被移除／是否列表開頭／是否同一個節點、兩個元素的屬性名稱），不含內容與作者。
  - （v51，T6.2，審查十一 31.1、32.2）**修正**：
    - 暫時 id 的格式：v50 推測的 `LCC.` 是錯的（實機 `tempIds 0`）。依使用者 `fixOwnDuplicates` 預覽的線索（形狀不同的一對 `CM_E|28 + ChwK|40` 22 對、`CITy|27 + ChwK|40` 11 對），改為 **`C` 開頭、總長 ≤ 31、base64 字元、不是 `ChwK` 開頭**（正式 id 為 `ChwK…` 40 字）。
    - 頁面移除的規則收緊：新節點要在舊節點被移除後 **10 秒內**出現才算；舊節點又被插回頁面（YouTube 重新排版）→ 取消「被移除」。事後配對同樣只限暫時 id，或正式節點在移除前 10 秒內出現。同一人洗版的兩次「777」不配對。
    - **id 原地改變只在同作者同內容時合併**（v50 不比對，節點被重複利用顯示別則訊息時會誤合）；不同作者或內容 → 當成新的一則。舊節點擷取時還沒有 id（存成後備 id）→ 帶 `replacesFallback`，background 算出那筆的後備 id 再依同樣規則合併。
    - P1 `own` 改為 `{ tempSeen, merged: { temp, removed, swap, late, inPlace }, events: { idChanges, idFromEmpty, pageRemoved }, recent }`：**`merged` 是合併次數，`events` 是觀察到的事件次數**（v50 的 `inPlace`／`pageRemoved` 數千是事件次數，例如 YouTube 重新設定 id、重新排版，大多不會合併）；`recent` 是最近 5 次合併的 id 形狀（記錄開始前的也看得到）。
    - P7 `own-replace`：每次合併一定記一筆（每場上限 30），不受 `P7_MAX_PER_TAG` 限制；帶 `rule`（`temp`／`removed`／`swap`／`same-node`）。
    - `fixOwnDuplicates` 預覽的 `sameTextBothReal.idShapes` 加上來源類別（例如 `N-Lv|52 + N-Lv|52 @ legacy + legacy`）。
  - （v52，T6.3，審查十一 33.6、33.8.3）**再收緊**：v51 的預覽 `tempIds 803`、`pairs 155`，遠超使用者實際送出的約 33 則（重播來源等也有「`C` 開頭、≤ 31 字」的 id）。
    - **暫時節點的紀錄**（`db.js` `isTempRec`）＝id 形狀符合＋**只有直播來源**（`live`／`popout`；重播、遷移、匯入不會有「送出中」的節點）＋一般文字＋`tsSource: 'arrival'`。擷取端同一套規則（重播不配對；暫時節點要是文字、到達時間）。
    - 暫時 → 正式的時間差上限 **30 秒**（v51 為 90 秒），寫入時、`fixOwnDuplicates`、擷取端的「暫時 id」規則都一樣；頁面移除的 10 秒規則不變。
    - **id 先清空再設成新值**（實機 P1 `idFromEmpty` 與即時到達筆數相同：YouTube 幾乎每則都這樣）：v51 以空 id 找舊紀錄，暫時節點「暫時 id → 空 → 正式 id」時找不到 → 不合併、兩筆都存。v52 改以節點找最近一次的紀錄；清空後設回同一個 id → 同一則，不重送。
    - `fixOwnDuplicates` 預覽：`tempIds`＝暫時節點的紀錄數、`tempShapeMatches`＝只看形狀的筆數、`tempShapes`（形狀＋來源＋類型＋時間來源分組，符合規則的標 ✓）、`pairShapes`、`pairDt`（≤ 10 秒／≤ 30 秒）。
    - P1 `own` 加 `tempStored`（暫時節點已存、等正式節點合併）、`tempPending`（目前還在等）、`tempDropped`（90 秒內沒等到，兩筆都留著）。
    - （v59，審查十一 40.2 第 3 點）實機（降落那場）暫時節點 59 次都沒等到正式 id（`merged` 全 0、`whileDetached` 0），與 `Cbxi…`（全部原地合併）不同；可能 YouTube 有時保留本機回顯、不換 id。沒等到時記 P7 `own-temp-final`（每場上限 30）：存活毫秒、是否還在頁面／列表上、目前 id 的形狀（前 4 碼與長度）與是否仍是暫時 id、是否被移除／修剪／重新出現、同作者同內容的正式節點出現幾次、其中幾次已配對、第一次出現晚了多久、分頁是否在背景。只有布林、數字與 id 形狀，不含內容與名稱。判讀後再決定處理方式。
    - （v53，T6.3.1，審查十一 34.1）實機預覽 `pairs 65`、`tempIds 799`。預覽加上作者數（只有數字，不含 handle）：`tempAuthors`（符合條件的暫時節點紀錄的作者數）、`pairAuthors`（配對的作者數）；大於 1 時 `tempAuthorDist`／`pairAuthorDist`（各作者筆數，多到少，最多 20）。沒配對的原因 `tempUnpaired`：`noTwin`（同場次沒有同作者同內容的正式紀錄：正式節點只是原地改 id、沒有另存一筆，**不是重複**）、`twinFar`（有但時間差 > 30 秒）、`twinUsed`（30 秒內的正式紀錄已配給別筆或已合併過）、`noKey`。兩個作者數都是 1 → 可以執行；大於 1 → 先看分布。
  - （v54，T6.4，審查十一 35.3）
    - **列表被換掉（`swap`）只在舊的是暫時 id 時才合併**；新列表的直接子節點仍有舊 id → 兩則不同的訊息，絕不合併。實機（彈出視窗 F-12 從重點切到即時）7 次 `swap` 合併，兩筆都是正式 id（`ChwK|40`）＝洗版中同一人的兩則相同內容；同一則訊息在兩種模式的 id 相同（以同 id 重新出現＝`reborn`），所以 id 不同就是不同的訊息。
    - **離開頁面期間改 id**：YouTube 把暫時節點移出列表、在列表外改成正式 id 再插回時，MutationObserver 看不到屬性變化（實機：暫時 id 7～8 次全部「沒等到」、原地合併 0、頁面移除 0，紀錄停在暫時 id，之後重播會重複）。插回時 id 與擷取時不同 → 當成原地改 id：同作者同內容 → 合併成一筆，**正式 id 為主、暫時 id 記入 `aliasIds`**（F-14 別名），之後重播以 id 合併。P1 `own.tempAliased`（暫時 → 正式的原地合併次數）、`own.events.whileDetached`（插回時 id 已不同）。
    - （v56，T6.6，審查十一 38.5 第 2 點）P1 加 `pageLoadedAt`（分頁載入時間）、`rev`（擷取端程式修訂號 `C.CAPTURE_REV`，沒有＝v55 以前的程式）、`own.tempHidden`（暫時節點出現時分頁在背景的次數），判讀「沒等到」偏多是背景分頁、舊程式，還是另一種改 id 的方式。
    - `fixOwnDuplicates` 預覽（34.3）：`twinFar`＝`{ s30to60, s60to90, over90, otherTsSource, sameMinute }`（時間差分布、最近那筆正式紀錄的 `tsSource`；`sameMinute`＝另一筆是顯示時間 `clock`、暫時節點的到達時間落在該筆顯示的同一分鐘內）。`sameMinute` 的配對只在 `{ dryRun: false, sameMinute: true }` 時合併（`sameMinuteMerged`）：看過預覽、多數是這種情況時才用。
    - （v55，T6.5，審查十一 37.3）實機 `sameMinute 55`。改為**每分鐘一對一**：同場次、同內容、同一分鐘的「沒配對的暫時節點紀錄」與「顯示時間的正式紀錄」依時間順序一一配對，數量不等時多出來的保留（同一分鐘真的送了兩則相同內容）。預覽加 `multiMinutes`（一分鐘內有多筆的分鐘數）、`sameMinuteLeft`（這些分鐘裡保留的筆數）。P7 `own-replace` 的 `in-place` 舊 id 改在改寫前記錄（v54 記成新 id `ChwK|40`）。
    - （v55，審查十一 36 第 3 點）已經停在暫時 id 的紀錄：看完那些場的 VOD 後再跑一次 `fixOwnDuplicates()` 預覽，`live/replay` 的配對會被抓到。
    - （v63，T6-d，審查十一 42.4）**重播時自動合併停在暫時 id 的紀錄**（YouTube 保留本機回顯、沒換 id → 看 VOD 會重複）：寫入重播訊息（v1，非匯入）時，同場次有暫時節點的紀錄（`isTempRec`）、同作者同內容（`C.ownKey`），且直播的絕對時間與「開播時間（`C.effectiveStart`）＋重播影片時間」相差 **≤ 60 秒** → 合併。正式 id 為主、暫時 id 記入 `aliasIds`；絕對時間、`tsSource`、`phase` 用直播那筆（到達時間是實際時間；phase 依 v54 規則），影片時間（offset、`offsetSource: 'replay'`）用重播。正式那筆直播時就收過（來源含 `live`／`popout`）、兩筆都是正式 id、不同作者、超過 60 秒、剪輯版、開播時間未知 → 不合併。同內容多筆時**依時間順序一對一**：重播依顯示順序寫入，每則取時間窗內最早、還沒配過的暫時紀錄（開播時間有系統誤差時不會交叉配對）。依 fp 先找到暫時那筆時，合併後改以正式 id 為主。實作：`db.js` `findReplayTemp`／`foldReplay`；暫時紀錄以 `videoId_type` 索引的主鍵游標挑出（不載入訊息本體），每場快取 10 分鐘，直播寫入暫時紀錄、`fixOwnDuplicates` 合併時作廢；`saveMessages` 回傳 `replayTempMerged`。
  - （v55，T6.5，審查十一 37.4）`await YTCAS_BG.findStream('前綴')`：依 videoId 前綴找場次（大小寫相符優先，沒有才不分大小寫），回傳完整 videoId、後台網址（`backend.html?v=…`）、YouTube watch 網址、則數、開播日期、狀態；**不回傳標題與頻道**。`fixPhases`／`fixOwnDuplicates` 的預覽附上這個提示（videoId 仍只列前 4 碼）。
- （v52，T6.3，審查十一 33.1）**降落時的資料正確性**（實機：新場次 `mb9I…` 被存成原場次 `LjiG…` 的標題，新場次裡混有原直播的訊息與降落橫幅、全部標成直播中；dom-notes 2.10）：
  1. **證據**：`await YTCAS_BG.streamCompare('a', 'b')`（只有數字、代碼、4 碼 videoId）：兩場的筆數、phase／`tsSource`／類型分布、開播與結束時間及來源、各收錄紀錄（來源、時間、新增／合併）、收錄開始前就有的筆數、標題／頻道是否相同（布林）、作者數與共同作者數、b 中「同作者同內容也在 a」的筆數、`crossVideo`（id 已存在另一場而合併到那一筆的次數，寫入時記錄）、a 降落後 b 收到「作者只在 a 出現」的筆數。
     - 訊息 id 全域唯一：漏進新場次的訊息，之後原場次的彈出視窗再收到時會**合併到新場次那一筆**（場次不變）→ 原場次只拿到少數幾則。v52 起記下這種跨場次的次數（`streams.crossVideo`，只存次數）。
  2. **嵌入式聊天室的 videoId 綁定後不換場次**（`createEngine({ bindVideo: true })`）：同一個聊天室文件收到不同 videoId 的 `STREAM_INFO` → 送出剩下的、結束收錄紀錄、暫停（`video-mismatch`）；YouTube 把 `#items` 換成**沒有本頁看過 id 的新列表**才重新綁定；top 導航回原影片 → 恢復。P7 `video-switch`、P1 `videoMismatch`。彈出視窗的 videoId 來自網址，本來就固定。
     - （v53，T6.3.1，審查十一 34 第 1 點）**不一致期間每次定時檢查（`tick`）都看目前的列表**（v52 只在 `#items` 被換掉的那一次檢查：YouTube 先放空列表再填入、或沿用同一個 `#items` 只換子節點時，永遠不會重新綁定，主分頁不收錄降落後的新直播）。
       - 新聊天室＝列表有帶 id 的節點，而且**全部**不是本頁收錄過的 id、也不是「舊聊天室延續」。
       - 舊聊天室延續：不一致開始時列表上的節點，以及之後加入時列表上還有延續節點的新節點（原直播的聊天室繼續送訊息；本套件修剪後仍留最新 45 則，延續不中斷）。清空再填入、一次換掉全部子節點、換成新的 `#items` → 新節點加入時沒有延續的鄰居 → 是新聊天室。只用 `WeakSet`，不改 YouTube 的 DOM。
       - 新列表混有一則看過的 id → 不重新綁定。
       - **看門狗**：不一致超過 30 秒還沒重新綁定 → P1 `mismatchStuck`、P7 `video-switch`（`stuck`）；收錄狀態帶 `switching`，面板顯示「聊天室切換中…（等待新影片的聊天室，暫不收錄）」（30 秒內不顯示，也不顯示成「已暫停收錄」）。top frame 收到後：聊天室 iframe 的網址已是目前影片 → 重新載入 iframe 一次（每個影片最多一次，6.4 的重新初始化流程照常）；網址仍是原影片 → 不重新載入（那是原直播的聊天室，降落後由自動彈出視窗收錄）。P4 `chat-stuck`（`srcMatches`、`reloaded`）。
  3. **導航後的場次資訊**（top frame）：microdata 自己的 videoId（`meta[itemprop="identifier"]` 或 `link[rel="canonical"]`）與網址不一致 → 只送 videoId 與播放器長度，標題、頻道、時間一律不送，每秒重試最多 10 秒（P4 `meta-stale`／`meta-fresh`）。嵌入式聊天室沒有標題時，background 在 `CAPTURE_START` 後抓 watch 頁補上（不阻擋收錄）。既有的錯誤標題：`YTCAS_BG.fixStreamMeta()`（列出同標題的場次組）→ `fixStreamMeta('videoId')`（預覽：標題／頻道是否會改變）→ `{ dryRun: false }`（重新抓 watch 頁覆蓋）。
     - （v58，T7-a.1，審查十一 39.1.1、39.2）實機：`M3na`（RuRu 生日直播）存了拉麵那場的標題、頻道與開播時間（11/15，v52 以前），被後台分成「斷線重接」。
       - microdata 已確認是這一場（videoId 與網址一致）時，top frame 送 `metaVerified: true`。background 以頁面的標題、頻道**覆蓋**已存的（沒有確認時仍只補空欄位），P4 `meta-overwrite`（只有布林），並推播 `STREAMS_CHANGED`，後台分組重算。使用者打開那場的 watch 頁就會自動修正。
       - `fixStreamMeta` 比照 F-19 第 3 點：`omit` 取不到標題時以 `include` 重試一次（會員限定）。
       - `fixStreamMeta({ all: true })`：同標題組的每一場都重抓（每秒最多 1 場），預覽列出 `titleChanges`／`channelChanges` 為 true 的場次（4 碼＋`findStream` 提示）；`{ all: true, dryRun: false }` 只更新有變化的場次。
       - （v59，審查十一 40 第 1 點）**副作用**：頁面覆蓋標題會**跟著主播改標題更新**（直播中或事後改標題，下次打開 watch 頁時已存的標題就變成最新的）。多數情況這是想要的；但後台的「斷線重接」分組依「同頻道＋同標題＋間隔 ≤ 6 小時」判斷，同一場前後兩段若在改標題前後收錄、只有其中一段被覆蓋，可能分不到同一組。影響只在分組顯示，不影響資料；不改程式。
     - （v59，審查十一 40.2 第 2 點）實機：降落後的新場次 `I0m6…` 在 `meta-stale` 之後 2 分鐘都沒有開播時間、也沒有 `meta-refetch`（`metaPollDue` 只在等待開播、直播中、待機室時才抓，「什麼都不知道」的場次不屬於任何一種）。改為：場次**完全不知道開播時間**（沒有開播、預定時間，也不在等待開播）→ 每 60 秒抓一次，最多 3 次；**只缺標題** → 多抓 1 次。標題、頻道只補空欄位。P4 `meta-refetch` 的 `kind: 'missing'` 另帶 `tries`、`hadTitle`、`gotTitle`。
  4. **降落橫幅＝原直播結束**：收錄中的直播出現 `yt-live-chat-banner-redirect-renderer` → 以降落時間暫定 `endedAt`（`endedAtSource: 'raid'`，與 `signal` 同級），之後的訊息標 `post`；background 照常重新抓取（每 60 秒，`metaPollDue` 的 `raid-end`），meta 的 `endDate` 覆蓋。彈出視窗收錄時同樣適用。P1 `raidEnd`。
     - （v53，T6.3.1，審查十一 34.2.1）**降落橫幅與「剛剛加入」（被降落方的進場卡）是同一個元件**（實機證據，dom-notes 2.10）。v52 對任何 `banner-redirect` 都設結束、送 `RAID_SEEN` → 有人降落到使用者正在看的直播時，那場被提前判為結束、之後全部標 `post`，3 分鐘內切到別的影片還會誤開彈出視窗。v53：
       - **方向** `raidDir`（存在訊息上）：結構確認前，只有橫幅內**連到其他 videoId** 的連結（`/watch?v=`、`/live/`、`youtu.be`，含 `/redirect?q=`）才是 `out`（降落出去＝結束訊號、`RAID_SEEN`）；其他一律 `in`（進場卡：照常收錄為 `raid`、不結束、不開彈出視窗，P1 `raidIn`）。只連到頻道的不算（進場卡可能連到降落方的頻道）。P7 `raid-dir`（方向與各類連結數）。
       - 面板文字：`in`「✨ 降落進場」、`out`「✨ 降落到 @…」（取卡片文字的第一個 @…；取不到「✨ 降落到其他直播」）；沒有方向的舊資料維持「✨ 降落」。膠囊照樣計數。
       - **保底**：`raid-end` 的重新抓取確認 `isLiveNow: true` 且沒有 `endDate` → 撤銷暫定結束（`DB.revokeRaidEnd`：只動來源是 `raid` 的結束時間，記 `raidEndRevokedAt`）並重算 phase（`post → live`）；P4 `raid-end-revoked`。`SAVE_MESSAGES` 的回應帶 `raidEndRevokedAt`，擷取端撤銷本分頁的暫定結束；擷取端再送同一個或更早的 `raid` 結束時間不採用，之後新的降落出去照常採用。
       - **既有資料**：meta 的 `endDate` 之後有到的場次已被覆蓋（`meta-actual` 等級較高），phase 也已重算，`fixPhases` 照新的結束時間處理。重新抓取期間（3 小時）沒拿到 `endDate`、仍停在 `raid` 的場次，`fixPhases` 改不了 → `YTCAS_BG.fixRaidEnds()`（預覽：場次數、4 碼 videoId）→ `{ dryRun: false }`（逐場重新抓 watch 頁：有 `endDate` → 覆蓋；仍在直播 → 撤銷；其他不動）。
  5. **既有資料**：`YTCAS_BG.fixRaidLeak('新', '原')`：新場次中「時間在原場次第一個降落橫幅前 1 分鐘之後、作者在原場次出現過、而且作者在新場次的其他時段（降落前、降落 10 分鐘後）都沒有出現」的訊息，加上與原場次降落橫幅同內容的那則 → 搬回原場次（phase 依原場次重算，結束後為 `post`；原場次沒有結束時間時以降落時間暫定）。預覽只列筆數、phase 分布、時間跨度。**規則依使用者 `streamCompare` 的結果確認後才執行**。
     - （v53，T6.3.1，審查十一 34.2.2，**取代上面的 v52 規則**）實機證據（`LjiG`→`mb9I`）：v52 以原場次**第一則** raid（18:49，別人降落進來的進場卡）為基準，只找到 1 則；「作者只在原場次出現」也會誤抓跟著降落過來的觀眾在新直播的發言。漏進來的訊息是舊聊天室的回溯擷取，與原場次那則同作者、同內容、幾乎同時（`bSameAuthorTextInA 15`）。
       - 原場次降落出去的那則：`raidDir: 'out'` 的最後一則；沒有方向的舊資料取**最後一則** raid。`streamCompare` 的 `aRaidPick`（`dir`／`last`）、`aRaidDirs`。
       - 規則：(1) 新場次中與原場次**同作者、同內容、絕對時間相差 ≤ 120 秒** → 原場次已經有了，從新場次**刪除**；(2) 新場次中與原場次降落橫幅同內容的 raid → 刪除；(3) 其他一律保留（無法區分）。不搬移。
       - 預覽（`fixRaidLeak('新', '原')`）：(1)(2) 各幾筆、刪除前後新場次的筆數、phase 分布；原場次是空的（videoId 打錯）→ `orig-empty`。`streamCompare` 的 `leak` 列出同樣的數字與 (1) 的 `tsSource` 分布。使用者看過預覽後才 `{ dryRun: false }`。
- （v51，T6.2，審查十一 32.9）**等待開播期間一律暫定 `pre`**：有預定時間、還沒有開播時間（`startedAt`）→ 新訊息一律 `pre`，不以預定時間推算 `live`（`capture.js` `livePhase`）。實機：預定時間剛過、頁面 meta 下一次重讀（`startPending`）之前到的一則被判成 `live`，之後的又是 `pre`，面板分段標題來回出現。確認開播後由 background 依實際時間重算 `pre → live`（v48 起的機制）。面板與後台的直播／待機室清單也依 phase 分段（頁面狀態提示 → `pre` → `live` → `post`，`CORE.sortByPhase`），段內維持時間順序，每段標題只出現一次（與 VOD 的 v45 規則一致）。
- **收錄紀錄 `capture_sessions`**（4.1）：每次開始收錄（chat frame 開始擷取）記一筆，結束時補 `endedAt`、`lastOffset`、`added`、`merged`、`phases`。
  - 後台場次清單顯示「直播收錄 2 次・重播 1 次」，以及**時間軸覆蓋範圍**（只會收錄實際有開著的時段，中途離開的空檔一目了然；含 `pre`／`post`）。
  - 不提供「另存新檔」；提供「清空此場次後重新收錄」（`RESET_STREAM`，需二次確認：刪除該 `videoId` 的 messages、pinned_messages、capture_sessions，保留 streams 基本資料）。（v28：`versions` 隨之清空（由收錄產生），`linkedVideos` 為使用者輸入，保留；收錄次數、訊息數、估計大小歸零。）
- **待機室與直播結束後的聊天（`phase`）**：直播開始前的待機室、直播結束後聊天室仍開放的幾分鐘，聊天室都在運作，但這兩段**不會出現在 VOD 重播裡**，是套件存檔的獨有價值，必須保留。
  1. **照常收錄**：只要 `live_chat` 聊天室 iframe 存在、分頁開著，就擷取與修剪，不論直播是否已開始或已結束。
  2. **`phase`**：`pre`（開播前）／`live`（直播中）／`post`（結束後）。`pre` 的 `videoOffsetSec` 存**負值**（距開播的秒數），開播時間未確定時先存 `null`，開播後回填；`post` 依開播時間照算（會超過 VOD 長度）。
  3. **判斷方式（待 T3 實機確認）**：開播時間來源 `meta[itemprop="startDate"]` 在待機室是「預定時間」還是不存在、開播後如何變化；結束訊號（頁面是否出現「直播已結束」、`isLiveBroadcast`／`endDate` meta、聊天室系統訊息等）。只記錄標籤與屬性，寫入 `docs/youtube-dom-notes.md`。判斷不確定時依 `timestampAbs` 與已知開播／結束時間推算，並允許事後修正（開播或結束時間確定後，由 bg 重算該場次的 `phase` 與 `pre` 的 offset）。
  - （v34，`docs/review-2026-11-16.md` 追加五 E、E-2、E-3，**取代 v33 以前「`startDate` 已過即視為已開播」**）**開播判斷**：
    - 實機（2026-11-16）：`meta[itemprop="startDate"]` 在待機室是**預定時間**（整分），開播後**不重新整理不會更新**；重新取得頁面後為**實際開播時間**（有秒數）。`isLiveBroadcast` 在待機室也是 `true`，`ytd-watch-flexy` 屬性在開播前後沒有變化，兩者都不能當作開播訊號。
    - 判斷（`constants.js` 的 `deriveStartTimes`，擷取端與 background 共用）：有 `endDate` → 已結束（`startDate` 為實際）；`startDate` 未到 → 預定（`scheduledStartAt`）；已過且秒數不為 0、或與已知預定時間不同 → 實際開播（`meta-actual`）；否則 **`startPending`**：不寫入 `startedAt`，訊息標 `pre`、offset 留空。
    - **來源等級**（`START_SOURCE_RANK`）：`scheduled`（不得寫入 `startedAt`）< `signal` < `meta-actual` < `replay`；來源不明的既有值視同 `signal`。等級高者覆蓋低者（`streams.startedAtSource`），並觸發本節的事後重算：本套件直播收錄的推算 offset（`estimated`）**一併以新的零點重算**（v34 修正 T2 補充設計 #8「不改既有 offset」：startedAt 錯誤時推算值本身就是錯的）；遷移／匯入的 offset 只在為空時補上；重播精確值永不改寫。
    - （v56，T6.6，審查十一 38.5 第 1 點）實機直播中約每 1 分鐘重抓（3 小時約 70 次）。原因是重抓時間只在 SW 記憶體：聊天不密集時 SW 休眠，`chrome.alarms` 每分鐘喚醒新的 SW、上次時間歸零。間隔（直播中 5 分鐘）不變，**重抓時間改存 `storage.session`**（6 小時沒動的不留），SW 重新啟動沿用；P4 `meta-refetch` 帶 `restored`。
    - **主要方式：background 重新抓取 watch 頁 meta**（沿用 `FETCH_STREAM_META`，`credentials: 'omit'`）：`startPending` 期間每 60 秒一次（上限 3 小時，超過則停止並維持 `startPending`）；直播中每 5 分鐘一次，等 `endDate`。不用計時器，搭在收錄中持續送來的 `SAVE_MESSAGES` 上檢查是否到期（SW 休眠不影響）。（v35，`docs/review-2026-11-16.md` 追加六 A-1）另以 **`chrome.alarms` 每 1 分鐘**檢查一次，只檢查目前有分頁開著的 `videoId`（watch 頁或彈出式聊天室），待機室與冷清時段沒有新訊息也能確認；3 小時上限改以預定開播時間起算（SW 重新啟動不會重新計算）。`SAVE_MESSAGES` 的回應帶回目前的開播／結束時間與來源，擷取端依等級採用。
    - **輔助方式：播放器狀態**：top frame 每 30 秒讀 `video.html5-main-video` 的長度，由無變有且頁面已載入 60 秒以上 → `liveSignalAt`（`signal`，誤差 ≤ 30 秒），只在 `startPending` 時採用，之後由 `meta-actual` 覆蓋。開播後不重新整理時長度是否會變為數值：待實機確認（「播放器長度出現（診斷）」）。
    - 既有錯誤資料以 `YTCAS_BG.recomputeStream(videoId, { startedAt })` 修正（預覽／執行兩段式）。
    - （v45，T5.4，審查十一 21.2）`endedAt` 確定或更新時（`SAVE_MESSAGES`／`CAPTURE_START` 帶來的場次資訊、background 重新抓取 meta 都經過 `mergeStreamMeta`）自動重算該場 phase。既有資料（重算以前就存著的）：`YTCAS_BG.fixPhases()`（預覽：各場會改變的筆數與 `live→post` 等移動，`videoId` 只留 4 碼）／`{ dryRun: false }`（執行）。
    - （v45，審查十一 21.3）**頁面狀態提示**（歡迎／守則、聊天室模式、重播已啟用等每次載入聊天室都會出現的提示）：擷取時依元件標籤（`viewerEngagement`）標 `notice: true`，既有紀錄以內容 id（`ytcas-ve-…`，T3.5）判斷；**不比對任何文字**。同一場同內容只存一筆（內容 id），不參與 phase 重算、跟隨與跳轉，檢視器放在清單最上方「聊天室提示」一段。重播已啟用與訂閱者專屬模式的提示是否為同一元件待實機確認（dom-notes 5.3）。
    - AC（追加五 E 第 4 點）：預定 19:15、實際 19:25 開播 → 19:15～19:25 的訊息為 `pre`；`startedAt` 為 19:25；開播後 offset 以 19:25 為零點。
    - （v47，T5.6，審查十一 26.1）**開播訊號來源（完整清單；不在清單上的一律不是開播訊號）**：

      | 來源 | 等級 | 條件 |
      |---|---|---|
      | top frame 的 `meta[itemprop="startDate"]`（`STREAM_INFO`） | `meta-actual` | 有 `endDate`；或 `startDate` 已過且秒數不為 0、或與已知預定時間不同（`deriveStartTimes`） |
      | background 重新抓取 watch 頁 meta | `meta-actual` | 同上（`startPending` 每 60 秒、直播中每 5 分鐘） |
      | 播放器長度由無變有（`liveSignalAt`） | `signal` | 頁面載入 60 秒以上、`startPending` 或預定時間已過，**且不是待機室**（下一條） |
      | 重播聊天室的影片時間 | `replay` | 只來自重播收錄 |

      **不是開播訊號**：降落、會員、里程碑、禮物、SC 等任何聊天事件；`isLiveBroadcast`；`ytd-watch-flexy` 屬性；聊天室訊息數；播放器回報 `live` 或徽章狀態；預定時間（`scheduled`，不得寫入 `startedAt`）。降落橫幅的 `phase` 與其他訊息同一規則（v46 以前一律 `live`，會把待機室的降落放進「直播中」段）。
    - （v47，審查十一 26.1 第 2 點）**硬性規則：預定開播時間在未來＝待機室**。最近一次看到的 meta（擷取端的 `STREAM_INFO` 或 background 重新抓取）`startDate > now` 且沒有 `endDate` → `scheduledFuture: true`、`scheduledStartAt` 改為這個時間（延期時以最新的為準）；此時**不論 `startedAt` 是否已有值都是待機室**（重播來源 `replay` 例外）：擷取端清除已採用的開播時間、不採用 background 回傳的值與播放器訊號，訊息一律 `pre`；background 不接受重播以外的 `startedAt`，已存的 `startedAt` **降級**為 `startedAtSuspect: true`（保留原值供預覽，`C.effectiveStart` 視同沒有；之後的實際開播時間可直接覆蓋）。meta 說已開播或已結束 → `scheduledFuture: false`（提早開播依 `meta-actual` 照常採用）。
    - 既有的錯誤資料：先重新整理該待機室（讓 v47 降級），再 `YTCAS_BG.fixPhases()` 預覽 `waiting` 清單（`videoId` 4 碼、`startedAtSource`、距預定時間幾小時、`live→pre` 筆數）→ `{ dryRun: false }` 執行：清除 `startedAt`、本套件直播收錄的訊息改回 `pre`、推算的 offset 清空。`meta-actual` 且 meta 沒說在未來的（提早開播）不列入。單一場次的時間與來源：`await YTCAS_BG.streamTimes('videoId')`（只有時間與來源代碼）。
    - AC（26.1 第 4 點）：預定時間在未來的待機室收到降落事件 → 仍是待機室、`phase: 'pre'`、不同步；background 先前記下的 `signal` 開播時間不被採用。
    - （v54，T6.4，審查十一 35.4 第 1 點）**待機室寫入保底**（實機：Lozeson 待機室中自己的留言被放進「直播中」段）：擷取端的 `livePhase` 在不知道預定時間（頁面 meta 沒有 `startDate`，預定時間由 background 重新抓取才得知）時預設 `live`。background 寫入時（`saveMessages` 的 `fix`，自己送出、暫時節點、合併都經過）：場次還沒有採用的開播時間，而且預定時間在未來、等待開播確認、或訊息早於預定時間（`C.isWaitingAt`）→ 直播來源（`live`／`popout`）的 `live` 改 `pre`（P1 回應 `waitingFixed`）。沒有任何預定時間的場次不動（不能判斷）。既有資料：`fixPhases` 的 `waitingLive`（還在待機室、被存成 `live` 的直播訊息；已開播的場次照開播時間重算）。
    - （v55，T6.5，審查十一 37.2、37.6，使用者決定）**「確認中」**：「等待開播」期間（還沒有採用的開播時間、沒有結束、不是待機室、預定時間已過或 `startPending`），**預定時間之後**的 `pre` 訊息，時間碼旁加淡色「確認中」（`--ytcas-text-3`，title 說明）。確認開播後依實際時間重算、檢視器整頁重新載入 → 拿掉。面板與後台一致（`CORE.confirmingStart`）。測試：保底暫為 `pre` → 得知開播時間 → `live`（審查十一 36 第 1 點，`test-db.html`）。（v57，審查十一 38 第 1 點）預定時間過了 `META_POLL_PENDING_MAX_MS`（3 小時，與等待開播確認的重抓上限相同）仍未開播（取消或延期很久）→ 不再顯示「確認中」，改回一般的開播前顯示。
    - （v54，T6.4，審查十一 35.6）**重播來源的 phase**：YouTube 重播聊天室以**負的影片時間**列出開播前的聊天（例「-56:00」）→ `pre`（`C.replayPhase`：影片時間 < 0 → `pre`，其餘 `live`；重播不會有結束後的聊天）。v53 以前重播一律 `live`，`fixPhases` 也跳過重播 → VOD 的「直播中」段開頭出現一串「影片開頭之前」。
      - live／replay 合併（重播把 offset 升級為 `replay`）：本套件直播收錄過的那筆，phase 以 **live 的絕對時間與開播時間**判斷（寫入時已依此計算，不再改成 `live`）；只來自重播的看影片時間正負。
      - `fixPhases`：只來自重播 → 依影片時間正負；合併（`offsetSource: 'replay'`、含 `live`）→ 依 live 絕對時間（offset 不動）。預覽每場多 `replay`（只來自重播）／`merged`（合併）的改動筆數。
      - 顯示：`pre` 且影片時間 < 0 →「開播前 55:00」（不可點）；重播 0:13 → 可點；`live` 但 VOD 校正後 < 0 →「影片開頭之前」（v51 規則不變）。
    - （v48，T5.7，審查十一 27.1）**`meta-actual` 的判定必須同時確認 `scheduledFuture` 為 false**（實機：待機室的 `startDate` 可能是過去、帶秒數的時間，dom-notes 5.1）。background 重新抓取時另讀播放器資料的 `isLiveNow`：`false` 且沒有 `endDate` → 不採用 `startDate`（改為等待開播確認）；讀不到時維持原判斷。
    - （v48，審查十一 27 第 1 點）**待機室 → 開播，分頁不重新整理**：
      1. **準時或延後開播**：預定時間一到變成 `startPending`，background 每 60 秒重新抓取（`chrome.alarms` 每 1 分鐘檢查有分頁開著的場次）；開播後下一次抓取取得實際開播時間（`meta-actual`）。**延遲：開播後約 1～2 分鐘**轉為「直播中」。
         - （v51，T6.2，審查十一 32.8）**實測：準時開播約 10 秒內**轉為「直播中」（2026-11-22 20:30，海克莉獅的待機室，不重新整理）。比上面的估計快，推測是較快的另一條路徑：**播放器訊號**（top frame 每 30 秒重讀場次資訊，播放器長度由無變有且頁面已開超過 60 秒 → `liveSignalAt`；擷取端在 `startPending` 期間採用為 `signal`，隨下一批訊息送給 background）。延遲 0～30 秒。之後 background 重新抓取的 `meta-actual` 以實際時間覆蓋、`pre→live` 重算。
         - （v52，T6.3，審查十一 33.8.2）**實測改為「10～20 秒，看哪條路徑先到」**：`--LZ…` 的 `firstStartSource` 是 `meta-actual`、比實際開播晚 19 秒（頁面 meta 或重新抓取先到），32.8 那場推測是播放器訊號。兩條都可能先到。
         - **`liveConfirmed` 可能晚很多**（`--LZ…` 晚 26 分鐘），不影響 phase 與 offset（開播時間 19 秒就有了）：
           - 原因一：得知開播時間後，重新抓取改為直播中的間隔 `META_POLL_LIVE_MS` = **5 分鐘**一次（為了偵測結束時間）。
           - 原因二：`liveConfirmedAt` 要重新抓到的 watch 頁（`credentials: 'omit'`，未登入）同時是 `isLiveNow: true` 且開播時間與已採用的相同；未登入的頁面可能有快取，開播後一段時間仍是 `false`。26 分鐘約等於 5 次重新抓取都還沒拿到 `true`。
           - **重新抓取沒有停止**：直播中每 5 分鐘一次照常，直到 meta 出現 `endDate`（降落暫定的結束也照常抓，`raid-end` 每 60 秒）。
           - v52 起每次重新抓取記 F-20 P4 `meta-refetch`（種類、`isLiveNow`、有無開播／結束時間、來源、是否確認、credentials；只有代碼與布林），可以看出是哪個原因。
         - 判讀方式：`await YTCAS_BG.streamTimes('videoId')` 的 `firstStartSource`（v51 起記錄**第一次**得知開播的來源與時間 `firstStartKnown`；之後被覆蓋也保留）。`signal` → 播放器訊號；`meta-actual` → 重新抓取或頁面 meta。v50 以前的場次沒有這兩個欄位，`startedAtSource` 已被 `meta-actual` 覆蓋，無法事後分辨。
      2. **提早開播**（頁面上的 meta 仍說預定時間在未來）：v47 在預定時間到之前完全不重新抓取，最多延遲到預定時間。v48 起**待機室也重新抓取**：預定時間前 `META_POLL_SOON_WINDOW_MS` = 30 分鐘內每 `META_POLL_SOON_MS` = 2 分鐘、更早每 `META_POLL_FUTURE_MS` = 15 分鐘（只限有分頁開著的場次，`credentials: 'omit'`）。**延遲：預定前 30 分鐘內提早開播約 2～3 分鐘；更早開播最多約 15～16 分鐘**。重新抓到 `isLiveNow: true` 且有實際開播時間 → 採用並記 `liveConfirmedAt`；之後分頁上沒重新整理的舊 meta 仍說「在未來」時，擷取端與 background 都**不再**當成待機室（`C.isFutureScheduled` 在有 `liveConfirmedAt` 時為 false）。
      3. **期間收到的訊息**：擷取端在得知開播時間前存成 `pre`、offset 空。`startedAt` 確定時依時間重算（`pre→live`，本套件直播收錄的推算 offset 一併算出）；之後擷取端還不知道、但 background 已知開播時間時送來的 `pre`／offset 空的訊息，寫入時直接依已知的開播時間重算（`SAVE_MESSAGES` 回應的 `phaseFixed`）。
      4. 擷取端從 `SAVE_MESSAGES`／`CAPTURE_START` 的回應得知（`liveConfirmedAt`、`startedAt`）。待機室裡沒有人留言時，第一則訊息送出後才會得知；在那之前不影響資料（沒有訊息要算）。
      5. AC（測試）：提早開播 → 待機室重新抓取 → 採用、`pre→live`；之後分頁的舊 meta 不降級；之後送來的 `pre` 改為 `live`。
  - （v33，`docs/review-2026-11-16.md` 追加三 F-2）**直播結束偵測**：頁面沒有重新整理時，`endDate` meta 不一定會出現。目前做法：top frame 每 30 秒重讀場次資訊並送 `STREAM_INFO`；`endDate` 出現時 chat frame 之後的訊息標 `post`，並在送出時帶 `endedAt`，background 依本節重算（結束時間取 meta 的值）。其他候選訊號只記屬性名稱作為診斷（`ytd-watch-flexy`、`yt-live-chat-renderer` 屬性變化，各頁最多 30 筆；結束提示若是新的訊息元件，以「未知訊息元件」記錄標籤）。**尚無實機確認的結束訊號**：取得結構前，沒有重新整理就結束的直播，結束後的訊息可能仍標 `live`，之後看重播或重新整理取得 `endDate` 時由 background 重算更正。
  4. **檢視器**：訊息清單以分隔線區隔「直播開始前（待機室）」「直播中」「直播結束後」；VOD 時間軸同步（F-08）只作用於 `live` 段，`pre`／`post` 不參與跟隨與跳轉，時間碼顯示為「開播前 12:34」「結束後 3:05」，不可點擊。
  5. **合併**：重播不會帶入 `pre`／`post` 訊息，這兩段只來自直播收錄，合併與去重規則不變。
- AC：
  1. 同一場直播重新整理 3 次，訊息總數等於不重複 id 數；場次清單只有一筆。
  2. 直播收錄後看 VOD 重播，同一份存檔；重播補到的訊息 `sources` 含 `replay`，`offsetSource` 更新為 `replay`。
  3. 兩個分頁同時開同一場，無重複。
  4. 被刪除的訊息保留並顯示「已刪除」，可篩選隱藏。
  5. 同一 JSON 匯入兩次、遷移重跑，均無重複。
  6. 場次清單正確顯示收錄次數與覆蓋範圍；「清空此場次後重新收錄」需二次確認。
  7. 在待機室開著聊天室 → 有存檔且標 `pre`；開播後同一份存檔繼續累加；結束後幾分鐘的訊息標 `post`；觀看 VOD 時 `pre`／`post` 訊息完整保留且不干擾時間軸同步。
  8. （v28）同一位觀眾短時間內連發相同內容的兩則訊息（不同 id），兩則都保留。

**F-15 收錄範圍與暫停**（v28 新增，使用者 2026-11-15 決定 (a)）
- **預設全部自動收錄**：所有有聊天室的直播、待機室與有聊天重播的 VOD 都自動收錄。
- popup 提供「暫停收錄此頻道」與「全域暫停」開關；後台設定區可檢視與移除已暫停的頻道。
- 設定存放（3.8b：`chrome.storage.sync` 每項約 8 KB、總共約 100 KB 上限）：
  | 鍵 | 位置 | 預設 |
  |---|---|---|
  | `captureEnabled`（全域） | `chrome.storage.sync` | `true` |
  | `captureExcludedChannels`（`@handle` 陣列，比對不分大小寫） | `chrome.storage.local`（清單可能很長） | `[]` |
- 判斷時機：`CAPTURE_START` 時判斷一次；暫停設定變更時 background 以 `storage.onChanged` 更新快取，之後的 `SAVE_MESSAGES` 回 `paused`，content script 停止擷取（**DOM 修剪照常**，F-01 不受暫停影響）。
- 暫停期間不建立 `capture_sessions`，覆蓋範圍條顯示為空檔。
- AC：全域暫停後新訊息不再寫入、DOM 節點仍 ≤ 50；暫停某頻道只影響該頻道；恢復後同一場繼續累加到同一份存檔。

**F-16 儲存空間管理**（v28 新增，使用者 2026-11-15 決定）
- 後台顯示**總用量**（`navigator.storage.estimate()` 的 `usage`）與**各場次的訊息數、估計大小**（`streams.approxBytes`：寫入時以序列化長度累加，「重新計算」時重算）；場次清單可依大小排序。
- **批次刪除**：勾選多個場次 → `DELETE_STREAMS`，需二次確認（列出場次數與訊息總數）。
- **不自動刪除**任何聊天資料。用量超過門檻（預設 **2 GB**，`storageWarnBytes` 存 `chrome.storage.sync`，可在設定調整）時，後台頂部顯示提醒。
- AC：用量數字與 `navigator.storage.estimate()` 一致；批次刪除 3 個場次後，三者的訊息、置頂、收錄紀錄全部消失，其他場次不受影響；門檻調低後立即出現提醒。

**F-17 每週自動備份**（v28 新增，使用者 2026-11-15 決定；取代「備份提醒」方案）
- 背景：本套件以未封裝方式載入，**在 `chrome://extensions` 按「移除」會連同所有存檔一起刪除**；Chrome 設定檔損毀、重灌也會失去資料。
- 行為：

| 項目 | 規格 |
|---|---|
| 頻率 | **每週一次**（`chrome.alarms`，週期 7 天；首次於安裝或啟用後 7 天）。Chrome 沒開著時錯過的排程，下次開啟 Chrome 後補做一次 |
| 內容 | 全部場次的完整備份（F-11 的 v3 匯出格式，`formatVersion` 2），以 `CompressionStream('gzip')` 壓縮為 `.json.gz`；F-11 匯入支援 `.json.gz` |
| 檔名 | `yt-chat-archive-backup-YYYYMMDD-HHmm.json.gz` |
| 失敗重試 | 自動重試**最多 3 次**，間隔 10 分鐘 → 1 小時 → 6 小時（`chrome.alarms` 排程，SW 休眠不影響） |
| 失敗通知 | 3 次都失敗才通知「本次自動備份失敗」：系統通知（`chrome.notifications`，可在設定關閉）＋套件圖示紅色「!」標記＋後台頂部橫幅（失敗原因與「立即重試」按鈕）；期間不重複通知 |
| 成功 | 不通知；後台顯示「上次自動備份：日期、大小、位置」 |
| 手動 | 後台「立即備份」按鈕，行為同自動備份 |
| 舊備份保留 | 預設保留**最近 4 份**（可設 1～52 或「全部保留」）；只刪除本套件自己產生、且確認存在於備份位置的備份檔。**聊天資料本身永不自動刪除** |
| 紀錄 | 每次備份（含重試）寫入 `chrome.storage.local` 的 `backupLog`（最近 20 筆：時間、結果、大小、位置、錯誤訊息） |

- **備份位置**（擴充功能在背景不能任意寫入硬碟路徑）：
  - **A. 下載資料夾內的子資料夾**（預設，例如 `下載\YT聊天室備份\`，名稱可設定）：`chrome.downloads`（`saveAs: false`、`conflictAction: 'uniquify'`）。
  - **B. 自選資料夾**：後台「選擇資料夾」（`showDirectoryPicker()`），授權存於 IndexedDB，排程時由 offscreen document 寫入。**需先 PoC（T7-b）**：已授權資料夾的權限能否在背景持續有效、offscreen document 能否寫入。授權失效時該次視為失敗並依重試規則處理；3 次都失敗時通知需說明「需要重新授權資料夾」並提供一鍵重新授權。**不會自動改存到模式 A**。
- 新增權限 `alarms`、`downloads`、`notifications`、`offscreen`（使用者 2026-11-15 要求此功能，視為同意；T7 加入 manifest，見第 7 節）。
- `docs/HANDOFF.md`、README、USER-GUIDE 註明：**不要在 `chrome://extensions` 按「移除」**，更新程式碼用 `git pull` 後按 🔄。
- AC：
  1. 週期暫改 1 分鐘（開發用設定），連續 3 次成功產生備份檔，大小與「立即備份」一致，可用匯入還原且筆數一致。
  2. 模擬寫入失敗（例如位置不存在）：依 10 分鐘／1 小時／6 小時重試（開發用設定可縮短），第 3 次失敗後才出現系統通知、圖示「!」、後台橫幅；期間不重複通知。
  3. 保留份數設為 2：第 3 份產生後最舊一份被刪除；非本套件產生的檔案不受影響。
  4. 關閉 Chrome 跨過排程時間，重新開啟後補做一次。

**F-18 VOD 版本：原始收錄與重新剪輯分開**（v28 新增，使用者 2026-11-15 提出）
- **情境**：(1) 主播刪除或隱藏原 VOD、另外上傳剪輯版 → 新影片是不同 `videoId`，原始存檔本來就分開，但無法搭配剪輯版回看；(2) 主播在 YouTube 工作室直接剪輯原 VOD（同一 `videoId`）→ 若剪輯後仍有聊天重播，F-14 舊規則「重播 offset 優先」會改寫原始時間碼。剪輯後 YouTube 是否保留聊天重播、時間碼如何對應**尚未實機確認**，本規格以「可能保留且時間碼會位移」為前提設計；T3 遇到時記錄於 `docs/youtube-dom-notes.md`。
- **規則**：
  1. **原始收錄永不改寫**：直播中收錄的 offset（`offsetSource: 'estimated'`）或首次重播取得的值視為原始版本 **v1**；之後任何重播都不得覆蓋（F-14 欄位合併例外已修正）。
  2. **版本偵測**：重播收錄開始時讀取影片長度（`video.duration`，四捨五入到秒，由 `CAPTURE_START.duration` 傳入）。與該場次已知版本長度差 ≤ 2 秒 → 該版本；都不符 → 建立 `v2`、`v3`…。`streams.versions[] = { id, duration, firstSeenAt, label }`，`label` 預設「原始」「剪輯版 1」…，可改名（`SET_VERSION_LABEL`）。直播收錄時建立 `v1`（長度未知，`null`）；第一次重播時若 v1 長度未知，直接補上長度並視為 v1。長度取不到時視為 v1。
  3. **offset 分版本**：訊息 `offsets: { v1, v2, … }`；`videoOffsetSec` 恆等於 v1 的值。同一則訊息在新版本中出現就寫入該版本 offset；**在新版本中沒出現的訊息（被剪掉的段落）不刪除**，只是沒有該版本的 offset。只在新版本中出現的訊息，`videoOffsetSec` 為 `null`。
  4. **檢視器**（T4／T5）：場次有多個版本時顯示版本切換（「原始 2:31:05」「剪輯版 1 2:10:44」）。觀看 VOD 時自動選擇長度相符的版本做時間軸同步；選「原始」顯示全部訊息；選剪輯版時，被剪掉段落的訊息淡色顯示並標「剪輯版中不存在」。
  5. **匯出**（T7）：HTML／JSON 匯出可選「原始版本」「指定剪輯版本」「全部（含所有版本 offset）」；JSON 一律保留所有版本資料（`formatVersion` 2）。
  6. **重新上傳成新影片**：後台場次「連結剪輯版影片」：輸入新影片網址 → `linkedVideos[] = { videoId, label, offsetShift }`（`LINK_VIDEO`）。觀看該影片時檢視器可載入原始場次聊天，以 `offsetShift`（秒，檢視器內 ±1／±10 秒按鈕微調）同步。（v41）定義：新影片的時間 = 原始 offset + `offsetShift`；內嵌面板在該影片沒有自己的場次紀錄時，從 `linkedVideos` 找出原始場次載入，微調後 0.8 秒存回（`LINK_VIDEO`）。中段剪接造成的多段位移列為之後的待議功能。
- AC：(a) 同一 `videoId` 先直播收錄、再於影片長度改變後重播收錄 → 產生 v2，v1 的時間碼完全不變；(b) 兩個版本各自匯出，時間碼分別正確；(c) 連結新上傳影片並設定時間差後，Click-to-Seek 跳到正確位置。
- 任務：T2 資料層；T3 讀取 `video.duration`（top frame 傳給 chat frame／background）；T4／T5 版本切換、剪掉段落呈現、連結影片同步與微調；T7 匯出選項。

**F-19 彈出式聊天室視窗**（v28 新增，使用者 2026-11-15 提出）
- （v52，T6.3，審查十一 32.12、33.1 第 6、7 點）
  - **`studio.youtube.com` 的彈出視窗**：`content_scripts.matches` 與 `host_permissions` 只加 `https://studio.youtube.com/live_chat*`（不開放整個 studio 網域）；重新注入、斷線分頁檢查、meta 重新抓取的分頁清單同步加入。結構先以 P7 `popout-env` 記錄（主要元件是否存在、`#items` 節點數、F-12 選單項數；只有布林與數字），**確認前不假設與 www 相同**（dom-notes 2.10）。`FETCH_STREAM_META` 照舊抓 `www.youtube.com/watch`。
  - **降落自動開彈出視窗**（使用者 2026-11-24 決定：要做、預設開啟、由使用者手動關閉）：
    - 觸發：某分頁的聊天室出現降落橫幅（chat frame 送 `RAID_SEEN`，background 記下分頁）後 **3 分鐘內**，同一分頁導航到別的 videoId（`chrome.tabs.onUpdated` 的網址變化）→ `chrome.windows.create({ type: 'popup', focused: false, width: 420, height: 640 })` 開 `https://www.youtube.com/live_chat?is_popout=1&v=<原 videoId>`。
    - 不開：設定 `raidAutoPopout`（`chrome.storage.sync`，預設 `true`；T7 前以 `await YTCAS_BG.setRaidAutoPopout(false)` 切換）關閉、同一 videoId 已有彈出視窗（`popoutTabs`）、這個 videoId 已自動開過、超過 3 分鐘、只是同一部影片的網址變化。
    - 主分頁的面板顯示一行提示「已在彈出視窗繼續收錄原直播（降落後的聊天）」，可按 × 關閉（`RAID_POPOUT` → top content.js → 面板 `PANEL_NOTE { kind: 'raid-popout' }`；文字由面板決定）。P6 `raid-popout`。
    - 彈出視窗**不自動關閉**（使用者決定）。彈出視窗的優化面板（保留原生輸入列、`$` 等底部互動區）屬 T6-c，自動開的彈出視窗也適用。
- **背景**：聊天室選單「在彈出式視窗中開啟聊天室」會開獨立視窗（`https://www.youtube.com/live_chat?is_popout=1&v=<videoId>`），**不跟著主分頁走**：主播降落到別的直播、主分頁被導向新直播後，彈出視窗仍停在原直播，結束後的聊天也會繼續顯示。彈出視窗的聊天室是**頂層頁面**，原 `content.js` 的判斷（`!isTop && /live_chat`）會把它當成一般頁面而不擷取。
- **規則**：
  1. **辨識**：`content.js` 環境判斷改為三種：top watch 頁／嵌入式 chat frame／**彈出式聊天室**（頂層頁面且路徑為 `/live_chat` 或 `/live_chat_replay`，不論有無 `is_popout`）。彈出式走與 chat frame 相同的擷取（F-02，含啟動時回溯擷取）、修剪（F-01）與 F-12。
  2. **videoId**：取自網址參數 `v`；取不到時 `warnOnce` 並不收錄。
  3. **場次資訊**：（v35，追加六 A-2）抓取一律先以 `credentials: 'omit'`（不帶使用者登入狀態，避免影響觀看紀錄等）；取不到任何時間 meta（例如會員限定直播）時才以 `credentials: 'include'` 重試一次。開播／結束的重新抓取（F-14）同此規則。彈出視窗沒有標題、開播時間 → background 以 `fetch('https://www.youtube.com/watch?v=<videoId>')` 只讀 `meta[itemprop="startDate"]`、`endDate`（若有）、標題、頻道（`FETCH_STREAM_META`；已有資料不重抓，選擇器寫在 `selectors.js`）。開播時間取不到時，`phase` 依 F-14 的推算與事後修正規則處理。
  4. **與主分頁同時開啟**：同一 `videoId` 兩邊同時收錄 → 依 F-14 以 id 去重。`capture_sessions.source` 為 `popout`。
  5. **降落情境**：主分頁被導向新直播 → 主分頁改收錄新直播（新 `videoId`，獨立存檔）；彈出視窗繼續收錄原直播的 `post` 段；降落橫幅若兩邊都出現，各自存入各自的場次。**待實機確認**：降落時彈出視窗是否也會被自動導向新直播的聊天室（若會，彈出視窗改收錄新直播），記錄於 `docs/youtube-dom-notes.md`。
  6. **彈出視窗內的優化面板**（使用者 2026-11-15 19:59 決定：**要做，優先順序在收錄之後**）：彈出視窗沒有 `ytd-live-chat-frame` 外框，F-10 clip-path 方式不適用；改為把面板覆蓋在原生訊息列表（`#item-list`）範圍上、底部互動區不覆蓋（以 `bottomZoneHeight` 量測）。需另做 PoC（T6-c，於 T6 完成後）。彈出視窗沒有播放器，**VOD 時間軸同步不適用**。
     - （v61，T6-c PoC，`src/popout-panel.js`，`docs/poc-popout-panel.md`）（v62）**實機驗收通過**（2026-12-13，審查十一 43.1：打字、`$`、表符選單、捲動點擊、開關、退讓、深淺色、投票卡、studio；跑馬燈沒有被蓋住）。降落時自動開的彈出視窗待遇到
       - 面板是 `body` 的 `position: absolute` 子元素（不用 fixed）。左右＝renderer；上緣＝頂部列下緣（**頂部列保留**：開關按鈕、⋮ 選單）；下緣＝底部互動區頂端（`chat-input.js` 的 `measure`）。
       - 彈窗展開時縮到彈窗上方 8px。視窗 < 200px 或剩餘 < 80px（`$` 流程中除外）時退讓。
       - 開啟時隱藏 `#item-list` 與置頂列（投票卡露出），頂部列不隱藏。預設開啟，頂部列按鈕在本頁切換，關閉只對這次頁面有效。
       - 只在直播的彈出視窗（`/live_chat`、有 `v`）啟用。檢視器以 `host=popout` 開：不同步時間軸，時間碼以新分頁開 watch 頁。
       - 面板 iframe 的父頁 origin：`location.ancestorOrigins[0]` 在 `C.PANEL_HOST_ORIGINS`（www、studio）內就用它，否則 www。`web_accessible_resources.matches` 加 `https://studio.youtube.com/*`（Chrome 規定只能寫 `/*`）。**已決定**（使用者 2026-12-13 21:16，審查十一 43.1）：接受此範圍；收錄權限（`content_scripts`、`host_permissions`）仍只有 `studio.youtube.com/live_chat*`。
       - P6 `popout-panel-open`／`-close`／`-pause`／`-resume`、`popout-layout`。
  7. **popup 狀態**：popup 只反映目前分頁；彈出視窗的收錄狀態顯示在後台場次清單（「收錄中：彈出視窗」）。
- **中途開啟／關閉的收錄連續性**（收錄優先）：
  1. 開關彈出視窗不會重複、不會覆蓋（同一 `videoId`、id 去重）；但切換瞬間可能有空檔 → 以 F-02「啟動時回溯擷取」補上大部分。
  2. **交接紀錄**：每個收錄來源各自建立 `capture_sessions`（`live`／`popout`／`replay`）；後台覆蓋範圍條合併顯示同一場所有 session，**真正的空檔**（所有 session 都沒涵蓋）以醒目樣式標出（4.1 覆蓋範圍合併）。
  3. **關掉彈出視窗後自動接手**（預設開啟，可在設定關閉：`popoutHandoff`，`chrome.storage.sync`）：background 收到 `CAPTURE_END{ source: 'popout' }` 後通知同一 `videoId` 的主分頁；主分頁的嵌入式聊天室處於收起或移除狀態 → 自動展開聊天室恢復收錄，並依 F-09 預設開啟優化面板（劇院模式依 6.2 退讓，僅收錄）。（v29：T3 實作「展開聊天室（按影片下方卡片的原生按鈕）、恢復收錄」；「預設開啟優化面板」隨 F-09 在 T5 實作。彈出視窗在 `pagehide` 時送 `CAPTURE_END`；Chrome 關閉視窗時這則訊息可能送不到。）（v30，`docs/review-2026-11-15-6.md` 3.2）**關閉偵測以 `chrome.tabs.onRemoved` 為主**：background 收到 `source: 'popout'` 的 `CAPTURE_START` 時，把 `sender.tab.id` → `{ videoId, captureSessionId, notified }` 記在 `chrome.storage.session`（`popoutTabs`，SW 重啟可接續；瀏覽器重開時清除）；該分頁關閉 → 補上 session 的 `endedAt` 並通知同一 `videoId` 的 watch 分頁（`tabs.query` 後比對 `v` 參數）。`pagehide` 的 `CAPTURE_END` 為輔助：等 3 秒（`POPOUT_RELOAD_GRACE_MS`），期間同一分頁重新開始收錄（重新整理）就不接手；同一 session 只通知一次。使用既有的 `tabs` 權限。
  4. **彈出視窗開啟時主分頁的行為**：待 T3 實機確認（嵌入式聊天室是否仍存在、是否仍收到訊息；只記錄結構與屬性）。仍存在 → 兩邊同時收錄、去重即可；被移除或改成提示畫面 → 主分頁不收錄，由彈出視窗負責，適用第 3 點。
- AC：(a) 只開彈出視窗觀看直播 → 有存檔、DOM 節點 ≤ 50；(b) 主分頁與彈出視窗同開 → 不重複；(c) 主播降落後，彈出視窗持續收錄原直播的結束後聊天（`phase: post`），主分頁收錄新直播，兩份存檔各自正確；(d) 彈出視窗中 F-12 有切到「即時聊天室」；(e) 直播中開啟彈出視窗 → 關閉 → 再開啟 → 再關閉，重複 3 次，存檔無重複訊息；(f) 每次切換後回溯訊息補上切換期間的訊息（切換前後各 1 分鐘訊息數與重播比對，或時間連續性檢查）；(g) 關掉彈出視窗後主分頁 5 秒內自動恢復收錄；(h) 後台覆蓋範圍條正確顯示各來源與空檔。

**F-20 診斷記錄模式**（v35 新增，`docs/review-2026-11-16.md` 追加六 B，使用者同意；正式版保留，預設關閉）
- **目的**：使用者只決定開始與結束時間，套件在期間自動執行內建的「診斷探針」並寫入資料庫；結束後一鍵匯出單一檔案交給 Claude Code 分析，取代每輪手動切 frame、貼指令、截圖。剩下的事件型測試（直播結束、重播 id 比對、禮物結構、延後開播）以此收集。
- **限制**：MV3 禁止執行動態程式碼（也不應該），**不能執行任意貼上的指令**；目前手動執行的每段診斷改寫為內建探針，新增探針 = 更新程式碼。抓不到 YouTube 自己的 Console 訊息（如 `[Violation]`），只收本套件的輸出與錯誤。
- **控制**：T4／T7 之前以 Service Worker Console（`YTCAS_BG.diag.start({ probes, hours, startAt, endAt })`、`.stop()`、`.status()`、`.download()`、`.summary()`、`.clear()`）與擴充功能內頁面 `tools/diag.html`（不在 YouTube 頁面上）控制；T7 移到後台「設定 → 進階 → 診斷記錄」，popup 顯示狀態。runtime 訊息 `DIAG_CONTROL`（只接受擴充功能頁面）、`DIAG_LOG`（content script → bg，記錄中才送，bg 再檢查一次）。
- **時段**：(a) 立即開始、手動停止；(b) 指定開始與結束時間（`chrome.alarms`）。**一律有最長時限**：預設 6 小時，可設 1～24 小時；Service Worker 被喚醒時也會檢查時限。開始新的一段記錄時清除上一段（請先匯出）。
- **控制頁版面**（v36，追加七 F、B-3）：
  - **單一切換按鈕**，狀態以 background 為準（控制頁每 1 秒查詢並監聽 `diagState`）：未記錄「開始記錄」（`--ytcas-accent` 實心）→ 記錄中「停止記錄（剩 mm:ss）」（`--ytcas-danger` 實心，每秒更新）→ 已排程「取消排程（hh:mm 開始）」（次要樣式）。停止與取消不再額外確認；請求進行中按鈕停用。
  - **結束方式二選一**（radio）：「記錄 N 分鐘」（預設 10，1～1440）或「指定結束時間」；未選的欄位停用，送出時只採用被選的一個。分鐘欄位按 `Enter` 等同「開始記錄」。
  - **開始**：預設立即；勾選「排程開始」才顯示開始時間。
  - **最長時限**移到「進階」（安全上限，預設 6 小時，1～24）；超過時即時提示「超過最長時限 X 小時，將於上限時停止（hh:mm）」，並以上限為準。探針勾選也在「進階」。
  - **上一段尚未匯出**（已停止、有紀錄、停止後沒有匯出過；background 記錄 `exportedAt`）：開始按鈕旁顯示提示與「先匯出再開始」按鈕；直接按「開始記錄」時再確認一次。
- **斷線分頁**（v36，追加七 C-2）：開始記錄時（及控制頁要求時），background 對每個 YouTube 分頁的 top frame 送 `YTCAS_PING`，1.5 秒內沒有回應即為斷線（content script 與 background 失聯，探針不會送出）。控制頁列出這些分頁（分頁 id、種類、`videoId` 前 4 碼），提供「重新接上」（`scripting` 重新注入）與「請按 F5」提示；開始時的檢查結果記入 P6（`stale-tabs`）。
- **結束時的統計**（v36，追加七 D）：chat frame 關閉（`pagehide`）時，先送出「收錄統計（結束）」再送出診斷，開不到 1 分鐘的彈出式聊天室也有 P1 紀錄。
- **指示**：記錄中套件圖示顯示紅色「REC」標記；**不在 YouTube 頁面或影片上顯示任何東西**（10.1 原則 6）。
- **探針**（可勾選，預設全部）：
  | 探針 | 內容 | 時機 |
  |---|---|---|
  | P1 | 收錄統計（各聊天室）。（v48，T5.7，審查十一 28.1、28.3、28.4）另記 `tsSource` 分布（`arrival`／`clock`／`capture`）、`hidden`（背景時擷取筆數、背景回呼數、一批超過門檻的回呼數與訊息數、最大批次）、`giftLate`／`giftMissing`（禮物圖片延遲補送成功／放棄）、`itemsSwaps`（YouTube 換掉 `#items` 的次數）、`itemsStaleHeals`（統計當下發現 observer 沒掛在目前列表、立即重新掛上的次數）。**`itemsIsCurrent: false`** 的意義：統計當下 observer 掛的不是目前的 `#items`（YouTube 換了列表、或聊天室正在重新載入），在下一次定時檢查（3.5 秒；背景分頁可能被節流到 1 分鐘）重新掛上並回溯擷取。新列表上的訊息在回溯時補上，不會遺失（`dropped`／未擷取節點維持 0）；v48 起統計時發現就立即重新掛上。diag-report 只有**連續 2 筆以上**才列入異常，單次列為備註 | 每分鐘 |
  | P2 | `#items` 節點分類（標籤 × 已存／未存） | 每分鐘 |
  | P3 | 場次資訊（`startDate`／`endDate`／`isLiveBroadcast`）＋播放器長度。（v37）只記有聊天室的分頁 | 變化時＋每 5 分鐘 |
  | P4 | 聊天室 iframe 狀態、`ytd-watch-flexy`／聊天室屬性變化 | 事件 |
  | P5 | background：`fieldStats`、有分頁開著的場次的 phase 分布與 `capture_sessions` 摘要 | 每 10 分鐘 |
  | P6 | 彈出視窗開啟／關閉／接手 | 事件 |
  | P7 | 結構探針：遇到未知元件、禮物元件、降落橫幅、直播結束時，自動記錄該元件（或聊天室）的結構（同附錄 C／E：標籤、id、屬性名稱、`img` 網域、有無文字），同一標籤每場最多 3 次 | 事件 |
  | P8 | 本套件的 `warn`／`error` 與未捕捉的例外（含堆疊，去除網址參數與 handle）。（v36，追加七 B-1）`warnOnce` 只記 **key＋等級＋`constants.js` 預先定義的說明**（`DIAG_WARN_TEXT`，不取執行期字串）；其他訊息與堆疊**只保留 ASCII**（中日韓文字換成 `[…]`） | 事件 |
  | P9 | （v40，T4.2）記憶體：top frame 與 chat frame（彈出式聊天室）各自每 5 分鐘記錄 `performance.memory` 的 `usedJSHeapSize`／`totalJSHeapSize`／`jsHeapSizeLimit`（MB，Chrome 專有 API，只有數字）、該 frame 的 DOM 節點數、是否在背景；chat frame 另記 `#items` 節點數、佇列長度、observer 數與收錄狀態；top frame 另記影片緩衝秒數。同源的 top 與聊天室 iframe 通常共用同一個 V8 heap，heap 數字只看趨勢，各 frame 的差異看 DOM 節點數。`diag-report.js` 輸出各 frame 的時間序列與每小時變化，30 分鐘以上增加超過 100 MB 且超過 50% 時列入異常。（v44，T5.3，審查十一 18.4）**面板 viewer**（擴充功能 origin 的 iframe，另一個程序）另記 `env: 'panel'`：heap、DOM 節點、清單筆數（`items`、篩選後列 `entries`）、虛擬列表實際繪出的列數（`rendered`）、頭像快取數、模式、退讓中。**取樣間隔可設定**（`diagState.p9Minutes`，1～30 分鐘；未指定為 5，診斷頁預設 1），匯出檔帶 `p9Minutes` | 定時 |
| P10 | （v45，T5.4，審查十一 20.2 第 5 點）**直播時鐘**：面板 viewer 收到直播的播放器時間時，每 10 秒記 `{ now, currentTime, seekStart, seekEnd, badge, liveHead, paused, mode, wallA, anchorA, anchorN, latency }`（只有數字與徽章代碼）。用來驗證牆上時間錨點的假設（在最新期間 `A` 是否穩定、`currentTime` 是否連續、`seekEnd` 是否前進）；diag-report 在最新期間 `A` 的範圍超過 10 秒列入異常。（v47，26.2）另加 `anchorCand`、`anchorVoids`、`anchorStrict`、`urlT`、`seeks`；seek、錨點採用、錨點作廢時立即記一筆（`kind`：`live-seek`／`anchor-ok`／`anchor-void`） | 定時＋事件 |
- **隱私**：只記筆數、元件標籤、id、屬性名稱、時間、`videoId`、圖片**網域**。**不記**訊息文字、使用者名稱或 handle、頻道名稱、影片標題、頭像網址。content script 端只組這些欄位；background 寫入前再消毒一次（字串只允許標籤／id／時間類字元，含 `@` 或中日韓文字的字串一律換成 `[removed]`，網址只留網域）。
- **容量**：獨立資料表 `diag_log`（4.1），環狀：最多 5 萬筆或 20 MB，超過丟最舊；停止 30 天後自動清除（診斷資料不屬於聊天存檔，可自動刪除）。
- **匯出**：單一 JSON（`{ format: 'ytcas-diag', formatVersion: 1, version, chrome, exportedAt, period, probes, p9Minutes, giftStructures, records[] }`）。（v45，審查十一 20.6）**檔名格式**可在診斷頁設定（`chrome.storage.local` 的 `diagFileFormat`）：參數 `{yy}` `{yyyy}` `{MM}` `{dd}` `{HH}` `{mm}` `{ss}`（**記錄開始時間**，本機時區）與 `{probes}`；預設 `ytcas-diag-{yy}_{MM}_{dd}_{HH}_{mm}`（v44 的 `ytcas-diag-YYYYMMDD-HHmm` 列為常用格式之一）；英數與 `_ - .` 以外的字元轉成 `_`，不提供 videoId、頻道等參數，下載到「下載\YT聊天室診斷\」（`downloads`）。（v46，審查十一 24.5）**實際檔名**：下載後以 `downloads.search` 取得實際檔名顯示在診斷頁（實機曾下載成 blob 的 UUID 名稱：另一個擴充功能註冊 `downloads.onDeterminingFilename` 時，`downloads.download` 指定的 `filename` 會被忽略，本套件無法控制）；與預覽不同時說明原因，提供「複製檔名」（手動改名）與「以另一種方式重新下載」（`<a download>`，只能存在「下載」資料夾本身）；後備方式的實際檔名一致時記住（`chrome.storage.local` 的 `diagDownloadMode: 'anchor'`），之後直接用後備方式。不註冊自己的 `onDeterminingFilename`（會影響使用者所有下載）。也提供「複製摘要」（前 200 行人類可讀文字）。使用者把檔案放進 `docs/diag/raw/`（v36，追加七 B-2：匯出檔含觀看過的 `videoId` 與時間，等同觀看紀錄，**`.gitignore` 排除，不進 git**）。Claude Code 以 `tools/diag-report.js` 產生的 Markdown 摘要放在 `docs/diag/`，只 commit 摘要（摘要中的 `videoId` 只保留前 4 碼）。
- （v63，T6-d）**面板的「診斷統計」區塊**：面板與後台的 ⋯ 選單「診斷統計」→ 面板內（版面內一段，不浮動）顯示原本只能在 SW Console 執行的統計，不必再手動執行指令貼數字。第一批：`imageHosts()` 的 `since`、`beforeAfter`、`emptySticker`、`emptyGift`、`notAllowed`（不含 `byType` 明細）。background `RT.DIAG_STATS`（`which`、`since`；只給擴充功能頁面）；只有筆數、網域、比例、videoId 4 碼。固定 id 供之後的面板測試由 **Claude in Chrome** 讀取：`#ytcas-diag-box`（區塊）、`#ytcas-diag-open`（選單項目）、`#ytcas-diag-run`（重新計算）、`#ytcas-diag-status`（`data-state` = `running`／`done`／`error`）、`#ytcas-diag-text`（等寬純文字表格，`CORE.diagStatsText`）、`#ytcas-diag-json`（`<details>` 內的原始 JSON，預設收合）。面板是 `chrome-extension://` 的 iframe，Claude in Chrome 能否讀到其中內容待實機確認；讀不到時改用後台頁（頂層的擴充功能頁面）同一個區塊，兩者都不行再另想辦法。之後要加的統計（例：`fillAvatars` 預覽、`endBackfillStats`）以 `which` 擴充。
- （v64，T6-e）實機（2026-12-13）：Claude in Chrome 的截圖中面板整片空白、無障礙樹沒有內容 → 讀不到面板 iframe。改為**頁面診斷框**（`src/page-tools.js` `diagBox`）：畫在 YouTube 頁面本身（本套件的面板容器 `#ytcas-panel`／`#ytcas-popout-panel` 內，`position: absolute`，不用 fixed），按一下才出現；只有筆數、網域、比例、videoId 4 碼（使用者同意放在頁面上）。開啟方式：直播頁＝本套件開關按鈕右側的「診斷統計」（面板開著才出現；面板 iframe 空白時也能按）、面板與彈出視窗面板的 ⋯「診斷統計」（`FM.PAGE_DIAG` → 頁面）；後台仍在面板內顯示。固定 id：`#ytcas-diag-btn`（直播頁按鈕）、`#ytcas-page-diag`、`#ytcas-page-diag-run`、`#ytcas-page-diag-copy`、`#ytcas-page-diag-status`（`data-state`）、`#ytcas-page-diag-text`。`RT.DIAG_STATS` 改為內容腳本也可呼叫（唯讀統計，不在 ADMIN）。**「複製診斷結果」**（頁面診斷框與後台的面板內區塊 `#ytcas-diag-copy`）：純文字表格＋原始 JSON（`C.diagStatsCopyText`），`navigator.clipboard` 失敗時以 `execCommand('copy')` 後備；面板 iframe 加 `allow="clipboard-write"`。
- （v65，T6-f）實機（2026-12-13 22:49）：頁面診斷框讀得到、數字與 SW Console 一致；但面板 iframe 畫出內容後，Claude in Chrome 在該分頁不能截圖也不能點擊（`Cannot access a chrome-extension:// URL of different extension`），只能讀文字。**網址的 hash 帶 `ytcas-diag`**（`#ytcas-diag`，或 `#…&ytcas-diag`；`C.DIAG_HASH_RE`）→ 面板掛上後**自動打開**頁面診斷框（直播頁、彈出視窗都適用）；`hashchange` 時再檢查。同一個 videoId＋hash 只自動打開一次（按 × 收起後不再自己打開；面板重新掛上或 hash 改變時再打開）。P4／P6 `page-diag` 記 `{ auto: true }`。YouTube 是否保留網址的 hash（開頁、SPA 換頁）待實機確認。診斷框加 **`[42.4 重播合併]`** 段落（`which: 'replayMerge'`，`DB.replayMergeStats()`）：每場 videoId 4 碼與三個筆數——**合併(v65起)**＝v65 起重播合併的累計（`streams.replayTempMerged`）、**已合併紀錄**＝正式 id、別名有暫時 id、來源同時有重播與直播的紀錄（v50 直播時合併、之後又出現在重播的也算進來）、**剩暫時id**＝還停在暫時 id 的紀錄（`isTempRec`）；依合併多寡排序，最多 30 場。只讀索引的主鍵挑候選，再逐筆確認。
- （v66，T6-g）實機（2026-12-13 23:32～23:58）：YouTube 不會拿掉 `#ytcas-diag`，直播與 VOD 都自動打開，Claude in Chrome 文字讀取通過；42.4 帳平（`kCu2`：剩暫時id 242→223→219、合併(v65起) 19→23、已合併紀錄 23→27）；「剩暫時id」只算自己送出的訊息；「複製診斷結果」通過。**「複製診斷結果」第一行**改為 `[YT 加強版聊天室 診斷統計] 範圍：全部場次｜時間：YYYY-MM-DD HH:mm:ss（台北時間）`（`C.taipeiTime`，以 UTC+8 計算，不受電腦時區影響；`at` 是計算時間）。
- （v67，T6-h）T6-g 實機（2026-12-14 08:50，`kCu2` 重播帶 `#ytcas-diag`）：第一行「時間：2026-12-14 08:50:53（台北時間）」與 JSON 的 `at` 換算一致，按過「重新計算」後複製到的是最新結果；自動開框正常；42.4 `kCu2` 合併(v65起) 27／已合併紀錄 31／剩暫時id 215（242−27），帳平；imageHosts v60 後會員頭像 2/126、SC 頭像 0/106、文字頭像 36/12774（0.3%），禮物與貼圖仍 0 筆。
- （v68）**Claude in Chrome 的限制（補充）**：面板 iframe 畫出後，該分頁的 `javascript_tool` 也會被擋（`Cannot access a chrome-extension:// URL of different extension`），不只截圖與點擊；能用的只剩讀取頁面文字。之後需要 Claude in Chrome 檢查的項目，以頁面上可讀的文字（頁面診斷框、`#ytcas-diag` 自動開框）為主，不依賴在該分頁執行 JS、截圖或點擊。
- **分析工具**：`tools/diag-report.js`（Node，無相依）讀取匯出檔，產生 Markdown 摘要（時間軸、各探針統計、異常列表），作為每輪報告的附件。
- AC：(1) 設定 10 分鐘時段後離開，期間開直播、切換分頁、開關彈出視窗；結束後匯出檔包含 P1～P6 紀錄，時間連續、無訊息內容。(2) 遇到未知元件時 P7 自動留下結構紀錄（模擬頁注入未知元件驗證）。(3) 超過最長時限自動停止，停止後不再寫入。(4) 匯出檔以 `tools/diag-report.js` 產生摘要，數字與 Console 中的收錄統計一致。

### B. 檢視器 UI（`viewer.html` / `viewer.js`）

**F-04 前後台介面分離**（v2.6.0 已驗證可行）
- `embed=1`：隱藏場次下拉、匯出/刪除列。
- 後台：場次切換、匯入 JSON（F-11）、匯出離線 HTML（v21：表符、會員貼圖、頭像一律由 background 抓取並內嵌為 data URL，同一網址只抓一次；抓取失敗時退回 alt 文字/色塊；內建離線搜尋框）、匯出 JSON（含 `formatVersion`）、刪除。

**F-05 快速分類膠囊列**（v2.6.0 已驗證可行）
- （v27 改為 4 個）「全部訊息（N）」、「💰 SC／禮物」（Super Chat、超級貼圖、禮物 `gift`）、「👑 會員」（新會員、里程碑、贈送會員、收到會員）、「✨ 實況主降落」。
- 窄面板仍為單列（D2 定稿，以 container query 依工具區寬度判斷）：~~面板 ≤ 376px（含 340／360px）「全部」只顯示數字並縮短間距；≤ 316px（最窄 300px）再隱藏膠囊前的圖示~~；仍放不下時膠囊列可水平捲動（不換行）。（v42，審查十一 13.1 (E)）**文字與數字一律保留**：面板 ≤ 376px 隱藏膠囊前的圖示並縮短內距與間距，≤ 316px 內距再縮小；300／340／360px 實測「全部 8,780」單列放得下。
- （v52，T6.3，審查十一 33.3）第 5 個膠囊「📌 置頂 N」（F-07）。≤ 376px 時只留圖示＋數字（`title`：置頂過的訊息），≤ 316px 內距與間距再縮小；300／340／360px 仍單列，放不下時水平捲動（不換行、不遮蓋清單，10.1 原則 7）。
- （v27）另有「隱藏已刪除訊息」切換（F-14），放在面板 ⋯ 選單與後台篩選區，不佔膠囊列。
- （v38，T4）各膠囊的數字為**套用目前其他條件後**（使用者、關鍵字、隱藏已刪除）各分類的筆數，搜尋時可直接看到各分類命中幾則。「隱藏已刪除」只在本頁有效，不記住。
- （v46，審查十一 24.4）各類卡片（SC、超級貼圖、禮物、會員、里程碑）的**名稱與操作與一般訊息一致**：點名稱＝只看這位使用者（F-06）、名稱旁的灰色 `@handle`（有顯示時）為純文字；只有訊息內容中的連結會開新分頁。
- （v47，T5.6，審查十一 26.3）**點頭像＝以新分頁開啟作者頻道**（`CORE.channelUrl`）：頻道 id（`authorChannelId`，`UC…`）→ `https://www.youtube.com/channel/UC…` 優先；其次已存的 `authorUrl`（只接受 youtube.com 的 `/channel/UC…` 或 `/@handle`）；再其次 `@handle` → `https://www.youtube.com/@handle`。一律正規化為 `https://www.youtube.com/…`，其他網域、其他協定一律不用。`<a target="_blank" rel="noopener noreferrer">`，滑鼠移上去 `title`「開啟頻道」、手型游標與外框。**所有卡片一致**：一般訊息、SC、超級貼圖、禮物（v47 起禮物卡也顯示送禮者頭像）、會員、里程碑、置頂列（點頭像不展開／收合置頂列）。沒有頻道資訊（只有名稱、降落、系統訊息）→ 不可點、不顯示手型游標。點名稱＝只看這位使用者的規則不變。
  - （v48，T5.7，審查十一 28.2、27 第 2 點）**handle 的兩種規則**：聊天室 DOM 給的 `@handle`（作者名稱、禮物送禮者 `#author-name-v2`、訊息內 @提及連結的文字、已存的 `authorHandle`）視為 YouTube 已驗證的值，`C.domHandle`：`@` 後 **1～100 字**（實機 `@无恋`、`@魚` 短於 3 字），字元類別 `\p{L}\p{N}\p{M}._-·`；background 頻道解析佇列的 `HANDLE_RE` 也用這條（v47 以前少了 `\p{M}`）。「從內文推出送禮者」等後備維持嚴格的 `C.handleOf`（3～30 字、後面接空白或標點），避免把一般文字誤判為 handle。網址一律 `https://www.youtube.com/@` ＋ `encodeURIComponent(handle 去掉 @)`（擷取時的 `authorUrl` 也是，v47 以前未編碼）。
- 降落 = Raid 橫幅 + 帶 `verified` 徽章的其他實況主發言；**排除** `constants.js` 的 `BOT_BLOCKLIST`（至少 `Nightbot`、`StreamElements`、`Streamlabs`、`Moobot`、`Fossabot`，比對不分大小寫，同時比對名稱與 @Handle）以及本台 `owner`/`moderator`。

**F-06 搜尋列順序**（v2.6.0 已驗證可行）
- （v52，T6.3，審查十一 33.4、33.8，使用者 2026-11-24）**過濾使用者與搜尋欄預設收起**（面板與後台都是；取代 33.4 第 5 點「後台維持展開」）：膠囊列右側 🔍 手動展開／收起；點名稱等套用使用者篩選的操作 → 自動展開並填入條件；收起時有篩選生效 → 🔍 顯示啟用中樣式，膠囊列多一個「名稱 ✕」／「「關鍵字」 ✕」小標籤，點了直接清除全部篩選；**不記住展開狀態**（每次開都是收起，與「面板預設開啟、不記住關閉狀態」一致）。窄面板仍單列：≤ 346px 時「SC／禮物」只留「SC」（文字與 aria-label 保留完整名稱）。
- 左：「過濾使用者 (頻道名稱 / @代碼)...」；點列表中的名稱可一鍵帶入。
- 右：「搜尋訊息關鍵字或表符...」；命中處 `<mark>` 高亮（表符以 `alt`/`shortcut` 比對）。
- 輸入 debounce 200ms。
- （v38，T4）使用者欄：部分比對顯示名稱（F-03 解析結果）、`@handle`、擷取到的名稱，不分大小寫；點名稱建立 chip（精確比對該作者），chip 與文字輸入二擇一。關鍵字：NFKC 正規化、不分大小寫（全形可找到半形），比對訊息文字、表符 `alt`／`shortcut` 與禮物名稱；命中的表符整個以 `<mark>` 標示。

**F-07 懸浮主播置頂卡片**（v2.6.0 已驗證可行）
- 置頂訊息去重後固定在搜尋列下方，不混入一般流；點擊展開/收合；顯示主播頭像。
- （v38，T4）去重以「內容＋作者」為準，保留最新一次置頂；有多則不同的置頂時卡片顯示最新一則，展開後列出較早的置頂。
- （v39，T4.1）**同一則置頂**：正規化內容（NFKC、小寫、去掉所有空白；表符取 `alt`、含禮物名稱）相同，且作者相同（`@handle`、頻道 id、名稱任一相同）或其中一筆沒有作者資訊。同一則置頂在不同時間可能被擷取成不同 id（YouTube 重新渲染置頂列），`SAVE_PINNED` 寫入時合併到既有那筆（`pinnedAt` 記首次、`pinnedLastAt` 記最後一次，新 id 記入 `aliasIds`），不新增。檢視器以同一規則去重，依 `pinnedLastAt` 排序，「較早的置頂」只列內容不同的。T4.1 以前寫入的重複以 `YTCAS_BG.dedupePinned()`（預覽）／`{ dryRun: false }`（執行）整理，T7 起由後台「設定 → 進階」執行。
- **與原生置頂列的關係**（v24）：目前 YouTube 版面把置頂訊息放在**輸入列正上方**（屬於底部互動區，F-10 必須露出，見 6.3），而不是舊版的聊天室頂部橫幅。面板內仍顯示置頂卡片（訊息列表由套件接管），但**不得與原生那條列功能衝突**，例如點擊展開時不應互相遮蓋；D1 設計稿需考量這一點。
- （v52，T6.3，審查十一 33.3，使用者 2026-11-24）**取消置頂、✕、「📌 置頂」膠囊**：
  1. **偵測取消置頂**：擷取端記下置頂列（`yt-live-chat-banner-manager`）中出現過的置頂 id；某則消失（或換成別則）**超過 3 秒**才送 `UNPIN { videoId, id, unpinnedAt }`（YouTube 重新渲染置頂列時會短暫移除再加回，可能換 id）。background 以 id 或別名找到那筆、記 `unpinnedAt`；同一則之後再被置頂（`SAVE_PINNED` 的 `pinnedAt` 晚於 `unpinnedAt`）→ 清掉。新增、合併、取消、再置頂都推播 `PINNED_CHANGED`，面板立即重讀。原生置頂列被隱藏（30.2 選 A）不影響偵測（只看 DOM）。
     - （v53，T6.3.1，審查十一 34 第 4 點）**漏網：分頁沒開（或聊天室重新載入）時被取消**，新的擷取端不知道之前的置頂，DB 那筆一直沒有 `unpinnedAt`。`CAPTURE_START` 的回應帶 `lastPin`（DB 中最新、還沒取消的那則；作者與內容只在 runtime 訊息內，不記錄）；開始收錄後，置頂列與聊天室列表都在、而且置頂列上**確定沒有它**（id 不同、作者＋內容也不同：`C.samePinned`）**持續 10 秒以上** → `UNPIN`（`unpinnedAtSource: 'absent'`，`unpinnedAt` 取開始看不到的時刻；實際取消時間更早，不知道）。同一則換了 id 不算；10 秒內出現 → 交給上面的一般偵測。P1 `unpinnedAbsent`。收錄中看到消失的是 `unpinnedAtSource: 'gone'`；再置頂時一併清掉。
  2. **置頂卡只顯示目前置頂中的**（沒有 `unpinnedAt` 的最新一則）。卡片右側 **✕**：只影響這次顯示——同一則（id＋最後置頂時間）不再出現，**新的置頂出現時再顯示**；不寫入資料、不影響收錄；✕ 不切換展開／收合。展開時「較早的置頂」提示完整清單在「📌 置頂」。
  3. **「📌 置頂」膠囊**（F-05，第 5 個膠囊，面板與後台都有）：列出這場所有置頂過的訊息，依第一次置頂時間排序，每則上方顯示「置頂 HH:MM:SS」與「・已取消」；套用同樣的使用者／關鍵字篩選；不分段、不做時間軸同步；計數＝置頂則數。
- （v50，T6.1，審查十一 30.2，**使用者選 A，取代上一條 v24 的「必須露出」**）面板開啟且未退讓時**不露出原生置頂列**（6.2 第 2 點），置頂只看面板的置頂卡：展開時顯示完整內容（換行、長網址折行，很長時卡片內捲動）；卡內的連結與頭像連結照常開啟、不切換展開／收合。原生置頂列的「⋮」選單需要時關閉面板操作。

**F-08 VOD 時間軸雙向同步**（v2.6.0 已驗證可行；預設開啟，無開關）
- 依 `VOD_TIME` 對 `videoOffsetSec` 二分搜尋定位、平滑捲動、藍框高亮當前訊息。
- （v27）只作用於 `phase: 'live'` 的訊息；`pre`／`post` 段不參與跟隨與跳轉（F-14）。
- （v38，T4 時間碼規則）`live` 且有 offset：`H:MM:SS`（可點）；offset 未知（開播時間尚未確認）：當地時間 `HH:mm:ss`（不可點）；`pre`：「開播前 12:34」（offset 未知時「開播前 HH:mm:ss」）；`post`：「結束後 3:05」；長期直播（開播到最後一則超過 24 小時）：一律當地時間，跨日加 `M/D`，T5 再依 DVR 範圍決定是否可點。內嵌面板點時間碼送 `SEEK_TO`；後台分頁（不在 YouTube 頁面上）則在新分頁開啟 `watch?v=…&t=…s`。
- （v38，T4 捲動）內嵌面板與直播中場次從最底部開始並自動跟隨；往上捲即暫停，底部顯示「↓ 恢復自動捲動」。後台開啟已結束的場次從最上方開始，按鈕文字為「↓ 跳到最新」。
- 使用者手動往上捲 → 暫停跟隨，底部出現「↓ 恢復自動捲動」。
- 點藍色時間碼（如 `2:02:10`）→ `SEEK_TO`，播放器跳轉。
- （v42，T5.1）**使用者捲動的判定**：只有最近 1.2 秒內在清單上有使用者操作（`wheel`、`touchstart`／`touchmove`、`pointerdown`、`keydown`）的捲動才算使用者捲動；內容高度改變時瀏覽器自己夾住 `scrollTop` 的捲動不算（v41 會因此誤關「跟隨到底」）。
- （v42，T5.1，審查十一 13.1 (B)、13.3）**面板的即時更新與計數口徑**：載入期間（含重新載入）收到的推播先暫存，載入完成後補上；清單以 id 與 `aliasIds` 對應位置，同一則以不同 id 送來時更新既有那筆。直播中（收錄中的場次）超過 15 秒沒有推播時，每 5 秒比對資料庫筆數，有新訊息就以 `videoId_offset` 索引只讀新的部分（offset 未知時讀整場，最多每 30 秒）。（v43）比對改用 `videoId` 索引的 `count`（不讀紀錄內容）；**退讓中（`PANEL_STATE.paused`）或分頁隱藏時暫停**；整場讀取的最短間隔改為 `FULL_POLL_MS`（2 分鐘）——`messages` 沒有 `videoId`＋`timestampAbs` 索引，加索引需升級 `DB_VERSION`，先記入 F-20 觀察（24 小時直播的記憶體與 CPU）。**口徑**：標頭「N 則」＝面板清單筆數＝本場資料庫 `messages` 筆數（含系統訊息、已刪除標記、各 phase；不含置頂）；「全部」膠囊＝套用使用者／關鍵字／隱藏已刪除後的筆數（沒有篩選時與標頭相同）。⋯ 選單「連線狀態」列出訊息與資料庫筆數、各 frame 訊息數、推播（套用、載入中暫存）、補讀與載入次數（只有數字）。（v43，16.1 (G)(H)）「資料庫」為實際筆數（`countMessages`，選單開著時每秒查詢；v42 只在載入／補讀時更新，推播進來後顯示過時，造成「面板筆數多於資料庫」）；另列出清單重複數、其他場次的推播數、模式、延遲與基準、徽章、seeked／跳轉次數、目標時間 → 對應訊息的時間；**選單開著時每秒刷新**。
- （v43，T5.2 (I)）**在後台開啟此場次**：內嵌面板送 `RT.OPEN_VIEWER { videoId }`，background 驗證後以 `chrome.tabs.create` 開在原分頁右邊（只接受擴充功能頁面）。面板自己開新分頁時，導覽被當成網頁發起、存取 `use_dynamic_url` 的資源 → `ERR_BLOCKED_BY_CLIENT`。（v44，T5.3 (J)）v43 實機仍被擋：background 改開內容相同、**不在 `web_accessible_resources`** 的 `src/backend.html`（後台獨立分頁），不設 `openerTabId`；位置參數不合法時不指定位置重試；失敗時回傳原因代碼（`bad-video-id`、`tabs-create:…`、`forbidden:<協定>`）並在 SW console `warnOnce`（只有代碼）。嵌入模式**不再退回 `window.open`**，失敗時面板顯示「無法開啟後台分頁（代碼）」。
- （v43，T5.2，審查十一 16.1 (F)、16.3）**直播的「在最新」與 DVR 換算**：YouTube 一般延遲模式下，在最新時 `seekEnd − currentTime`（延遲）本來就有數十秒，v42 以固定 15 秒判斷，面板在直播中永遠是 sync。改為：
  - **在最新**：`VOD_TIME.liveHead` 為 `true`／`false` 時以它為準；為 `null`（讀不到徽章）時，延遲 ≤ **基準** ＋ `LIVE_EDGE_SEC`（15 秒）。
  - **基準**＝在最新時量到的延遲：徽章說在最新 → 直接採用；讀不到徽章時，第一個樣本或比基準小的值直接採用，在範圍內但較大時每個樣本只往上追 `BASELINE_DRIFT`（5%），超出範圍（倒轉中）、暫停中、徽章說不在最新時不更新。
  - **換算**：播放位置對應的實際時間＝`at − max(0, 延遲 − 基準) × 1000`；時間碼的影片時間＝`seekEnd − 基準 − (at − timestampAbs) / 1000`。
  - **播放器 seek 時解除同步暫停**：`seeks` 有變化，或播放位置與預期（上一次＋經過時間）差超過 `SEEK_JUMP_SEC`（3 秒，`seeked` 沒觸發時的後備）→ 視為使用者要求重新跟隨：解除暫停並捲到新位置；跳回最新 → 恢復跟隨到底。v42 在直播 sync 中只要捲動過一次清單，之後所有倒轉都不再捲動。
  - **範圍外**：播放位置早於最早收錄的 live 訊息時，清單上方顯示「此時間點之前沒有收錄（最早 hh:mm:ss）」。
  - **容許誤差**（審查十一 15 節第 3 點）：訊息時間是到達時間（送出＋聊天延遲，F-02 v42），畫面還有直播延遲；以基準扣除後，藍框與畫面仍可能差 **±10 秒**左右，屬預期。實測時以連線狀態的「目標 → 訊息」與畫面內容記錄實際差距，超過 ±30 秒視為錯誤。
  - （v45，T5.4，審查十一 20.2）**牆上時間錨點（取代下面 v44 的錨點與記住的基準）**：實機在最新時 `seekEnd` 速度 0.00（停住），v44 以 `seekEnd` 換算的誤差隨倒轉量變大、微調補不了。改為：在最新（徽章「最新」）且播放中時，每秒取一個 `A = at − currentTime × 1000`（最多 `PANEL.WALL_ANCHOR_SAMPLES` = 60 個），`A` 取中位數；每次回到最新（從倒轉回來、或在最新時跳轉）重新量。倒轉時目標＝`A + currentTime × 1000 − 直播延遲 × 1000`，時間碼的影片時間＝`(timestampAbs − A) / 1000 + 直播延遲`；**完全不用 `seekEnd`**（DVR 範圍上限取 `seekEnd` 與目前播放位置較大者）。本頁沒量過 `A`（進入頁面時就不在最新）：不同步、清單不動、時間碼不可點，提示「請先點播放器的『直播』回到最新一次」；不沿用其他分頁或其他時間記下的值（`currentTime` 的起點每次載入可能不同）。連線狀態列出錨點樣本數與範圍；F-20 P10 記錄 `A` 是否穩定。
  - （v56，T6.6，審查十一 38.4）**直播離線（主播斷線）**：播放器「現場直播目前為離線狀態」時 `currentTime` 停住、徽章不是最新，v55 以前判為倒轉、面板停在斷線那一刻。離線畫面的元件**待實機確認**（dom-notes 2.12），先只用時間判斷：直播中、播放器沒回報暫停、沒有 seek，`currentTime` 超過 `PANEL.OFFLINE_STALL_MS` = 8 秒不前進 → 離線：
    - 模式 `tail`（自動捲到最新、沒有藍框與同步微調）、不取樣也不採用錨點，提示列顯示「主播連線中斷，顯示最新訊息」（既有的提示列，不遮蓋清單，10.1 原則 7）。
    - 之後前進超過 `PANEL.OFFLINE_RESUME_SEC` = 1.5 秒 → 恢復：清掉錨點，依下面的規則重新取得（穩定 3 秒、5 秒內被跳走作廢）。
    - 使用者暫停或跳轉不是離線，倒轉模式照舊。若實機離線時播放器回報暫停，這個判斷會失效，要改用離線畫面的元件。
    - F-20 P4 `live-offline`：`{ offline: true }`／`{ offline: false, ms }`。
    - （v59，審查十一 40.2 第 4 點、40.3）實機：面板剛建立（沿用舊的時間）與新頁面載入中（`currentTime` 0）都被判為離線，幾百毫秒後恢復。改為：本面板看到播放器**真的開始播放**（`currentTime > 0`、沒暫停、沒 seek，且比上一次回報前進）之後，才開始計算「8 秒不前進」。限制：面板建立時直播已經斷線 → 恢復播放前不顯示離線（顯示照舊）。
  - （v47，T5.6，審查十一 26.2）**錨點的有效條件與作廢**（`CORE.anchorStep`，取代上一條「在最新時每秒取樣即採用」）：
    1. 樣本只在「直播、播放中、徽章『最新』」**連續穩定 `PANEL.ANCHOR_STABLE_MS` = 3 秒、期間沒有任何 seek** 後才採用（這 3 秒的候選樣本一併採用，之後每秒加入）；任何 seek 都重新計時、丟掉候選。讀不到徽章（找不到／未顯示）時依延遲基準判斷「在最新」，但要穩定 `ANCHOR_URL_T_MS` = 10 秒。新的一段採用前沿用上一段的錨點。
    2. 採用後 `ANCHOR_GUARD_MS` = 5 秒內被 seek 到「非最新」→ **作廢**這批樣本，退回上一段的錨點；沒有上一段（本頁第一次）→ 錨點清空，重新顯示「請先點播放器的『直播』…」（即使先前按過 ✕）。實機圖6：網址 `&t=600s` 載入時播放器先短暫在最新、之後才跳到 t= 的位置，v46 在那幾秒取了樣本，把倒轉位置當成最新。
    3. **網址帶 `t=`**（或 `start=`、`#t=`；panel 的 clock 帶 `urlT: true`）或剛作廢過：第一個錨點要等使用者**從「非最新」點回最新**（點「直播」）後穩定 3 秒，或在最新穩定 10 秒才採用。
    4. 連線狀態顯示候選樣本數、作廢次數、「等點『直播』」；F-20 P10 另記事件（`live-seek`／`anchor-ok`／`anchor-void`，立即一筆）與 `anchorCand`、`anchorVoids`、`anchorStrict`、`urlT`、`seeks`。錨點採用或作廢時重新繪製可見列（時間碼可點與否改變）。
    5. AC：載入時先最新 → 2 秒後 seek 到 t=600（非最新）→ 不同步、沒有藍框、顯示提示。
    6. （v50，T6.1，審查十一 30.4）**窄視窗（單欄）**：實機在直播最新時出現同步微調與「請先點直播…」提示（一般版面同一場是 tail）。推測窄版面讀不到徽章，或版面切換時面板 iframe 重新載入、錨點遺失。
       - **在最新**的判斷（`CORE.atLiveEdge`）：徽章「最新」→ 最新；**讀不到徽章時不可直接當成倒轉**：本頁已知錨點 → 播放位置與 `(at − wallA)/1000` 差 < `PANEL.ANCHOR_EDGE_SEC` = 15 秒就是最新（徽章說「非最新」但與錨點只差 15 秒內也算，倒轉不到 15 秒等同在最新）；沒有錨點 → 延遲基準；連延遲都量不到（`seekable` 取不到）→ 當成在最新（跟隨到底）。
       - **錨點存在 top frame**：錨點採用或作廢時，面板送 `LIVE_ANCHOR { wallA }`（4.3）；`panel.js` 依影片記住，`VOD_TIME` 帶 `anchorA`。面板 iframe 重建後，本頁還沒有錨點時直接沿用（同一個播放器、同一部影片的媒體時間連續），之後在最新時照常重新取樣。P10 事件 `anchor-top`。
       - 實機確認：窄視窗時開 F-20 P10，看 `badge`（`missing`／`hidden`／`class`…）與 `anchor-top` 事件。
  - （v45）**同步微調的顯示**：內部仍存直播延遲（秒），畫面顯示「藍框提早 N 秒」（延遲為負）／「藍框延後 N 秒」（延遲為正）與說明「按 + 藍框往較新的訊息移動，按 − 往較舊移動」。儲存改用 `chrome.storage.local` 的 `liveSyncV2`（`{ byChannel, last }`；v44 的 `liveSync` 是在錯誤的錨點上校正的，不沿用）。只在**直播中**（不是待機室、未結束）且倒轉（sync）時顯示；待機室時播放器也可能回報 live，一律跟隨到底。
  - （v46，T5.5，審查十一第 23 節）**待機室判定**（`CORE.isWaitingRoom`）：場次還沒載入、等待開播確認（`startPending`）、沒有開播時間但有預定開播時間、或兩者都沒有但訊息全是 `pre`（頁面狀態提示不算）→ 待機室；已開播或已結束 → 不是。**不論播放器回報什麼**（待機室的播放器可能在播預告／倒數影片，`currentTime` 會走、徽章「非最新」，也可能回報 `live: false`）：一律跟隨到底，不同步、不量錨點、不依 VOD 排序、不顯示同步微調與同步提示、不顯示「回到播放位置」、不加 current 標記，時間碼不可點（`title`「待機室（還沒開播），不能跳轉」）。播放器時間比資料先到時，載入完成後依場次重新決定模式（v45 在場次未知時當成直播中，之後播放器不再回報就停在 sync）。
  - （v46，第 23 節）**同步提示的位置**：「請先點播放器的『直播』…」「此時間點之前沒有收錄…」是清單上方、版面內的一列（與 F-12 說明列相同），把清單往下推；文字完整、可換行；✕ 關閉後本頁不再顯示同一種提示（10.1 原則 7）。
  - （v46，審查十一 24.1）**判讀「目標 X → Y」**：連線狀態的 Y 是 X 之前最近的一則訊息時間；兩者的差只代表那段時間沒人留言，**不是同步誤差**。實測同步是否正確：直播畫面有主播的聊天疊加層時，比對疊加層最新一則與藍框；沒有疊加層時，用主播畫面上的時鐘或主播讀留言的時機。T5.4 實機（P10）：在最新期間 `A` 的變動 0.7 秒、倒轉 1／2／3 分鐘藍框與疊加層一致，同步微調 0 秒即可。
  - （v44，T5.3 (L)，v45 由上面取代）**倒轉時的目標時間**：以跳轉當下（與在最新時每次取樣）為錨點 `{ ct: currentTime, abs: playheadAbs }`，之後目標＝`abs + (currentTime − ct) × 1000 − 同步微調 × 1000`，只隨播放位置前進，不依賴 `seekEnd` 之後的變化（實機 `seekEnd − currentTime` 在最新時約 3,556 秒，`seekEnd` 不是真正的直播邊緣）。時間碼的影片時間同樣加上同步微調。
  - （v44）**同步微調**＝畫面落後真實時間的秒數（直播延遲）。播放器的直播延遲在隔離環境讀不到（「詳細統計資料」只在使用者打開時才有 DOM；播放器 API 是頁面 JS），所以由使用者校正：面板在直播倒轉時顯示「同步微調：畫面落後 N 秒」與 −10／−1／+1／+10（範圍 ±600），依頻道（handle 或頻道 id）存在 `chrome.storage.local` 的 `liveSync`（最多 200 個頻道）。沒校正過的頻道沿用最近一次校正的值；都沒有時為 `PANEL.LIVE_LATENCY_DEFAULT_SEC`（0）。藍框的訊息比畫面內容新 → 加；比畫面內容舊 → 減。
  - （v44）**進入頁面時已不在最新**（徽章「非最新」、本頁還沒量到基準）：沿用上次記住的基準（`liveSync.baseline`，最多每 30 秒寫一次），連線狀態標示「沿用上次」；使用者回到最新後改用本頁量到的值。
- （v44，T5.3 (K)）**VOD 同步的時間來源**：v1 的 offset 有 replay（YouTube 重播的影片時間，準確）與 live 收錄的估計值（到達時間 − 開播，含聊天延遲）兩種。已合併的訊息 offset 已改寫為 replay（F-14）；**只有 live 來源**的訊息以 `(timestampAbs − startedAt) / 1000 + 校正值` 參與同步與時間碼。校正值＝同場「live 與 replay 都收過」的訊息 `replay offset − (timestampAbs − startedAt) / 1000` 的中位數（差距超過 ±10 分鐘的略過，至少 5 筆）；沒有已合併的訊息時，以「同作者、同內容、各只出現一次」的 live／replay 配對（疑似各存一份）計算。校正值可達**數十秒**（實測 `G1Ov…` −78 秒、`Bm8X…` +1.7 秒），來自各場 `startedAt` 與影片 0 秒的落差（VOD 開頭被剪掉一段、meta 的開播時間不準等），屬正常。VOD 模式（v1）的清單**依同步時間排序**，同步點因此涵蓋所有訊息；其他版本維持原本的順序。（v45，審查十一 21.2）排序先依段：頁面狀態提示 → pre → live → post，段內各自依時間（live 依校正後的影片時間，pre／post 依 `timestampAbs`），分段標題各一次。後台（獨立分頁）看已結束場次也用同一規則；時間碼可否點擊兩邊一致：校正後的影片時間在 0～影片長度（面板用播放器回報的、後台用場次記錄的版本長度）之內才可點，不可點時 `title` 說明原因。**日期顯示**：時間碼的時刻不是今天就一律顯示月／日。（v46，T5.5，審查十一 24.7）**跨日分隔線**：相鄰兩則的 `timestampAbs` 跨越本機日期時，兩者之間插入日期分隔線「2026/11/19（四）」（`CORE.withPhaseDividers`，`{ kind: 'day' }`）。提示、待機室、直播中、結束後各段都適用（待機室常跨很多天）；與 phase 標題同時出現時先 phase 標題、再日期；段內第一則與前一段最後一則日期不同時也顯示；段內只在日期往後時插入（VOD 依影片時間排序時午夜前後的到達時間可能前後顛倒，不來回插入）；清單第一則前不加。跨多日只插入新日期一條。面板與後台都有；虛擬列表以估計高度 28px 起算、量測後快取（key `day:日期:序號`）；時間軸同步與分隔線無關（分隔線取前一則訊息的時間）。**點時間碼跳轉**後，藍框標在被點的那則，直到播放位置越過下一則或往回超過 5 秒。連線狀態列出校正值與已合併／疑似重複／只有 live 的筆數；SW Console `YTCAS_BG.sourceStats()` 列出已結束場次的來源統計（只有數字）。
  - （v51，T6.2，審查十一 32.3）**校正後 < 0 的訊息**（直播開頭、VOD 被剪掉的那段；實測 `G1Ov…` 校正值 −78 秒，開頭約 78 秒內的 live 訊息）：時間碼顯示「影片開頭之前」、不可點，`title` 說明「這段在 VOD 中被剪掉（校正後在影片開頭前約 m:ss）」；排在 live 段最前面、依原本順序（`sortForVod`）。v50 以 `fmtDur` 夾到 0，開頭一串「0:00」。面板與後台一致。
  - （v52，T6.3，審查十一 33.8.1，修正 v51 的副作用）「影片開頭之前」**只用於 `phase: live` 且校正後 < 0**。開播前（`pre`，待機室）的訊息照直播與後台的規則顯示「開播前 …」、不可點，`title`「開播前（待機室）的訊息，VOD 不含這段」；結束後（`post`）同理。VOD 清單依 phase 分段，開播前段在最前面、有「直播開始前（待機室）」標題。v51 以 offset < 0 判斷，開播前 56 分鐘的待機室訊息也被標成「影片開頭之前（被剪掉）」。
- （v41，T5 實作）**影片時間換算**：VOD（`live: false`）＝該版本的 offset（v1 為 `videoOffsetSec`，F-18）＋連結影片的 `offsetShift`；直播中（`live: true`）一律以 DVR 可回放範圍換算：`seekEnd − (VOD_TIME.at − timestampAbs) / 1000`，可點條件為落在 `[seekStart, seekEnd]` 內（一般直播與長期直播相同；長期直播的時間碼文字仍為當地時間）。直播中距離直播邊緣 `PANEL.LIVE_EDGE_SEC`（15 秒）以內維持一般「跟隨到底」、不加框；倒轉 DVR 超過 15 秒才依時間軸同步。目前訊息＝影片時間 ≤ 播放位置的最後一則，捲到可視範圍底部（距離 ≤ 1500px 平滑捲動，否則直接跳）。同步中使用者自己捲動 → 暫停同步，按鈕文字為「↓ 回到播放位置」（直播跟隨到底時仍為「↓ 恢復自動捲動」）；暫停期間目前訊息的框仍會更新。
- **長期直播備註**（v37，`docs/review-2026-11-16.md` 追加八 C，T4／T5／T7 設計時處理）：24 小時不間斷直播的 `startDate` 可能是數年前（實測 `startDate` 2023-05-07，播放器 DVR 只能回放約 17 小時），`videoOffsetSec` 以年計，功能上正確但直接顯示 offset 無意義。判斷：直播中且 `videoOffsetSec` 遠大於播放器可回放長度（`video.duration`，或 offset 超過 24 小時）即視為長期直播。處理：(a) 訊息時間碼改顯示**絕對時間**（當地時間 `HH:mm:ss`，跨日時加日期）；(b) 時間軸同步與 Click-to-Seek 以「DVR 可回放範圍」換算（offset − (直播經過秒數 − DVR 長度)），落在範圍外的訊息不可點擊；(c) 後台「覆蓋範圍」以絕對時間顯示。原始 `videoOffsetSec` 不改寫（F-14）。

### C. YouTube 頁面整合（`content.js`）

**F-09 單一精簡控制按鈕**（v2.6.0 已驗證可行；v24 依目前 YouTube 版面重新設計錨點）
- 文字「開啟優化面板」，開啟後變紅色「關閉優化面板」。不顯示大型說明橫幅。
- **多重錨點、依序嘗試**（v24）：目前 YouTube 版面已沒有聊天室下方的「隱藏聊天室」列，改為聊天室右上角 `✕` 與影片下方「聊天室／開啟面板」卡片。開關位置依狀態決定，所有位置都在聊天室區域或其原生卡片內（10.1 原則 6），選擇器全部寫在 `selectors.js`：

| 狀態 | 位置 | 說明 |
|---|---|---|
| 聊天室展開、優化面板**關閉** | **聊天室頂部列**（`chat.header` = `yt-live-chat-header-renderer`，chat frame 內），`⋮`（v25 實機確認：`yt-live-chat-button#live-chat-header-context-menu`）之前、同一父層；**不得**放進 `#view-selector`（v24 PoC 誤放於此）；小型圖示按鈕＋提示文字「開啟優化面板」 | 由 chat frame content script 注入；點擊後送 `TOGGLE_PANEL`（4.3）給 top frame 執行開啟 |
| 聊天室展開、優化面板**開啟** | **優化面板自己的頂部列**，紅色「關閉優化面板」 | 原生頂部列此時已被 clip 裁掉，看不到也點不到，開關必須在面板內 |
| 聊天室已關閉（`✕`） | 影片下方「聊天室／開啟面板」卡片（`top.chatTeaser`，判定規則見 `selectors.js`），「開啟面板」按鈕右側 | 點擊時先展開原生聊天室，再開啟優化面板（自動喚醒展開）。聊天室展開時原生「開啟面板」為停用但卡片仍在，此時注入按鈕仍可用，點擊直接開啟優化面板 |
| 舊版面（有 `top.showHideButton`） | 該列右側 | 相容用，YouTube A/B 測試仍可能出現 |
| 備援 | 擴充功能 popup 的開關、鍵盤快速鍵（可在 popup 關閉快速鍵） | 以上位置全部找不到時 `warnOnce()`，仍可從 popup 操作 |

- 每個錨點找不到時都要 `warnOnce()`，不得靜默失敗。
- 注入到原生頂部列或卡片的按鈕：樣式只能加在 `ytcas-` 前綴的元素上，**不得**改動原生元素的 class、樣式或版面；不得依賴 YouTube 版本化的樣式類別（如 `ytSpecButtonShapeNext*`、`ytVideoMetadataCarouselViewModel*`）做比對，只用標籤名稱與 id 定位。
- 卡片區（`#teaser-carousel`）會隨導航重建：以 `MutationObserver` 監看 `ytd-watch-metadata`，並在 `yt-navigate-finish` 後重新掛載。
- （v41，T5 實作）**T5 的裁切**：面板開啟時 `iframe#chatframe` 一律 `clip-path: inset(100% 0 0 0)`（6.2「無輸入區」），面板佔滿全高；直播中要留言需先關閉面板。依 `CHAT_INPUT_STATE` 動態露出原生底部互動區是 T6（v49 已實作，見 6.7：直播中面板開著也能直接留言）。聊天室頂部列的按鈕為 `⋮` 之前的圓形圖示按鈕（`#ytcas-header-btn`，提示文字即狀態），面板開啟時被面板蓋住；退讓時顯示停用樣式與「劇院模式下無法使用優化面板」／「聊天室太小，無法使用優化面板」。擴充功能斷線（關閉或重新載入）且沒有新實例接手時，舊實例移除面板，原生聊天室完全還原。
- **預設開啟（v24 已決，使用者 2026-11-15）**：進入有聊天室的影片頁（直播或有聊天重播的 VOD）時，優化面板**預設開啟**；**不記住**上次關閉狀態（使用者在某頁關閉只對該次頁面有效）；沒有聊天室的影片不顯示任何東西。
- （v67，T6-h，使用者 2026-12-14）**換頁防閃爍**：YouTube 換頁（含重新導向同一網址）時聊天室 iframe 會暫時高度 0 或換影片，面板被自動移除再掛回，按鈕曾短暫閃出「開啟優化面板」。換影片、面板被**非使用者**移除後 `PANEL.ENTRY_SETTLE_MS`（1.5 秒）內，影片下方卡片、舊版列與聊天室頂部列的按鈕**維持上一次顯示的狀態**；只擋「開著 → 沒開」，變成開著立即顯示；期滿依當時狀態重畫（面板真的沒回來才改成「開啟優化面板」）。使用者點按（含 `TOGGLE_PANEL`）立即解除，且依畫面上的狀態動作（畫面是「關閉優化面板」→ 關閉）。P4 記 `panel-entry-hold`。
- （v68）T6-h 實機（2026-12-14 17:40，重新載入擴充功能後）：(1) `kCu2` 重播 → 點相關影片進直播 `m_dh`（SPA 換頁），頁面 JS 每 50ms 記錄按鈕文字：`#ytcas-teaser-btn` 被移除約 0.08 秒後插回，插回時就是「關閉優化面板」，全程沒出現「開啟優化面板」；(2) 首頁 → 點進直播：首頁沒有按鈕，進入後出現即為「關閉優化面板」，之後被移除約 0.05 秒再插回，同樣沒閃；(3) 手動關閉／開啟：兩次都立即變字。未測：同網址重新導向（找不到不重整頁面就能觸發的方法）。

**F-10 直播中保留底部原生互動輸入區**（v2.6.0 未解決，本版重點，詳見第 6 節）

**F-12 自動切換「即時聊天室」**（v25 新增，使用者 2026-11-15 決定）
- 目的：YouTube 預設的「重點聊天室訊息」會過濾部分訊息；切到「即時聊天室」才能盡量保存完整訊息流（仍受 1.3 的限制）。
- （v30，`docs/review-2026-11-15-6.md` 3.1）**執行時機改為「開始收錄時」**：F-12 的目的是存檔完整，與面板是否開啟無關。chat frame（嵌入式、彈出式、重播）在 `CAPTURE_START` 允許收錄後執行一次（同一頁面只執行一次）；F-15 暫停中不執行。結果寫入「聊天室環境（診斷）」：`viewMode: 'top'|'live'|'unknown'`、`f12: 'switched'|'already'|'failed:<原因>'`。T3 擁有 F-12，T5 只負責面板上的說明文字。以下原寫的「開啟優化面板時」改讀為「開始收錄時」。
- 開啟優化面板時（含預設開啟），在 chat frame 檢查 `chat.viewSelector.items`（`#live-chat-view-selector-sub-menu tp-yt-paper-listbox#menu > a`）：若第 1 個 `a` 為 `aria-selected="true"`（重點），點擊第 2 個 `a` 切到「即時聊天室」。
- 是否需要先展開選單（點 `chat.viewSelector.trigger`）才能點擊：**待實測**；實作時先直接點，切換失敗（第 2 個仍非 `aria-selected="true"`）再改為「展開 → 點擊」，仍失敗則 `warnOnce` 並放棄，不重試迴圈。
- 不依賴選單文字（多語系），只依位置與 `aria-selected`。
- 關閉優化面板時**不**切回。使用者之後自行切回「重點」時，同一頁面不再自動切換。
- （v26）**VOD 重播同樣適用**：實機確認 `/live_chat_replay` 也有同樣的兩項選單（第 1 項預設選取）。劇院模式下面板退讓時，F-12 仍執行（擷取持續運作，見 6.4）。
- AC：（v30）開始收錄後 2 秒內頂部列顯示為「即時聊天室」（暫停收錄中不切換）；已是「即時聊天室」時不做任何操作；關閉面板後保持「即時聊天室」；使用者手動切回「重點」後，本頁不再被切換；VOD 重播頁若沒有此選單則不做任何事、不報錯（只 `warnOnce`）。

---

## 6. F-10 設計：clip-path 動態裁切（方案 A）

### 6.1 已知失敗路線（**禁止再嘗試**）

| 版本 | 做法 | 失敗原因 |
|---|---|---|
| v13～v16 | 把 `iframe#chatframe` 壓成 88px，再用 postMessage 撐高 | 原生 dropdown / product picker / buy flow 依賴約 560px 視窗定位；撐高有時間差留下空白；購買流程兩層文字重疊 |
| v16 | 對 `yt-live-chat-app` 加 `display:flex; justify-content:flex-end; height:100%` | 破壞 Polymer 渲染週期，矮高度時輸入框空白 |
| v17 | nativeChat 完整高度 + `pointer-events:none` 疊在面板上 | iframe 本身 `pointer-events:none` 後內部任何元素都無法點擊；`position:fixed` 讓購買視窗跑到頂部 |
| v18 | 568px 上下堆疊，chatframe 88px | `height:100% !important` 覆寫 + 容器過小觸發 `yt-live-chat-renderer` 響應式隱藏，輸入框不渲染 |

**共同教訓**：任何改變 chat frame 高度或 `yt-live-chat-app` 佈局的做法都會壞。

### 6.2 新設計原則
1. `ytd-live-chat-frame` 與 `iframe#chatframe` **維持 YouTube 原生尺寸與 CSS**，套件不改其 `height`、`display`；`position` 只允許設為 `relative`（`ytd-live-chat-frame` 作為面板定位容器、`iframe#chatframe` 為了 `z-index`）。
2. chat frame 內**只做**：以 `visibility: hidden` 隱藏 `#item-list`（訊息列表）與 `yt-live-chat-header-renderer`。不得對 `yt-live-chat-app`、`#contents`、`#chat-messages` 設 `height`/`display`。
   - （v50，T6.1，審查十一 30.2，**使用者選 A**）原生置頂列 `yt-live-chat-banner-manager` 也以 `visibility: hidden` 隱藏：置頂訊息只用面板的置頂卡（F-07），原生置頂列不可見 → 不算底部互動區，面板多出約 50～100px。投票卡（`#chat > #action-panel`）照樣露出（需要投票互動）。退讓、關閉面板時恢復。原生置頂列的「⋮」選單（檢舉等）需要時關閉面板操作。
   - 若 `visibility:hidden` 在實測中仍導致版面跳動，可退為 `opacity:0`；`display:none` 只能作為最後手段並需實測輸入框仍渲染。
3. **錨定在聊天室元素內部**（v23；取代 v22 以前「同一 `position: relative` 容器 + 座標計算」的寫法，該寫法在劇院模式錯位）：
   - 優化面板插入 **`ytd-live-chat-frame` 內**，作為 `iframe#chatframe` 的前一個兄弟；`position: absolute; inset: 0 0 auto 0; height: <iframe 高度>`，`z-index: 10`（下層）。YouTube 搬移聊天室（劇院模式、窄版面）時面板自然跟著走，**不得**用 `getBoundingClientRect()` 換算座標或 `setInterval` 輪詢重排。
   - `ytd-live-chat-frame` 設 `position: relative`；`iframe#chatframe` 設 `position: relative; z-index: 20`（上層），**`clip-path` 套在 `iframe#chatframe` 本身**（T1 步驟 8 實測與套在外層效果相同）。舊版面 iframe 下方的「隱藏聊天室」列不在 iframe 內，自然維持可見；F-09 開關位置見 5.C（v24 多重錨點）。
   - 面板高度以 `ResizeObserver` 監看 iframe；以 `MutationObserver` 監看 `ytd-live-chat-frame` 的 childList，YouTube 重新渲染移除面板時重新插入。
   - （v42，T5.1，審查十一 13.1 (D)）`position: relative`、`z-index`、`clip-path` **只在未退讓時**套用；退讓（劇院模式、太矮）時 `ytd-live-chat-frame`／`iframe#chatframe` 上不得留下任何套件的定位樣式（v41 在退讓時仍保留 `position: relative !important`，窄視窗劇院模式下影片縮到左上、聊天室框偏出視窗）。
4. **裁切狀態**（由 top frame 依 `CHAT_INPUT_STATE` 與 top frame 彈窗偵測設定在 `iframe#chatframe` 上；座標皆相對 iframe）：

| 狀態 | 條件 | clip-path（套在 `iframe#chatframe`） |
|---|---|---|
| 收起（平常） | `hasInput && !popupOpen && !topPopupOpen && !collapsed` | `inset(calc(100% - ${bottomZoneHeight}px) 0 0 0)`；`bottomZoneHeight` 一律動態量測（6.3），**不得**使用常數；套用前 clamp 在 `[0, iframe 高度]` |
| 聊天室摺疊／退讓（v24；v26 補充） | `collapsed`：`iframe#chatframe` 高度 < 閾值（PoC 暫定 200px，T6 定案，寫入 `constants.js`），或 `bottomZoneHeight` ≥ iframe 高度，或**面板剩餘高度 < 80px**（v26）。**劇院模式（`ytd-watch-flexy[theater]`）一律符合**：聊天室固定為 402×152 小框，與視窗大小無關 | **移除 `clip-path`、隱藏優化面板**，完全不干擾原生聊天室；條件解除後自動回到對應狀態。開關按鈕顯示低調的停用狀態（10.4）。**訊息擷取（F-02）、DOM 修剪（F-01）、F-12 不受影響，持續運作** |

   - **面板最小高度**（v26）：面板剩餘高度（iframe 高度 − `bottomZoneHeight`）≥ 160px 為正常；介於 80～160px（例如矮視窗＋投票卡）時**仍完整露出原生互動區**，面板縮到剩餘空間（頂部工具區可收合以保留訊息列表）；< 80px 視同摺疊退讓。
| 彈窗展開 | `popupOpen`（chat frame 內） | `inset(${max(0, popupTop - 8)}px 0 0 0)`（只露出彈窗以下，彈窗自然向上長出覆蓋面板，不露出上方空白）。**v50（30.1）**：頂端取 `min(popupTop, iframe 高度 − bottomZoneHeight) − 8`，也就是彈窗與底部互動區所有元素的最上方；輸入列必須露出 |
| top frame 付款視窗（v23 定案） | `topPopupOpen`（top frame 偵測到頁面層付款視窗，6.3） | 頁面層付款視窗本身不受 clip-path 影響。付款流程中 chat frame 內的 `yt-live-chat-message-buy-flow-renderer` 仍為開啟，clip 本已維持「解除」；**頁面層視窗開啟期間 clip 維持解除（沿用前一個彈窗狀態），chat frame 與頁面層兩邊都關閉後才回到「收起」**，避免流程中途閃回 |
| 無輸入區 | `!hasInput`（VOD 重播、未登入、聊天室關閉、僅會員可留言而非會員…） | `inset(100% 0 0 0)`，面板佔滿全高 |
| 優化面板關閉 | 使用者關閉面板 | 移除 `clip-path` 與所有套件樣式，完全還原 |

   - `clip-path` 裁掉的區域在 Chrome 的 hit-testing 中不接收滑鼠事件，點擊/滾輪會落到下層面板；這是本設計成立的關鍵，**第一個任務必須先做 PoC 驗證**（第 8 節 T1）。
   - 切換加 `transition: clip-path 120ms ease-out`（可在 `prefers-reduced-motion` 時關閉）。
5. 優化面板底部需預留 `padding-bottom = bottomZoneHeight`，避免最後幾則訊息被原生底部互動區蓋住；「↓ 恢復自動捲動」按鈕也要在此高度之上。

### 6.3 chat frame 端：輸入區與彈窗偵測
- **底部互動區高度 `bottomZoneHeight`**（v24，取代 v23 的 `inputHeight`）：
  - 目前 YouTube 版面在訊息列表與輸入列之間，還會出現**置頂訊息列**、**投票／問答卡**、（可能）會員里程碑橫幅等「底部錨定」元素。它們都屬於原生互動區，**都必須露出**，否則被裁掉後使用者看不到也點不到。
  - 定義：`bottomZoneHeight` = iframe 底邊 − 所有**可見**底部錨定元素中**最高者的頂端**（即 `innerHeight − min(rect.top)`）。
  - 實測依據（v23 PoC 補測，2026-11-14）：`#input-panel` 只有 56px，但上方另有置頂訊息列，合計約 114px 才剛好（前次 58px／84px 差異也來自此）；有投票卡時超過 240px。只量 `#input-panel` 不夠。
  - **v25 定案：白名單量測**（實機結構見 `docs/youtube-dom-notes.md` 2.1；v24 的「底部 400px 內任何元素」近似法在實機把全高透明覆蓋層 `ytls-widget-overlay-manager` 算進去，得到 545px 的錯誤值）：
    - `chat.bottomZone`（白名單，依畫面由上而下）：`yt-live-chat-banner-manager`（置頂列）、`#panel-pages`、`#input-panel`。
    - `chat.bottomZoneOverlay` = `ytls-widget-overlay-manager`（YouTube 原生，蓋在訊息列表上；投票卡推測掛在此）：**容器本身不計**，只計其可見子元素。
    - `chat.bottomZoneExclude`：`#item-list`、`yt-live-chat-header-renderer`、`yt-live-chat-ticker-renderer`、`ytls-widget-overlay-manager` 本身。
    - `bottomZoneHeight` = iframe 高度 − min(白名單可見元素 `top`, 覆蓋層可見子元素 `top`)。實機 iframe 594px 時為 594 − 485 = 109px（與使用者手動調整的 114px 相符）。
    - **v26：投票卡在 `div#action-panel`**（`#chat` 的直接子元素，不在覆蓋層內；實機 top 355／高 182）→ 白名單加入 **`#chat > #action-panel`**（可見且高度 > 0 才計），排在最前。實機無置頂列＋投票卡時 `bottomZoneHeight` = 594 − 355 = 239px。其內部是否為 `yt-live-chat-action-panel-renderer`／`yt-live-chat-poll-renderer` 待實機確認。
    - **合理性檢查**（v26 調整）：
      - 覆蓋層子元素等**非白名單來源**：結果 > iframe 高度 × 0.6 → 不採計，並在 console 記錄一次。
      - **白名單元素不套用 60% 規則**（投票卡本來就可能很高），一律完整露出；面板剩餘高度依 6.2「面板最小高度」處理。
      - 量測值對應的 iframe 高度與目前不同（搬移、重載、縮放途中）→ 視為過期，等待重新量測，期間不套用舊值。
      - 全部量不到時，退回「`#input-panel` 頂端到 iframe 底邊」的後備算法。
    - VOD 重播（v26 實機）：`#input-panel` 與置頂列存在但高度 0 → `bottomZoneHeight = 0`，面板佔滿全高（等同 6.2「無輸入區」）。
  - 以 `ResizeObserver` 監看各候選元素與其父容器，另以 `MutationObserver` 監看候選元素的出現／消失。
  - **一律動態量測，不得使用常數**；`constants.js` 不得出現 84 之類的預設裁切值（PoC 除外）。量測不到時視同 `!hasInput`。
- 彈窗偵測（選擇器放 `selectors.js`，以 `MutationObserver` 監聽屬性/子樹 + 每 500ms 保底輪詢；v25 依實機結構定案，見 `docs/youtube-dom-notes.md` 2.5）：
  - 表符按鈕：`#emoji-picker-button` ＞ `yt-live-chat-icon-toggle-button-renderer#emoji`；表符選單：`yt-emoji-picker-renderer`
  - `$` 按鈕：`yt-live-chat-icon-toggle-button-renderer#product-picker`；`$` 選單：`tp-yt-iron-pages#pickers > yt-live-chat-product-picker-panel-view-model#product-picker`。**`$` 選單長在 `#input-panel` 內**，展開時 `#input-panel` 高度本身會變，`bottomZoneHeight` 會自然涵蓋；關閉時該元素是否仍「可見」待實機確認（若仍可見，不得列為 `popupOpen` 條件）
  - 購買流程：`yt-live-chat-message-buy-flow-renderer`
  - 其他：任何「可見」的 `tp-yt-iron-dropdown`、`tp-yt-paper-dialog`
  - 「可見」定義：`getBoundingClientRect().height > 0` 且計算樣式非 `display:none`/`visibility:hidden`。
  - `popupTop` = 所有可見彈窗 `rect.top` 最小值。
- **top frame 彈窗偵測**（v22）：部分 `$` 付款確認視窗開在整頁中央（top frame），不在 chat frame 內。top frame 偵測可見的頁面層付款視窗（選擇器放 `selectors.js` 的 `top.popups`），結果為 `topPopupOpen`，與 chat frame 回報的 `popupOpen` 一起參與 6.2 狀態表。v23：實測「完成購買程序」視窗**不在** `ytd-popup-container` 內。
  - **v24 定案**（使用者於付款視窗開啟中、top frame 執行診斷取得）：路徑 `body > div#buyFlowDivId > div#:0.contentEl > iframe#buyFlowDivIdIframe`，iframe 網域 `payments.youtube.com`（跨來源，**不讀取、不注入**），直接掛在 `body` 下，不在 `ytd-app`、也不在 `ytd-popup-container` 內。
  - `top.popups` 為明確清單：`#buyFlowDivId`（主，`position:fixed` 對話框，實測 600×642）、`iframe#buyFlowDivIdIframe`；另有全頁遮罩 `body > .modal-dialog-bg`（`position:absolute`，輔助判斷）；`ytd-popup-container` 內的 `tp-yt-paper-dialog`、`yt-dialog-view-model` 保留作其他對話框備援。`b3-modal-dialog*` 等 class 只能作次要比對，不可單獨依賴。**不得**使用 `#:0.contentEl`（動態 id），**不得**使用 `ytd-popup-container > *` 這類萬用規則。v23 PoC 補測已能偵測到「頁面浮層：div#buyFlowDivId」。
  - 偵測以明確選擇器為主；`position: fixed` 大型浮層掃描只作輔助（`#buyFlowDivId` 不保證是 fixed）。
  - 可見判定同上（rect 寬高 > 0、非 `display:none`／`visibility:hidden`；關閉後元素可能仍留在 DOM）。
  - 監看：`MutationObserver` 監看 `body` 的 childList，以及 `#buyFlowDivId` 的 `style`／`class`／`hidden`／`aria-hidden`；另加 500ms 保底輪詢。
  - 診斷指令（只輸出 iframe 網域、id、class、大小、父元素路徑，不讀文字）保存在 `docs/poc-clip-path.md` 附錄，YouTube 改版時重跑。
- 狀態有變化才送 `CHAT_INPUT_STATE`（相同狀態 debounce 50ms 合併），避免洗訊息。
- 購買流程進入第二步時，原生會自行處理層級；套件**不得**再對 dropdown 加任何 `display`/`z-index` 覆寫（v18 重疊問題來自混合覆寫）。

### 6.4 top frame 端
- 只信任來自 `iframe#chatframe.contentWindow` 的訊息（比對 `event.source`）。
- 收到狀態 → 更新 `iframe#chatframe` 的 CSS 變數 `--ytcas-clip`（v23：clip 套在 iframe 本身）；樣式寫在一個注入的 `<style id="ytcas-style">`，關閉面板時整個移除。
- 面板錨定在 `ytd-live-chat-frame` 內部（6.2 第 3 點），劇院模式、全螢幕、視窗縮放時不需重算座標；`yt-navigate-finish` 時確認面板仍在、狀態重新同步。
- **劇院模式與窄版面**（v24）：v23 PoC 補測顯示，劇院模式與窄版面下原生聊天室本身被 YouTube 縮成約 150px，面板只剩頂部列、原生訊息蓋住面板（`inset(calc(100% - 114px) …)` 在矮 iframe 上等同無效）。要求：
  - 露出值 clamp 在 `[0, iframe 高度]`；符合 6.2「聊天室摺疊」條件時解除 clip、隱藏面板，不干擾原生聊天室。
  - 以 `MutationObserver` 監看 `ytd-live-chat-frame` 的屬性（`collapsed`、`theater`、`class` 等）與子元素，以及 `ytd-watch-flexy` 的屬性與聊天室被搬到其他容器（如 `#panels-full-bleed-container`）；變化時重新計算面板高度、clip 與摺疊狀態。`ytd-watch-flexy` 的子樹只看 childList，不看子樹屬性（避免播放進度等頻繁變化）。
  - **v25 實機確認的版面狀態**（`docs/youtube-dom-notes.md` 1.1，Chrome 157）：

| 版面 | 判斷依據（`selectors.js` 的 `top.layout`） | `ytd-live-chat-frame` 父鏈 | 聊天室框尺寸 | 套件行為 |
|---|---|---|---|---|
| 雙欄（預設） | `ytd-watch-flexy[is-two-columns_]`（無 `theater`） | `div#chat-container < div#secondary-inner` | 339×596；寬視窗 362×596 | 正常 |
| 單欄（視窗窄，非劇院） | `ytd-watch-flexy[is-single-column]`（無 `theater`） | `div#chat-container < div#below < div#primary-inner < div#primary < div#columns` | 427×596～453×596（全高，在影片下方） | 正常（v26 實機確認） |
| 劇院模式 | `ytd-watch-flexy[theater]`、`ytd-live-chat-frame[theater-watch-while]` | `div#chat-container < div#columns` | **402×152**（1250px 與 2560px 寬視窗皆同；劇院模式可同時帶 `is-single-column` 或 `is-two-columns_`） | **一律退讓**（6.2） |

  - 屬性只作輔助與診斷；是否摺疊仍以 iframe 實際高度判斷（6.2），不依賴屬性名稱。
  - **劇院模式的說明**（v26）：152px 小框內，聊天室內容仍以約 320px 排版（置頂列 top 211、輸入列 top 263，都在可視範圍外）。也就是 **YouTube 自己就把輸入列擠出畫面**，套件退讓是正確行為，不嘗試在小框內顯示面板。
  - **iframe 搬移會重新載入**（v26）：版面切換時 `ytd-live-chat-frame` 被搬到其他容器，`iframe#chatframe` 會重新載入，chat frame 的 content script 重跑，舊的量測與狀態全部失效。必須有**重新初始化流程**：
    - 觸發條件：iframe 的 `load` 事件、`ytd-live-chat-frame` 的父元素改變、iframe 元素被替換、面板不在聊天室內。
    - 動作：重置量測狀態 → 重綁 `ResizeObserver`／`MutationObserver` → 重新向 chat frame 握手取得狀態 → 重新套用 clip；每次都記錄原因（console）。chat frame 端重載後也要主動回報一次狀態，並重新開始擷取（以 `id` 去重，不重複寫入）。
    - **看門狗**：面板開啟期間每 1 秒檢查上述條件與摺疊條件，條件解除即恢復（v24.1 補測曾出現一次「劇院模式切回後未恢復」，再測又正常，原因未定，以看門狗保底）。暫停與恢復都記錄版面資訊，方便追查。
- **頁面層付款視窗**（v24 定案）：「完成購買程序」視窗為 `body` 直接子元素 `div#buyFlowDivId`（內含跨來源 `iframe#buyFlowDivIdIframe`），選擇器與監看方式見 6.3。偵測結果以 `topPopupOpen` 參與 6.2 狀態表。

### 6.5 F-10 驗收條件
1. 直播中開啟優化面板：上方顯示面板、底部只露出原生單行輸入框，無空白白框。
2. 可正常輸入並送出文字；Enter 送出後輸入框高度回復。
3. 點表符按鈕：選單從底部向上展開覆蓋面板，可選取會員表符並送出；關閉後回到單行。
4. 點 `$`：超級留言、超級貼圖、會員里程碑三種流程皆可走到付款確認頁（不需實際付款），**無文字重疊、無裁切、無跑到頂部**。
5. 面板區域（被裁切的上半部）可正常捲動、點擊時間碼、點使用者名稱篩選。
6. VOD 重播：無輸入區，面板全高。
7. 關閉優化面板：原生聊天室 100% 還原（含訊息列表重新顯示）。
8. 劇院模式切換、視窗寬度縮放後行為一致。
9. F-01～F-09 全數回歸測試通過。
10. （v24）在目前版面（聊天室右上角 `✕`、無「隱藏聊天室」列）與舊版面下，F-09 開關都看得到並可操作；聊天室關閉時從影片下方卡片開啟，會先展開聊天室再開啟優化面板。
11. （v24）進入有聊天室的影片頁時優化面板預設開啟；在該頁關閉後，換頁或重新整理會再次預設開啟（不記住關閉狀態）；沒有聊天室的影片頁不出現任何套件元素。
12. （v24；v50 依使用者選 A 修改）有投票卡時，底部互動區完整露出（不切到投票卡或輸入列，也不多露訊息列表）；**置頂訊息以面板置頂卡呈現**（原生置頂列不露出），置頂卡可展開看完整內容、卡內連結可點。
13. （v24）劇院模式與窄版面下，面板可用或自動退讓（聊天室摺疊時解除 clip、隱藏面板），且原生聊天室不受影響。
14. （v26）劇院模式下面板退讓期間，**仍持續存檔（F-02）與修剪（F-01）**；切回一般版面後面板自動恢復，退讓期間的訊息都在存檔內、沒有重複。

### 6.7 T6 實作（v49，2026-11-22）
- **chat frame**（`src/chat-input.js`，只在嵌入式 chat frame 啟動；彈出式聊天室沒有面板）：
  - 量測沿用 T1 PoC v3.1：白名單（`chat.bottomZone`）＋覆蓋層可見子元素（> iframe 高度 × `PANEL.OVERLAY_MAX_RATIO` = 0.6 不採計，白名單不受此限）；都量不到 → `#input-panel` 頂端；仍沒有 → 0。`hasInput` = `#input-panel` 可見且 `bottomZoneHeight` > 0（VOD 重播兩者為 0）。
  - 彈窗：`chat.popups` 中可見者（`popupTop` 取最上方）。**`$` 選單（`productPicker`）不列為彈窗**：它長在 `#input-panel` 內，展開時已涵蓋在 `bottomZoneHeight`（關閉時元素是否仍「可見」待實機確認，6.3）。頂部列內的下拉選單不算（F-12 自動切換時會短暫展開，且頂部列在 clip 外）。
  - 觸發：`ResizeObserver`（白名單元素與其父層、文件本身）、`resize`、點擊與按鍵後（50ms 與 300ms 各量一次）、`PANEL.INPUT_POLL_MS` = 500ms 保底輪詢；`PANEL.INPUT_DEBOUNCE_MS` = 50ms 合併；**只在狀態改變時送**；`CHAT_INPUT_REQUEST` 強制重送。
  - 收到 `PANEL_STATE { on: true, paused: false }` → 注入 `<style id="ytcas-chat-hide">`：`#item-list`、`yt-live-chat-header-renderer` `visibility: hidden`（6.2 第 2 點；彈窗展開時 `popupTop − 8` 的空隙不露出原生訊息）；退讓、關閉、套件停止 → 移除。
- **top frame**（`src/panel.js`）：
  - `clipState`（純函式）依 6.2 狀態表：`input`＝`inset(calc(100% - bottomZoneHeight px) 0 0 0)`（clamp 在 iframe 高度內）、`popup`＝`inset(max(0, popupTop − 8)px 0 0 0)`、`none`（無輸入區）＝`inset(100% 0 0 0)`；還沒收到量測（`unknown`）或量測時的 `vh` 與 iframe 高度相差 > `PANEL.INPUT_STALE_PX` = 2（`stale`）→ 面板全高、不套用舊值；**頁面層付款視窗開啟中沿用前一個狀態**（兩邊都關閉才回到收起）。
  - 面板剩餘高度（iframe 高度 − `bottomZoneHeight`）< `PANEL.PANEL_MIN_REMAIN_PX` = 80 → 退讓（`small`）；彈窗展開中、量測過期時不判斷。`COLLAPSE_MIN_H` 定案 200（劇院模式小框 152）。
  - 頁面層付款視窗：`top.pagePopups`（`#buyFlowDivId` 等）可見，或 `ytd-popup-container` 內的 `top.popups` 可見；`body` 的 childList `MutationObserver`＋`PANEL.TOP_POPUP_POLL_MS` = 500ms 輪詢（面板開啟時才監看）。
  - 面板開啟、iframe 重新載入時送 `CHAT_INPUT_REQUEST`；iframe 重新載入時舊量測作廢（面板全高，等新的 chat frame 回報）。
  - `PANEL_INSET { bottom }` 告訴面板底部留白（退讓時 0）；面板以 `padding-bottom` 讓清單與「↓ 恢復自動捲動」在原生互動區之上。
  - clip 狀態改變記一筆 `clip`（`onLog`；mode、是否沿用、原因）。
- **未實機驗證**：表符選單、購買流程、投票卡的實際位置與「可見」判定；`$` 選單關閉後的狀態；clip 切換時的閃爍。依 6.5 AC 1～8、12～14 實測。

### 6.8 T6.1 修正（v50，2026-11-22，審查十一第 30 節實測）
- **`$` 流程（30.3）**：實機點 `$` 後面板變全高、`$` 選單與輸入列都看不到（AC 4 失敗）。v49 的 `hasInput` 要求 `#input-panel` 可見；推測 YouTube 點 `$` 後隱藏 `#input-panel`、改在 `#panel-pages` 顯示 `$` 頁面（待實機確認，dom-notes 2.5b）。
  - 規則：`chat.interactiveZone`（`#panel-pages`、`$` 選單、聊天室內的購買流程）**任一可見且高度 ≥ `PANEL.ZONE_MIN_PX` = 8**，就算底部互動區（取頂端）並視為 `hasInput`，**不可退回全高**。VOD 的 `#panel-pages` 只有 1px，仍是「無輸入區」。
  - `purchase`（`CHAT_INPUT_STATE` 新欄位）：`$` 選單或購買流程可見，或 `#input-panel` 不見了而 `#panel-pages` 還在 → `$` 流程進行中，面板剩餘高度不足時**不退讓**（`remainTooSmall` 不判斷）。
  - 轉到頁面層付款視窗（`#buyFlowDivId`）時沿用前一個狀態（v49 已有）；chat frame 這時回報什麼（量不到、無輸入區、回到一般）都不會閃回全高。
  - F-20 P7 `zone-structure`：`$` 流程或彈窗開著（以及剛關上那一次）且結構改變時記一筆，每頁最多 `PANEL.ZONE_LOG_MAX` = 40 筆：`#panel-pages` 與其直接子元素、`#input-panel`、輸入列 `#top`、`#pickers` 的子元素、表符選單、購買流程、置頂列、投票卡的**標籤、靜態 id、可見與否、高度、頂端**，以及當時的量測結果；沒有文字。
  - （v51，T6.2，審查十一 32.1）**實機結構已驗證**（dom-notes 2.5b）：點 `$` 後 `#input-panel` 不可見、`#panel-pages` 1px、`$` 選單本身可見；之後 `#panel-pages` 切到 `#loading`、`#buy-flow`（超級留言）、`#super-sticker-buy-flow`、`#sponsorships-gift-buy-flow`。`zone-structure` 的 role 改為 `panel-pages-child`／`pickers-child`（v50 的 `panel-pages>` 含「>」，被 background 的消毒規則換成 `[removed]`）；投票卡出現也記一筆（`reason: action-panel`，含 `#action-panel` 內兩層的元件標籤，32.6）。`tools/diag-report.js` 為 `zone-structure`、`own-replace`、`ts-format` 加專用表格。
- **投票卡（v52，T6.3，審查十一 33.2、33.8.4）**：另一種投票卡在本套件環境下被裁切（面板開啟時看不到；面板關閉與彈出視窗只剩第一個選項），無痕視窗完整顯示；P7 沒有 `#action-panel` 的記錄。**結構未取得前不猜選擇器**，只補記錄：
  - F-20 P7 `poll-structure`（`chat-input.js` `watchPolls`，嵌入式與彈出視窗都記，只在 P7 記錄中運作）：聊天室文件中標籤或 id 含 `poll`／`action-panel` 的元素出現、大小改變時記一筆——祖先鏈（標籤＋靜態 id，到 `yt-live-chat-app`）、位置高度、computed `visibility`／`overflow`／`max-height`／`clip-path`、祖先是否有本套件的屬性、是否在面板隱藏範圍內（`underHidden`）、是否在 `#items` 內（`inItems`）；不記文字；每頁最多 20 筆。
  - 結構確認後的修正方向：在列表範圍內 → 隱藏樣式改為「列表 `visibility: hidden`、投票卡 `visibility: visible`」並算進露出區域；面板關閉與彈出視窗時本套件樣式不得影響它。另一個可能是 F-12 切到「即時聊天室」後 YouTube 本身以收合狀態顯示（dom-notes 2.11）。
  - 確認：`chat-input.js` 只在嵌入式聊天室啟動（彈出視窗不啟動），隱藏樣式只在面板開啟且未退讓時存在；擷取引擎只處理 `#items` 的直接子節點。
  - （v53，T6.3.1，審查十一 34 第 3 點）面板開啟時「完全看不到」很可能是原生列表的 `visibility: hidden` 連它一起隱藏。修正**已備妥、未啟用**：`selectors.js` 的 `chat.pollCard`（留空＝不啟用）。填入後，隱藏樣式多一條「`pollCard { visibility: visible }`」，量測時 `pollCard` 算進底部互動區（白名單）。`poll-structure` 確認位置（在列表範圍內、不在 `#items` 內）後只需填入元件標籤，不必再多一輪。
  - （v54，T6.4，審查十一 35.1，**已驗證**，dom-notes 2.11）投票卡是**置頂列裡的一種橫幅**：`yt-live-chat-banner-manager > div#visible-banners > yt-live-chat-banner-renderer > … > yt-live-chat-banner-poll-renderer`。30.2 選 A 把置頂列整體隱藏，投票卡跟著被藏起來；「只剩一列」是 YouTube 自己的收合狀態（`banner-renderer` 高 40、`overflow: hidden`，點開可展開），本套件沒有影響它。
    - `chat.pollCard` ＝ `yt-live-chat-banner-poll-renderer`；`chat.pollBanner` ＝ `yt-live-chat-banner-renderer:has(yt-live-chat-banner-poll-renderer)`（Chrome 105+）。
    - 面板開啟時：置頂列整體 `visibility: hidden`，**含投票的那個 `banner-renderer` 設 `visible`**。同一層的置頂訊息、降落橫幅維持隱藏（30.2 選 A）。
    - 投票橫幅（含收合時 40px 的外框）算進底部互動區（白名單）。ResizeObserver 直接監看它，收合與展開時立即重新量測、更新裁切。矮視窗依 6.2 的 80～160px 規則。
    - `#chat > #action-panel` 那種投票卡維持原白名單。P7 `zone-structure` 在投票橫幅露出時也記（`reason: poll-banner`、role `poll-banner`）。
  - （v55，T6.5，審查十一 37.1，已驗證，dom-notes 2.11）**已知三種位置**：(1) 置頂列＋`yt-live-chat-banner-poll-renderer`；(2) 置頂列＋`yt-live-chat-poll-renderer`（收合）；(3) `#chat > #action-panel > yt-live-chat-action-panel-renderer > yt-live-chat-poll-renderer`（展開，renderer 同時有 `has-action-panel-renderer`）。
    - `chat.pollBanner` 改為 `yt-live-chat-banner-renderer:has(yt-live-chat-banner-poll-renderer, yt-live-chat-poll-renderer)`。
    - 實機 14:21:47 的量測沒有 `#action-panel`：那時它已回到 0／0、屬性也拿掉，量測沒有算錯（202px 只存在約 1 秒，當時面板關著）。
    - 投票在置頂列與 `#action-panel` 之間搬動：MutationObserver 監看 `chat.pollHosts`（`#action-panel`、置頂列）的子節點與 renderer 的 `has-action-panel-renderer`，變化時重新綁定 ResizeObserver 並立即重新量測（不等 500ms 輪詢）。
  - （v56，T6.6，審查十一 38.1、38.2）**點開後面板沒讓出空間**：無痕視窗可以點開並維持展開；本套件環境點開時沒有出現 `has-action-panel-renderer`，推測投票在置頂列裡**原地展開**（待實機確認，dom-notes 2.11）。
    - 量測：置頂列裡的投票（`chat.pollInBanner`）取元素本身與其可見子孫（6 層、80 個）的**聯集**，以最上方的頂端為準，含往上長、超出外層 `banner-renderer`（收合時 40px、`overflow: hidden`）的部分。
    - ResizeObserver 也監看投票元素與 `#collapse-container`（`chat.pollCollapse`）；MutationObserver 監看投票元素的屬性與 class（含子孫）。
    - F-20 P7 `poll-structure`：`expand`／`collapse`／`move` 另有 10 筆額度（v55 的 20 筆常在載入時被 `found` 用完），記外層、內層、`#collapse-container` 的高度與頂端、投票元素的屬性名稱與 class 數；不記值與文字。diag-report 另列一表。
      - （v60，審查十一 42.3）實機：一次展開動畫的逐格變化就用完 10 筆額度、收合沒有紀錄。改為一段連續變化只記兩筆：`phase: 'start'`（變化開始）與 `phase: 'end'`（`TOGGLE_SETTLE_MS` = 300ms 內不再變化）；`why` 以變化前的穩定值判斷。停止的判斷除了計時器，每 3 秒的 `scan` 也會檢查；`scan` 也比對已找到元素的大小（`resize`，不依賴 ResizeObserver）。**原地展開已驗證**（2026-12-11，dom-notes 2.11）：展開 142px、`bottomZoneHeight 203`，收合回到 101。
- **表符選單（30.1）**：實機選單出現在底部，輸入列（打字的那一列與表符按鈕）不見了，看不到選了什麼、也無法再按表符按鈕關閉。推測選單長在輸入列**下方**、輸入列被往上推，v49 的 `popup` 只取 `popupTop − 8`，輸入列落在裁切範圍外。
  - 規則：`popup` 的裁切頂端＝`min(popupTop, iframe 高度 − bottomZoneHeight) − PANEL.POPUP_GAP_PX`。`bottomZoneHeight` 本來就取底部互動區所有白名單元素的最上方，所以等於「彈窗與底部互動區所有元素的最上方 − 8」。選單在輸入列上方或下方都完整露出輸入列。
  - 上下關係待實機確認（dom-notes 2.5c）：P7 `zone-structure` 在表符選單開關時記錄選單、輸入列 `#top`、`#input-panel`、`#panel-pages` 的頂端與高度。（v51：**已驗證**，選單在 `#input-panel` 內、輸入列之下，`#input-panel` 56 → 252px。）
- **置頂（30.2，使用者 2026-11-22 12:37 選 A）**：實機面板頂部有置頂卡、底部又露出原生置頂列，同一則出現兩次。
  - chat frame 的隱藏樣式加上 `chat.bannerContainer`（6.2 第 2 點），面板開啟且未退讓時原生置頂列不可見，`bottomZoneHeight` 不含它（隱藏後重新量測回報）。
  - 面板置頂卡（F-07）：展開時完整內容換行、長網址折行（`overflow-wrap: anywhere`），很長時卡片內捲動（最高 40vh）；**卡內的連結與頭像連結照常開啟，不切換展開／收合**（滑鼠與 Enter）。
  - 置頂列也放降落橫幅（`banner-redirect`）：一併不露出；降落事件照常收錄，顯示在面板的降落分類（F-05）。

### 6.6 備案：方案 B（僅在方案 A 的 T1 PoC 失敗時啟動）
- 原生 chat frame 完全隱藏（仍保留在 DOM 以持續擷取）。
- 面板底部自建輸入框 + 會員表符選擇器（表符清單由 chat frame 解析原生 emoji picker 資料取得）。
- 送出：在 chat frame 環境攔截/重放 `youtubei/v1/live_chat/send_message` 所需參數（`params`、`clientMessageId`、`richMessage`）。
- `$` 按鈕：暫時解除隱藏並顯示原生 chat frame 完成金流，結束後再隱藏。
- 啟動前需先在 PR 說明中記錄方案 A 失敗證據（截圖、Chrome 版本）。

---

## 7. 非功能需求

| 類別 | 要求 |
|---|---|
| 記憶體 | 直播 2 小時、每分鐘 500+ 則訊息，分頁記憶體較未安裝套件時下降，chat frame DOM 訊息節點 ≤ 50 |
| 效能 | viewer 開啟 10 萬則訊息場次 ≤ 2 秒顯示首屏（使用虛擬清單或分批渲染）；搜尋 ≤ 300ms |
| 寫入效能（v29） | background 處理 `SAVE_MESSAGES` 一批 50 則 ≤ **100ms（P95）**；連續寫入 **10 萬則**不出錯、記憶體不持續增長。以 `tools/tests/test-stress.html` 驗證：模擬每秒 20 則、持續 30 分鐘（可用加速模式），含重複 id 與重播來源（走別名／指紋查找），記錄每批耗時分布與最終筆數。不達標時優先改為「同一批內先一次取出既有 id／別名，再在記憶體比對」 |
| 安全 | 匯出 HTML 與 viewer 渲染時，所有使用者文字一律 `textContent` / 跳脫，禁止 `innerHTML` 拼接未跳脫文字；圖片只接受 `https://` 且網域為 `*.ggpht.com`、`*.ytimg.com`、`*.googleusercontent.com`、`yt3.ggpht.com`、`fonts.gstatic.com`、`www.gstatic.com`（v21 加入 gstatic：YouTube 標準 Unicode 表符圖片來源）、`www.youtube.com`（v46，禮物圖片）；不在白名單的圖片以 `alt` 文字顯示。（v59，審查十一 40.2）實機有一張超級貼圖顯示破圖，使用者表示是新的網域，**網域尚未確認**：擷取時網址不在白名單、或 `src` 是空的（lazy），記 P7 `img-reject`（只有網域、元件標籤、取自 `src` 或 `srcset`、`src` 的種類，不含完整網址）；確認網域後再加入白名單（同時更新本列與 `host_permissions`）。`src` 取不到時改用 `srcset` 的第一個候選，延遲載入也監看 `srcset`。（v60，審查十一 42.1）又一張超級貼圖沒有圖，但開始記錄前就已擷取，沒有 `img-reject`。改以 SW Console `await YTCAS_BG.imageHosts()` 統計**已存**訊息的圖片網域（類型 × 欄位：筆數、空字串筆數、`notAllowed`；空字串的超級貼圖另列場次 4 碼與有沒有 alt），只有網域與筆數。使用者執行後確認網域，再加入白名單。另發現延遲補送與頭像共用「同時最多 60 個」的額度，大型直播時頭像會用完額度、貼圖完全沒被監看 → 超級貼圖／禮物圖片改用自己的額度（20 個）、等 30 秒，P1 加 `stickerLate`／`stickerMissing`。（v62，審查十一 43.1）執行結果：`notAllowed` 是空的（**不是網域問題**）；空字串的超級貼圖 6 筆、禮物圖片 230 筆中 222 筆空。`imageHosts()` 加 `beforeAfter`：依訊息 `firstSeenAt` 分成 v60 前／後（預設 `C.V60_DEPLOYED_AT`，可傳 `{ since }`），每個「類型.欄位」列出空／總數與比例，確認 v60 之後是否下降；`emptyGift` 把空的禮物圖片分成「有圖片元件（`giftName`＝alt 有值）但沒取到 src」與「沒有圖片元件」（純文字禮物訊息，正常） |
| 隱私 | 資料只存本機；外部網路請求僅限：頻道頁抓取（`www.youtube.com`）、匯出 HTML 時抓取上列白名單網域的圖片轉 data URL（v21） |
| 版面侵入 | 同 10.1 原則 6：所有套件 UI 只在聊天室區域內或 popup／後台分頁，影片與頁面主體上不得有任何套件元素；**每個 ⏸ 關卡都要檢查此項**（v23） |
| 網頁可存取資源 | `web_accessible_resources` 只開放 `src/viewer.html`（PoC 期間另加 `src/poc/poc-panel.html`），並設 `use_dynamic_url: true`，降低網頁偵測擴充功能的可能；viewer 的 js/css 由擴充功能頁面自行載入，不需開放（v22） |
| 權限 | 僅 `storage`、`unlimitedStorage`、`tabs`；host_permissions：`https://www.youtube.com/*`，以及匯出內嵌圖片用的 `https://*.ggpht.com/*`、`https://*.ytimg.com/*`、`https://*.googleusercontent.com/*`、`https://fonts.gstatic.com/*`、`https://www.gstatic.com/*`（v21 經使用者同意）。（v28）F-17 自動備份需 `alarms`、`downloads`、`notifications`、`offscreen`（使用者 2026-11-15 要求此功能，視為同意；T7 加入 manifest，之前不加）。（v35）`alarms`、`downloads` 依 `docs/review-2026-11-16.md` 追加六 B.4 **提前於 T3.7 加入**（開播輪詢、F-20 診斷記錄的排程與匯出）；`notifications`、`offscreen` 仍於 T7 加入。（v36，`docs/review-2026-11-16.md` 追加七 C-1、E）**`scripting`**（使用者 2026-11-16 22:36 同意）：擴充功能更新（`onInstalled` 的 `reason: 'update'`，含開發中按 🔄 與 Chrome 自動更新）後，對所有 `https://www.youtube.com/*` 分頁的所有 frame 重新注入 content script（`constants.js`、`selectors.js`、`capture.js`、`content.js`；PoC 腳本不重新注入），已斷線的舊實例由新實例讓其退場；舊實例仍連線時新實例不啟動。注入失敗的分頁由「斷線分頁」偵測提示使用者重新整理。（v37，追加八 B-1）**首次安裝**（`reason: 'install'`）同樣全部重新注入（安裝前就開著的分頁）；另外 **Service Worker 每個實例啟動時檢查一次**（啟動 3 秒後，install／update 已全部注入時略過）：以 `YTCAS_PING` 檢查 YouTube 分頁，只對沒有回應且已載入完成的分頁重新注入（涵蓋在 `chrome://extensions` 關閉再開啟擴充功能，此時不觸發 `onInstalled`），結果記入 F-20 P6 `wake-check`。（v37，追加八 B-2）`scripting` 權限在 Chrome **不會顯示額外的權限警告**，安裝或更新時使用者可能看不到任何提示；同意紀錄以本列與 `CHANGELOG.md` 為準。（v39，`docs/review-2026-11-17.md` 5.3）實測（Chromium 157）：🔄 與關閉再開啟後，重新注入的腳本跑在**新的隔離環境**，看不到舊實例的全域變數；舊實例與新實例之間以 **DOM 事件**（`ytcas:handoff`／`ytcas:retired`，各環境共用同一個 `document`）交接：新實例啟動時發出 `ytcas:handoff`，舊實例只在**自己的** runtime 已失效時退場（停止擷取引擎、觀察器與定時工作）並回覆；同一環境內的重複注入仍以 `__ytcasRetire` 判斷。連線判斷一律用實例啟動時取得的 `chrome.runtime`。SW 啟動檢查改為啟動 1 秒後，結果另以 `console.info` 輸出（只有分頁數）。再新增權限需先徵得使用者同意 |
| 打包範圍 | （v28）`tools/`、`design/`、`docs/` 不被 manifest 引用，不進正式版；T9 移除 `src/poc/` |
| 相容 | YouTube 改版時只需修改 `selectors.js`；所有選擇器找不到時須 graceful degrade（`warnOnce` 記一次，不拋錯）。（v31，`docs/review-2026-11-16.md`）**診斷輸出分級**：Chrome 會把 content script 的 `console.warn`／`console.error` 收進擴充功能「錯誤」頁，跨頁面累積、不會自動清除，因此 `console.warn` **只用於預期應該存在卻找不到、且會影響功能**的情況（該頁確定有聊天室，例如 `ytd-watch-flexy[live-chat-present-and-expanded]`、chat frame 已載入，但錨點或選擇器仍找不到）；沒有聊天室的頁面、可退回的情況、PoC 一般提示用 `console.info`；診斷細節與舊版相容錨點用 `console.debug`。`warnOnce(key, detail, level)` 的 `level` 預設 `info`。沒有聊天室的頁面不嘗試掛載錨點、不輸出任何東西 |

---

## 8. 開發任務清單（本機 Claude Code 依序執行）

標示 **⏸** 的任務完成後必須**停下來**，告訴使用者如何在 Chrome 測試或檢視，等使用者回覆再繼續。

| # | 任務 | 產出 | 完成條件 |
|---|---|---|---|
| T0 | 專案骨架：`manifest.json`、`src/` 結構、`selectors.js`、`constants.js`、空白 `tokens.css`、套件圖示 | commit | Chrome「載入未封裝項目」無錯誤 |
| T1 ✅ 通過（2026-11-15） | **clip-path PoC**：最小 content script，在 top frame 建立重疊容器，下層放一個可捲動/可點擊的測試面板，上層原生 `ytd-live-chat-frame` 套 `clip-path`，從 `iframe#chatframe` 底邊往上露出 84px（可調），即 `inset(${iframeBottom - frameTop - 84}px 0 0 0)`；下層可切換 div / 擴充功能 iframe，另可「完全不裁切」並觀察 top frame 付款視窗（v22） | `docs/poc-clip-path.md`（測試步驟、結論、Chrome 版本） | 使用者回報：上半部點擊/滾輪落到測試面板、下方輸入框可打字。成功 → 方案 A；失敗 → 方案 B（6.6），並更新本 SPEC。**v23：通過，F-10 定案方案 A**（Chrome 157.0.8103.51）；劇院模式錯位與頁面層付款視窗偵測於 T1 補測確認（PoC 改為錨定聊天室內部、clip 套在 iframe）。**v26：T1 關閉**。v24.1 補測在實機確認錨點、量測、付款視窗、摺疊退讓、不遮擋影片全部成立（`docs/review-2026-11-15-2.md` 3.4）；PoC 程式保留到 T9 移除 |
| D1 ✅ 選定方向 B（2026-11-15） | **設計稿**：依第 10 節做 `design/mockups.html`，提出 **2 種視覺方向**，每種含淺色/深色 | 設計稿 HTML | 使用者選定方向（可要求修改）。**v27：選定方向 B「柔和現代感」**，修改意見為主題自動跟隨系統並可手動選擇（10.2） |
| D2 ✅ 通過（2026-11-15） | 將選定方向落實為 `tokens.css`、`theme.js` 與元件 CSS；更新第 10 節「已選定方向」；設計稿只保留方向 B，頂部改為正式的「自動／淺色／深色」分段按鈕（自動實際跟隨系統），並加入禮物訊息、「👑 會員」膠囊、已刪除訊息、場次收錄來源與覆蓋範圍、待機室／結束後分隔線、主題設定 UI（v27） | commit | 設計稿與 token 一致；對比度符合 10.3；使用者視覺確認 |
| T2 | `db.js` + `background.js`：資料表、遷移、`SAVE_*`/`QUERY_*`、推播、頻道名稱解析器（F-02、F-03）；F-11 自動遷移（唯讀複製，不動舊資料庫）；（v27）`DB_VERSION` 2：`capture_sessions` 資料表、messages 新欄位與 `[videoId+fp]` 索引、v1→v2 遷移；F-14 合併規則（欄位合併、`sources` 累加、後備指紋去重、以 `videoId` 序列化寫入）、`CAPTURE_START/END`、`RESET_STREAM`、`RECLASSIFY_SYSTEM`、`MESSAGE_DELETED`；`phase` 事後重算；（v28）SW 休眠對策（3.2：立即寫入、頻道解析佇列存 `storage.session`）、F-15 設定讀取（`GET_CAPTURE_POLICY`、`SAVE_MESSAGES` 暫停判斷）、F-16 用量查詢（`GET_STORAGE_USAGE`、`DELETE_STREAMS`）、F-18 資料層（`versions`、`offsets`、`linkedVideos`、版本偵測、合併規則修正）、F-19 資料層（`source: 'popout'`、覆蓋範圍合併計算）、F-14 別名與跨來源限制、v3 匯出／匯入資料層（`formatVersion` 2） | commit | 單元測試（`tools/tests/test-db.html`）：F-14 情境表每列至少一個測試、v1→v2 遷移、F-11 遷移後舊庫筆數不變且新舊筆數一致、重複匯入無重複、SW 重啟後頻道解析佇列可接續；以 DevTools 呼叫訊息 API 可寫入/查詢（F-14 AC 1、3、5） |
| T3 | chat frame：訊息擷取、置頂擷取、DOM 修剪、`yt-navigate-finish` 清理（F-01、F-02）；（v27）**第一步：直播／重播訊息 id 一致性驗證**（只比對 id，結果寫入 `docs/youtube-dom-notes.md`，決定後備去重的啟用條件）；`phase` 判斷來源的實機確認（`startDate`／結束訊號，只記標籤與屬性）；`gift` 擷取（標籤待實機）、`system` 保存 `rawTag`；刪除訊息偵測；（v28）數量觸發修剪與批次（F-01、F-02）、`sendMessage` 重試（3.2）、**啟動時回溯擷取**、F-15 暫停判斷、F-18 讀取 `video.duration`、**F-19 彈出式聊天室收錄**（環境判斷三種、`FETCH_STREAM_META`、彈出視窗開啟時主分頁狀態實機確認、關閉後自動接手）；（v29）擷取引擎 `src/capture.js` 與測試頁 `test-capture.html`、（v30）**F-12 開始收錄時自動切換「即時聊天室」**、彈出視窗關閉以 `chrome.tabs.onRemoved` 偵測、top frame 的 `STREAM_INFO`（4.3）、刪除通知先後順序（3.2）、寫入壓力測試（第 7 節）。T3 含實機驗證，完成後 ⏸ 停下 | commit | 直播中 IndexedDB 持續增加、DOM 節點 ≤ 50（含背景 30 分鐘）；id 一致性驗證結果已寫入筆記；F-19 AC (a)(b)(e)(g)；壓力測試達第 7 節寫入效能指標 |
| T4 | viewer 核心：虛擬清單、訊息列、膠囊列（v27：4 個）、雙搜尋列、置頂卡片（F-04～F-07）；（v27）`pre`／`live`／`post` 分隔線、已刪除標記與隱藏切換、禮物卡片；（v38）後台分頁在 T7 之前以場次下拉選單切換；（v39）選單的訊息數不需重新整理即更新：目前場次隨推播、其他場次在游標移到選單或取得焦點時重新查詢 | commit；`tools/tests/test-viewer.html` | 對既有場次資料可篩選、搜尋、高亮；（v38）使用者以真實收錄資料確認 |
| T5 ⏸ | top frame：「開啟/關閉優化面板」按鈕、內嵌面板、VOD 時間軸同步與 Click-to-Seek（F-08、F-09）；F-12 的面板說明文字（v30：切換本身已移到 T3 擷取端）；（v27）`THEME` 傳遞、時間軸同步排除 `pre`／`post`；（v41）F-18 版本切換、連結影片；T5 的裁切為全隱藏（動態露出在 T6）；PoC content script 不再載入 | commit；`tools/tests/test-panel.html`、`test-viewer.html` | 使用者在 VOD 與直播實測 |
| T6 ⏸ | F-10 完整實作：輸入區/彈窗偵測、`CHAT_INPUT_STATE`、clip 狀態機、面板底部 padding、關閉還原（第 6 節） | commit | 使用者依 6.5 AC 1～7 實測 |
| T7-a ⏸ | （v55，審查十一 37.7，使用者 2026-11-26 決定：從 T7 拆出，排在 T6.5 之後、T6-c 之前）**後台場次管理**（資料層 T2 已有：`DELETE_STREAM`／`DELETE_STREAMS`、`EXPORT_STREAM`、`IMPORT_DATA`、`GET_STORAGE_USAGE`；缺的是 UI）：(1) **場次清單**取代長下拉選單（可捲動，側欄或展開面板），每項顯示標題、開播日期與時:分、狀態（直播中／已結束／待機室）、則數、約略大小、videoId 前 4 碼；搜尋標題／頻道／videoId（含前 4 碼，37.4）；排序日期（預設新到舊）／則數／大小（F-16）；最近常用 5 筆置頂（26.5）；同頻道同標題、時間相近的分組「同一場（斷線重接 N 段）」（32.4，只分組不合併資料）。(2) 每項：開啟、在 YouTube 開啟（watch 頁新分頁）、複製 videoId、匯出 JSON、刪除。(3) 批次：勾選多場匯出（合併一檔）／刪除；全部匯出；「0 則的場次」快速篩選。(4) 刪除的安全措施：二次確認（場次數、訊息總數、前幾個標題），對話框內「先匯出再刪除」（不強制），明寫無法復原；刪除後清單、面板、其他後台分頁即時更新；收錄中的場次（有分頁開著）另外警告。(5) 匯入 JSON（v3 `formatVersion` 1／2、v2.6.0）：先預覽場次數、訊息數、新增／合併筆數；重複匯入不重複。(6) 匯出檔名 `ytcas-{yyyy}{MM}{dd}-{videoId 前 4 碼或 all}-{N}場.json`，用 `downloads` 下載，沿用診斷頁的實際檔名與後備下載作法（20.6／24.5）。(7) 說明 0 則場次為何存在、`unknown_stream` 的來源，必要時提供清理建議（不自動刪除）。樣式依第 10 節與 tokens；後台是獨立分頁，確認對話框可以是 modal。（v57，實作）`src/sessions.js`＋`styles/backend.css`，backend.html 改為側欄＋檢視器（檢視器 `noPick`，窄視窗側欄在上方）；backend.html 與 viewer.html 只差 `backend.css`、`sessions.js` 與版面。讀取直接用 `YTCAS_DB`，刪除與匯入經 background（`DELETE_STREAMS`、`IMPORT_DATA`），完成後推播 `STREAMS_CHANGED { deleted?, imported? }`，檢視器（面板與後台）目前這場受影響時重新載入、其他後台分頁的清單重讀；收錄中警告用 `OPEN_STREAMS`（有分頁開著的 videoId）。狀態只標「直播中」（2 小時內有訊息）、「已結束」、「待機室」（預定時間在未來）、「等待開播」，預定時間已過又沒開播的不標。斷線重接：同頻道同標題、前一段最後訊息到下一段開始 ≤ 6 小時。最近開啟存 `storage.local`（每個瀏覽器自己的方便功能）。匯出檔名的第 2 段：單場＝前 4 碼、全部＝`all`、勾選多場＝`multi`。0 則場次：開過影片頁就會建立場次紀錄、之後沒收到訊息就停在 0 則（空的收錄紀錄會刪，場次不會）；`unknown_stream`：推測是 v2.6.0 抓不到影片 ID 時的代號，遷移時原樣保留。（v58，T7-a.1，審查十一 39）**資料保護**：「先匯出再刪除」只有 `downloads` 回報 `state: 'complete'` 才刪（後備方式同樣以下載項目的狀態判斷）；取消、中斷、等不到 → 不刪，顯示「匯出沒有完成，所以沒有刪除」；檔名被改寫但已完成 → 照常刪除並顯示實際檔名。**大檔匯入**：預覽在後台頁直接讀 IndexedDB；寫入分批送給 background（每批最多 2,000 則，場次、置頂、收錄紀錄在該場第一批）；合成 20,000 則（4.4 MB）預覽約 3 秒、匯入約 7 秒（10 批）。**狀態不明**：沒有結束時間、最後一則超過 12 小時（`CORE.staleLive`）→ 標頭與側欄不用紅點、標「狀態不明」；後台開啟時 `REFRESH_ENDED`（每批 3 場、每秒 1 場、同一場 6 小時內一次）補抓 watch 頁：`endDate` → 已結束；`isLiveNow` → `endCheck: 'live'`（照常紅點）；其他 → `endCheck: 'unknown'`。狀態的順序：結束時間 → 狀態不明 → 待機室／等待開播 → 直播中。**捲軸**：後台兩側以 `::-webkit-scrollbar` 一直顯示（不設 `scrollbar-width`），右側的捲動元素就是 `.list.vlist`；面板不變。（v60，審查十一 42.5）`viewer.html` 以**頂層頁面**開啟（舊網址、舊書籤；不在 iframe、沒有 `embed=1`）→ `location.replace` 到 `backend.html`，只保留 `?v=`（`CORE.viewerRedirect`）；避免開到沒有側欄、不會補抓結束時間的檢視器 | commit；`tools/tests/test-sessions.html` | 刪 1 場、批次刪 3 場後 DB 與清單一致；匯出 → 刪除 → 匯入後筆數與內容一致；同一檔案匯入兩次不重複；0 則篩選正確；videoId 前 4 碼搜尋得到 |
| T6-c ⏸ | （v28）F-19 彈出視窗面板 PoC：面板覆蓋在 `#item-list` 範圍、底部互動區不覆蓋。（v61）PoC 完成（`src/popout-panel.js`）。（v62）實機驗收通過（2026-12-13）；降落自動開的彈出視窗待遇到 | `docs/poc-popout-panel.md` | 使用者實測可打字、可開 `$` 與表符選單、面板可捲動點擊、投票卡露出 |
| T6-h ✅ | （v67，使用者 2026-12-14 指示）F-09 開關按鈕換頁防閃爍：換頁後 1.5 秒內按鈕不改字，使用者點按立即反映。（v68）實機通過（2026-12-14 17:40：SPA 換頁兩種情況不閃、手動開關立即變字；同網址重新導向未測） | commit；`tools/tests/test-panel.html` | 重新導向同一網址、從首頁點進直播：按鈕不閃出「開啟優化面板」；手動關閉立即變字 |
| T6-g ✅ | （v66，使用者 2026-12-14 指示）「複製診斷結果」第一行加範圍與台北時間（F-20）。（v67）實機通過（2026-12-14 08:50） | commit；`tools/tests/test-viewer.html` | 貼出的第一行有「範圍：全部場次」與台北時間 |
| T6-f ✅ | （v65，使用者 2026-12-13 指示）(1) 網址帶 `#ytcas-diag` 時自動打開頁面診斷框；(2) 診斷框加 42.4 重播合併筆數（F-20） | commit；`tools/tests/test-popout-panel.html`、`test-panel.html`、`test-db.html` | Claude in Chrome 不用點擊就讀到診斷框；VOD 走過自己送出的那段後，該場的「已合併紀錄」增加、「剩暫時id」減少 |
| T6-e 部分 ✅（頁面診斷框、複製實機通過；載入狀態待實機） | （v64，使用者 2026-12-13 指示）(1) 診斷統計畫在 YouTube 頁面本身（F-20）；(2)「複製診斷結果」；(3) 查「打開直播後面板空白一陣子」：面板載入中狀態、逾時重新載入、各階段時間（6.2） | commit；`tools/tests/test-popout-panel.html`、`test-panel.html`、`test-viewer.html` | Claude in Chrome 讀得到頁面診斷框；複製後貼上內容完整；面板空白時看得到載入狀態，逾時會重新載入；P4／P6 記到各階段時間 |
| T6-d ⏸ | （v62，使用者 2026-12-13 指示，與 42.4 同一輪；v63 實作，見 F-14 自己送出的訊息、F-20）(1) **42.4 重播時合併暫時 id**：寫入重播訊息時，同場次有暫時 id、來源為直播、同作者同內容，且直播絕對時間與重播推算的絕對時間相差 ≤ 60 秒 → 合併；正式 id 為主、暫時 id 進別名；兩個正式 id 不合併；同內容 60 秒內送兩次時依時間順序一對一配對。(2) **面板的「診斷」區塊**：面板內按一下就顯示原本只能在 SW Console 執行的統計（第一批：`imageHosts()` 的 `beforeAfter`、`emptySticker`、`emptyGift`），不必再手動執行指令貼數字。只顯示筆數、網域、比例與 videoId 4 碼（第 7 節與 F-20 的個資規則照舊）；以純文字表格呈現、元素有固定 id，之後的面板測試由 **Claude in Chrome** 在 Chrome 裡讀取這個區塊。待確認：面板是 `chrome-extension://` 的 iframe，Claude in Chrome 能否讀到其中內容；讀不到時改在後台頁（`backend.html`）也提供同一區塊，或另想辦法並回報 | commit；`tools/tests/` | 42.4：重播後同一則只剩一筆、別名正確、兩個正式 id 不合併、60 秒內同內容兩次一對一；診斷區塊：數字與 `YTCAS_BG.imageHosts()` 一致、不含網址與內容、Claude in Chrome 讀得到 |
| T7 | popup、後台獨立檢視器、匯出離線 HTML / JSON（含 `formatVersion`）、刪除；F-11 JSON 匯入 UI（v2.6.0 / v3 格式、預覽、去重）與「刪除舊版資料」按鈕；（v27）主題設定 UI（後台設定區、popup 底部）、場次清單收錄次數與覆蓋範圍、「清空此場次後重新收錄」、「重新分類系統訊息」；（v28）F-15 popup 開關與後台暫停清單、F-16 用量／排序／批次刪除／提醒、**F-17 自動備份（模式 A、排程、重試、通知）與 manifest 新權限**、F-18 版本匯出選項、`.json.gz` 匯入、popup 收錄狀態（10.4）。（v55，審查十一 37.4、37.7）場次清單、videoId 搜尋（含前 4 碼）、「在 YouTube 開啟」「複製 videoId」、刪除與 JSON 匯出入 UI **移到 T7-a**；其餘（HTML 離線匯出、F-17 自動備份、popup、設定頁、F-15 等）維持在 T7。（v56，審查十一 38.6）**使用者會在兩台電腦使用**，各自有本機資料庫（不同電腦的 Chrome 設定檔，IndexedDB 不互通）；T7-a 的 JSON 匯出／匯入就是兩台之間搬資料的方式。F-17 自動備份要考慮跨電腦，例如檔名帶裝置代號，**待使用者決定** | commit | 匯出 HTML 離線開啟可搜尋；同一 JSON 匯入兩次無重複；F-16、F-17 AC |
| T7-b | （v28）F-17 備份位置模式 B（自選資料夾）PoC | `docs/` PoC 紀錄 | 依結果決定是否正式提供 |
| T8 ⏸ | 邊界情況與回歸：`$` 三種流程、劇院模式、縮放、深淺色切換、F-01～F-10 全部（含 6.5 AC 9），更新 `docs/test-checklist.md`。（v50，審查十一 29 第 3 點）記憶體對照另確認：T6 起原生訊息列表以 `visibility: hidden` 隱藏後，chatframe 的 DOM 節點與 heap 沒有增加、修剪維持 45 則上限。（v62，審查十一 43 第 3 點）記憶體對照加上「**彈出視窗＋面板**」的情境（與主分頁同時開著；降落自動開的彈出視窗也有面板，等於多一個檢視器）；偏高時再考慮自動開的彈出視窗預設不開面板。（v53，審查十一 34 第 5 點）**頻道名稱解析佇列改為合併寫入 `storage.session`**（最多每 1～2 秒寫一次，SW 休眠前補寫；v52 每次排入或處理一個 handle 都序列化整份佇列，大型直播一次排入數百個 handle 時重複寫入很多次；T6.3 已先拿掉 `addedAt` 讓每筆變小），並以壓力測試確認直播 30 分鐘 P95。（v55，審查十一 36 第 4 點）**壓力測試的偶發長批次要查明**：T6.4、T6.5 各跑一次都出現，位置幾乎相同（重播約第 560 批 6.0～6.3 秒、連續寫入約第 1835～1899 批 7.0～7.5 秒，後一批約 0.8～1 秒），整段期間頁面 `visibilityState` 都是 `visible`，不是頁面可見性的節流（T6.2 的離群值是另一種）。推測是資料庫長大到約 7 萬、14 萬筆時 IndexedDB 底層的整理；以只做 IndexedDB 寫入（不經本套件邏輯）的對照實驗確認，不是的話再找本套件的原因。直播 30 分鐘 P95 不受影響。（v56，審查十一 38 第 2 點）同一個對照實驗一併評估**實際使用時**是否會遇到：使用者的資料庫已有好幾場數千到上萬則的場次，總筆數可能接近 7 萬、14 萬；若真的有週期性的 6～7 秒寫入停頓，收錄不會遺失（佇列持久化），但面板更新會延遲。也確認遇到時 P1 的批次耗時能不能看出來，看不出來就補欄位。（v59，審查十一 40.3）**記憶體對照加入「主播斷線期間」情境**：使用者回報主播斷線約 3.5 分鐘時該分頁記憶體約 **1.9 GB**（當時沒開 P9，無法區分是播放器重試／緩衝、本套件面板，或兩者）。對照測試（停用與啟用各 60 分鐘）把斷線期間列為情境之一，並請使用者長時間觀看時加開 P9；同時以 Chrome 工作管理員記錄分頁與擴充功能各自的用量 | commit | 使用者確認測試清單全數通過 |
| T8.5 | （v28）`docs/USER-GUIDE.md`（繁體中文）：安裝／更新／**不可移除**、各功能操作、劇院模式限制、F-12 會切換原生聊天室、彈出視窗、備份與還原 | commit | 使用者閱讀確認 |
| T9 | 發版 3.0.0：移除 `src/poc/` 與 manifest 中 PoC 的 content script、`web_accessible_resources` 的 `poc-panel.html`；更新 `manifest.json`、`VERSION`、`CHANGELOG.md` | `release: v3.0.0` | 見 `CLAUDE.md` 版本規則 |

---

## 9. 手動測試環境
- 測試直播：任一高流量直播（每分鐘 > 300 則）+ 一個自己能留言的低流量直播（測輸入/表符）。
- 測試帳號：需為某頻道會員以測會員表符；`$` 流程測到確認頁即可取消。
- Chrome：最新穩定版；記錄版本號於測試清單。
- 記憶體量測：Chrome 工作管理員（Shift+Esc）記錄 0 / 30 / 60 / 120 分鐘。
- **記憶體對照測試**（v40，`docs/review-2026-11-17.md` 6.3）：分頁記憶體包含影片播放（MSE 緩衝、解碼、GPU）、播放器與頁面程式、聊天室 iframe，以及**開著的 DevTools**（Console 紀錄會留在記憶體），單看一個數字無法判斷聊天室是否為主因。對照方式：同一個高流量直播、相同畫質、**關閉 DevTools**，分別在「停用本套件」與「啟用本套件」兩種情況下各開 60 分鐘；以 Chrome 工作管理員（Shift+Esc）記錄**該分頁**與**「子框架：youtube.com」（聊天室）**在 0／15／30／60 分鐘的記憶體，啟用時另以 F-20 P9 記錄 JS heap 與 `#items` 節點數。判斷：啟用時聊天室子框架的記憶體不隨時間持續增長、`#items` 維持上限；停用時應可觀察到增長。
- **YouTube DOM 依據**（v25）：所有依賴 YouTube DOM 結構的功能（量測、錨點、彈窗偵測、擷取）以 `docs/youtube-dom-notes.md` 記錄的實機結構為準。模擬頁測試只能證明「程式邏輯沒錯」，報告中標為「模擬頁：邏輯檢查通過；真實結構待實機」，實機確認後才可標 ✅。新取得的診斷資料寫入該筆記（標註日期與 Chrome 版本），原始輸出存於 `docs/diag/`。
- **相容性**（v24）：使用者裝有 Holodex+（Console 會出現 `[Holodex+] live chat overrides injected`，它也會修改直播聊天室）。回歸測試需在**有／無 Holodex+** 兩種情況下各測一次；實測遇到錯位或樣式異常時，先停用 Holodex+ 重測以排除干擾。
- **必測情境**（v24）：有**置頂訊息列**的直播、有**投票卡**的直播（底部互動區高度會變）；劇院模式與窄版面。
- **必測情境**（v27）：待機室（開播前）開著聊天室直到開播、直播結束後留在頁面幾分鐘；同一場重新整理與直播後看重播（F-14）；有人送禮的直播（F-13）；主題 `auto` 下切換 Windows 淺色／深色與 YouTube 外觀（10.2）。
- **必測情境**（v28）：直播分頁放在背景 30 分鐘（F-01）；全域暫停／暫停頻道（F-15）；彈出式聊天室單獨開、與主分頁同開、反覆開關、主播降落（F-19）；剪輯過的 VOD（F-18，遇到時記錄）。
- **版面**（v24）：需同時測目前版面（聊天室右上角 `✕`、影片下方「聊天室／開啟面板」卡片）與舊版面（有「隱藏聊天室」列，若仍能遇到）。

---

## 10. UI 視覺設計規格（全部重新設計）

### 10.1 設計原則
1. **與 YouTube 共存、不冒充 YouTube**：內嵌在 YouTube 頁面時版面與密度要協調，但有自己的識別；不使用 YouTube 標誌、不照抄 YouTube 紅作為主色（「關閉優化面板」按鈕的紅色是功能狀態色，例外）。
2. **閱讀優先**：聊天訊息是主角，工具列與篩選要精簡；內嵌模式（`embed=1`）垂直空間最大化。
3. **一眼分辨訊息類型**：一般 / Super Chat / 超級貼圖 / 會員 / 里程碑 / 降落 / 置頂，各有一致的視覺語言。
4. **深淺色雙主題**：所有顏色只能用 token，不得在元件中寫死色碼。
5. **安靜的動態**：動畫只用在狀態轉換（展開、跟隨捲動、clip 切換），120～200ms；`prefers-reduced-motion` 時關閉。
6. **不遮擋影片與頁面主體**（v23，使用者硬性要求）：套件在 YouTube 頁面上的所有 UI（按鈕、面板、提示、設定）只能出現在**聊天室區域內**，或擴充功能 popup／後台分頁；**不得**有 `position: fixed` 或任何浮在影片、標題、說明、留言區上的元素；暫時提示（toast）也只能出現在面板內部。此原則適用於所有開發階段（含 PoC 與設計稿）。
7. **面板內的提示不得遮蓋聊天內容與選單**（v46，審查十一第 23 節，使用者硬性要求）：面板內的提示、說明與狀態（同步提示、F-12 說明、收錄狀態、同步微調等）一律是**版面內的一列**，把清單往下推，不以浮動層覆蓋清單或 ⋯ 選單；文字完整顯示（可換行，不可截斷），需要時提供 ✕ 關閉（本頁不再顯示）。⋯ 選單與彈出層在面板內最上層（`z-index` 10），其他定位元素都低於它。唯一允許浮在清單上的是「↓ 恢復自動捲動／回到播放位置」按鈕：顯示時清單底部留出等高的空白（`PANEL.RESUME_PAD_PX` 44px），捲到最底時最後一則不被遮住。
   - **例外說明**（v47，T5.6，審查十一第 25 節第 2 點）：這個按鈕是本原則唯一的例外。清單沒有捲到底時，它仍會蓋住清單中段（按鈕所在高度）的訊息；底部留白只保證「最後一則」不被遮住。這是常見做法（聊天類介面「回到最新」浮動鈕），而且按鈕只在使用者自己捲動離開時出現、點一下就消失，因此接受。**若使用者反映它遮到正在看的訊息，改為版面內的一列**（與同步提示列相同位置），不再浮在清單上。其他任何提示、說明與狀態都不得援引這個例外。

### 10.2 主題系統（v27，取代舊版「主題切換」）
**設定**：存 `chrome.storage.sync`，所有介面共用；後台與 popup 都能修改，變更透過 `chrome.storage.onChanged` **即時套用到所有開啟中的介面**。

| 設定 | 選項 | 預設 |
|---|---|---|
| 主題模式 `themeMode` | `auto`（自動）／`light`（淺色）／`dark`（深色） | `auto` |

> 使用者 2026-11-15 確認：「手動調整深淺」指的是手動選擇淺色或深色兩種配色，**不需要**明暗程度滑桿。

**`auto` 的判斷來源**：
| 介面 | 來源 | 即時切換方式 |
|---|---|---|
| 內嵌面板、注入按鈕 | YouTube 目前實際套用的外觀（top frame `html[dark]`）。YouTube 外觀設為「使用裝置主題」時即等同系統設定 | top frame 以 `MutationObserver` 監看 `html` 的 `dark` 屬性 → `postMessage`（`THEME`，4.3）通知面板 iframe；chat frame 內的注入按鈕直接跟隨 chat frame 本身的外觀 |
| 後台檢視器、popup、匯出 HTML | 系統設定 `prefers-color-scheme` | `matchMedia('(prefers-color-scheme: dark)').addEventListener('change', …)` |

> 內嵌面板跟隨 YouTube 而非直接跟隨系統，是為了避免「YouTube 是淺色、面板是深色」的突兀。若使用者把 YouTube 外觀設為「使用裝置主題」，兩者一致。

- `light`／`dark` 時所有介面固定該配色，不受 YouTube 或系統影響（內嵌面板也是）。
- **實作**：`src/theme.js` 共用模組（viewer、popup、匯出 HTML），負責讀取設定、決定實際主題、監聽變更、在 `<html>` 套用 `data-theme="light|dark"`；內嵌面板的 YouTube 外觀由 `THEME` 訊息傳入。匯出 HTML 內嵌兩套 token 與同一段判斷（無 `chrome.*` 時視為 `auto`）。
- **UI 位置**：後台「設定」區與 popup 底部各一組分段按鈕「自動／淺色／深色」。內嵌面板不放設定 UI，但面板頂部列的 ⋯ 選單提供「切換主題」快捷（依序 自動 → 淺色 → 深色）。
- 首次繪製前就要套用主題（讀取 `storage.sync` 前先依來源猜測，避免閃白）。

### 10.3 設計 Token（`src/styles/tokens.css`，D1/D2 定稿）
必須至少定義下列變數（值由設計稿決定，以下為命名與用途）：

```css
:root {
  /* 表面 */  --ytcas-bg; --ytcas-surface; --ytcas-surface-2; --ytcas-border; --ytcas-overlay;
  /* 文字 */  --ytcas-text; --ytcas-text-2; --ytcas-text-3;
  /* 品牌與互動 */ --ytcas-accent; --ytcas-accent-hover; --ytcas-accent-soft; --ytcas-focus-ring;
  /* 語意 */  --ytcas-timecode;      /* 藍色系，時間碼 */
              --ytcas-current-ring;  /* 藍框，VOD 當前訊息 */
              --ytcas-highlight;     /* 搜尋 <mark> 底色 */
              --ytcas-raid; --ytcas-raid-soft;   /* 實況主降落 */
              --ytcas-member; --ytcas-owner; --ytcas-moderator;
              --ytcas-danger;        /* 關閉優化面板按鈕 */
              --ytcas-on-accent; --ytcas-on-danger;  /* v27：accent／danger 實心底上的文字色 */
              --ytcas-gift; --ytcas-gift-soft;       /* v27：禮物卡（F-13） */
              --ytcas-member-strong; --ytcas-on-member; --ytcas-member-soft;  /* v46：會員里程碑卡（標題列／其上文字／留言區） */
  /* 字體 */  --ytcas-font: "Noto Sans TC","PingFang TC","Microsoft JhengHei",system-ui,sans-serif;
              --ytcas-font-mono: ui-monospace,"SF Mono",Consolas,monospace;  /* 時間碼 */
  /* 字級 */  --ytcas-fs-xs:11px; --ytcas-fs-sm:12px; --ytcas-fs-md:13px; --ytcas-fs-lg:15px; --ytcas-fs-xl:18px;
  /* 間距 4px 基準 */ --ytcas-space-1:4px … --ytcas-space-6:24px;
  /* 圓角 */  --ytcas-radius-sm:8px; --ytcas-radius-md:14px; --ytcas-radius-pill:999px;  /* v27：方向 B 定稿 */
  /* 陰影 */  --ytcas-shadow-1; --ytcas-shadow-2;
  /* 動態 */  --ytcas-ease: cubic-bezier(.2,.8,.2,1); --ytcas-dur:160ms;
}
[data-theme="dark"] { /* 同名變數的深色值 */ }
```
- Super Chat 底色**使用訊息本身的 SC 等級顏色**（`message.color`），文字色依底色自動選黑/白以符合對比。（v38，T4）以 WCAG 相對亮度計算，選與底色對比度較高者；顏色只接受 `#rgb`／`#rrggbb`／`#aarrggbb`／`rgb()`／`rgba()`，其他字串不套用（改用 `--ytcas-surface-2`）。訊息區的淡底以文字色調出（`color-mix`），不寫死色碼。（v39，**已決**，`docs/review-2026-11-17.md` 2.3、第 4 節）使用者選 (a)：維持依對比度選黑或白（可讀性優先，符合本節 AA 要求），**不**改為 YouTube 原生的一律白字；例如藍色 SC（`#1e88e5`）白字對比 3.8、黑字 5.5 → 黑字。疊層加深（審查的選項 (c)）不採用。
  - （v47，T5.6，審查十一 26.4，**取代 v39 的決定**；使用者 2026-11-21 決定，不需先給對照圖）**文字色沿用 YouTube 給各 SC 的值**：擷取時保存元件上的文字色 CSS 變數（`selectors.js` 的 `paidMessageTextColorVars`：標題列 `header`、名稱 `author`、時間 `timestamp`、內文 `body`；超級貼圖只取名稱色 `author`，金額膠囊的字色是配膠囊自己的底色），存為 `textColors`（只接受色碼，顯示時再驗證一次）；檢視器優先使用，**取不到的欄位（含 v46 以前的舊資料）才用上面的對比度規則**。例：藍色 SC 由黑字改為與 YouTube 相同的白字。
  - （v51，T6.2，審查十一 32.11）**金額與顏色的取得**：`amount` 存原生 `#purchase-amount` 的完整文字（含 `US$`、`HK$`、`¥`、`€`、`NT$` 等幣別前綴，只收斂空白），面板原樣顯示、不縮不換行（名稱較長時由名稱讓位）。底色 `color` 與 `textColors` 都在**擷取當下**以 `getComputedStyle` 讀元件上的 CSS 變數並存入紀錄；面板與後台繪製時**不重讀** DOM。統計：`await YTCAS_BG.scTiers()`（或 `{ videoId }`）依「幣別前綴＋顏色」列出筆數與金額最小／最大值，`overlaps` 列出同幣別兩種顏色範圍重疊的（只有幣別、顏色與金額，不含名稱、內容、videoId）。
  - **例外的依據**：藍底白字約 3.7:1，低於一般文字的 4.5:1。SC 標題列（名稱、金額）為粗體，依 WCAG 1.4.3 大字（粗體 14pt≈18.7px 以上、或一般 18pt≈24px 以上）的 3:1 標準，以及「與 YouTube 原生一致」的需求，接受此例外；內文同樣沿用 YouTube 的值（使用者決定）。本套件自己的 tokens 仍適用下一條。
  - 變數名稱待實機確認（dom-notes 2.4b）：F-20 P7 `sc-color-vars` 記錄元件上實際有的 `--yt-live-chat-paid-*` 變數名稱（不含值）與讀到的欄位；P1 統計 `scTotal`／`scTextColors`。
- 對比度：本文文字 ≥ 4.5:1，次要文字 ≥ 3:1（WCAG AA）。

### 10.4 元件清單與規格
| 元件 | 規格重點 |
|---|---|
| **注入按鈕**（F-09） | 三種形態（v24）：(1) 聊天室頂部列：與 `⋮` 同高的小型圖示按鈕＋提示文字「開啟優化面板」；(2) 影片下方卡片：與「開啟面板」同高、水平並排的膠囊按鈕；(3) 優化面板頂部列：`--ytcas-danger` 實心「關閉優化面板」。關閉狀態為次要按鈕樣式；皆有 hover / focus-visible / active 狀態。**退讓狀態**（v26，劇院模式或聊天室摺疊）：頂部列按鈕顯示停用樣式，提示文字「劇院模式下無法使用優化面板」；影片下方卡片的按鈕用**低調的停用樣式**（降低對比、無底色），**不得**使用紅色或警示色 |
| **頂部工具區** | 由上而下：膠囊列（v52：右側 🔍、收起時的篩選標籤）→ 雙搜尋列（v52：預設收起）→ 置頂卡片。embed 模式整體高度 ≤ 96px（置頂卡片收合時） |
| **膠囊列**（F-05） | （v27）「全部 N」「💰 SC／禮物 N」「👑 會員 N」「✨ 降落 N」；（v52）「📌 置頂 N」（窄面板只留 📌＋數字）；選中為 `--ytcas-accent-soft` 底 + accent 文字；數字用 tabular-nums；340px 寬仍單列（「全部」只顯示數字，見 F-05） |
| **禮物卡**（F-13，v27） | 與 SC 卡區分：不用等級色實心底，改為 `--ytcas-gift-soft` 淡底 + `--ytcas-gift` 左側色條；左側禮物圖片 40px，右側「送出 禮物名稱 ×數量」與 Jewels 數值（有才顯示） |
| **已刪除訊息**（F-14，v27） | 內容降為 `--ytcas-text-3`、加刪除線，名稱旁「已刪除」細框徽章；可由「隱藏已刪除訊息」切換隱藏 |
| **時段分隔線**（F-14，v27） | 細線＋置中標籤「直播開始前（待機室）」「直播中」「直播結束後」；`pre`／`post` 段的時間碼改為「開播前 12:34」「結束後 3:05」純文字，不可點擊 |
| **跨日分隔線**（F-08，v46） | 虛線＋置中日期「2026/11/19（四）」，`--ytcas-text-3`、比時段分隔線低調（不加底色）；`role="separator"` |
| **雙搜尋列**（F-06） | 左「過濾使用者 (頻道名稱 / @代碼)...」、右「搜尋訊息關鍵字或表符...」；各帶圖示與清除鈕；過濾中的使用者以 chip 顯示，可點 × 移除 |
| **置頂卡片**（F-07） | 浮在工具區下方；左側主播頭像 + 「置頂」標籤；收合時單行省略，點擊展開全文；`--ytcas-shadow-1` |
| **訊息列** | 頭像 24px → 時間碼（mono、`--ytcas-timecode`、可點）→ 名稱（主名稱粗體 + 淡色 @Handle）→ 徽章 → 內容；表符與文字基線對齊，表符高 20px（會員貼圖 24px）；行高 1.45；hover 顯示淡底 |
| **Super Chat / 超級貼圖卡** | 圓角卡片，上半金額列（頭像、名稱、金額），下半訊息；超級貼圖顯示貼圖 72px。~~（v39 已決）文字色依 10.3 以對比度選黑或白，不跟隨 YouTube 原生的白字（例：藍色 `#1e88e5` 用黑字）~~（v47，26.4）文字色沿用 YouTube 給的值（標題列、名稱、時間、內文各自），取不到才依 10.3 的對比度規則 |
| **會員 / 里程碑** | 新會員等公告（沒有留言）：左側 `--ytcas-member` 色條 + 標籤。（v46，審查十一 24.6）**里程碑**（`yt-live-chat-membership-item-renderer` 帶留言：`runs`＝標題＋`\n`＋留言，`CORE.isMilestone`）：會員色卡片，標題列 `--ytcas-member-strong` 底／`--ytcas-on-member` 字（頭像、時間碼、名稱、灰色 `@handle`、「里程碑」徽章、月數與徽章名稱），下方留言區 `--ytcas-member-soft` 底；與新會員一眼可分。對比度以 `tools/check-contrast.js` 檢查（SC／超級貼圖依訊息底色選黑白字，禮物、里程碑、降落各組合深淺色都 ≥ 4.5，非文字區隔 ≥ 3） |
| **降落高光**（F-05） | Raid 橫幅：整列 `--ytcas-raid-soft` 底 + `--ytcas-raid` 左邊框 + 「✨ 降落」標籤；認證實況主發言：名稱旁加 raid 色徽章 |
| **VOD 當前訊息**（F-08） | `--ytcas-current-ring` 2px 內框，平滑移動 |
| **「↓ 恢復自動捲動」** | 底部置中浮動膠囊按鈕，位於原生底部互動區（`bottomZoneHeight`）之上 8px；（v46）顯示時清單底部留出等高空白、`z-index` 低於 ⋯ 選單（10.1 原則 7） |
| **同步提示列**（v46） | 清單上方的版面內一列（同 F-12 說明列 `.p-note`）：文字可換行不截斷、右側 ✕（本頁不再顯示同一種提示）；不浮在清單或選單上（10.1 原則 7） |
| **空狀態 / 載入中** | 尚無訊息、搜尋無結果、資料庫載入中，各有簡短文字與圖示 |
| **後台檢視器** | 左側欄：場次清單（標題、頻道、日期、訊息數、直播/重播標籤、搜尋；v27：收錄次數「直播收錄 2 次・重播 1 次」與覆蓋範圍條，含 `pre`／`post`）；主區：同內嵌面板元件；頂部動作列：匯出 HTML、匯出 JSON、刪除（刪除需確認對話框）；（v27）「清空此場次後重新收錄」（二次確認）；設定區含主題分段按鈕 |
| **popup**（寬 360px） | 目前分頁狀態（是否在擷取、本場訊息數；v28 狀態文字：「收錄中」／「聊天室已關閉，未收錄」／「此影片沒有聊天室」／「已暫停收錄（全域／此頻道）」）→（v28）「暫停收錄此頻道」「全域暫停」開關（F-15）→「開啟檢視器」主按鈕 → 最近 5 個場次 →（v27）底部主題分段按鈕「自動／淺色／深色」 |
| **後台頂部橫幅**（v28） | 用量超過門檻（F-16）、自動備份失敗（F-17，含原因與「立即重試」）；同時多則時依序堆疊，皆在後台分頁內 |
| **後台儲存與備份區**（v28） | 總用量、各場次大小排序、勾選批次刪除（F-16）；上次自動備份日期／大小／位置、「立即備份」、保留份數、備份位置（F-17）；已暫停頻道清單（F-15） |
| **匯出 HTML** | 單一檔案、離線可用；頂部標題列（場次資訊）+ 搜尋框 + 訊息清單，沿用同一套 token |

### 10.5 版面
- 內嵌面板寬度跟隨 YouTube 右側欄（約 400px），最窄 300px 時仍不破版（名稱省略、搜尋列可改上下排列）。
- 後台檢視器：≥ 1024px 雙欄（側欄 280px）；< 1024px 側欄收成抽屜。

### 10.6 無障礙
- 所有可點元素可用鍵盤操作，`:focus-visible` 顯示 `--ytcas-focus-ring`。
- 圖示按鈕有 `aria-label`（繁體中文）；膠囊列用 `role="tablist"`。
- 時間碼按鈕 `aria-label="跳轉至 2:02:10"`。

### 10.7 注入 YouTube 頁面的樣式隔離
- 優化面板以 iframe（`viewer.html?embed=1`）呈現，樣式天然隔離。
- 注入在 YouTube DOM 的元素（按鈕、容器）全部加 `ytcas-` class 前綴，或放入 Shadow DOM；不得修改 YouTube 原生元件外觀（第 6 節允許的 `clip-path`、隱藏 `#item-list`/header 除外）。

### 10.8 設計稿交付（任務 D1）
- `design/mockups.html`：單一靜態頁、無外部相依，可直接用 Chrome 開啟。
- 提出 **方向 A、方向 B** 兩種風格（例如：A「沉穩工具感」——中性灰階、細邊框、高資訊密度；B「柔和現代感」——較大圓角、柔和陰影、彩度較高的強調色），每種皆含淺色與深色。
- 每個方向需展示：內嵌面板（直播中含底部輸入區示意、VOD 含當前訊息藍框）、各訊息類型、置頂卡片展開/收合、後台檢視器、popup、注入按鈕兩種狀態。
- 頁面頂部提供切換「方向 A / B」「淺色 / 深色」的按鈕。
- （v26）需反映實機版面：內嵌面板寬度以 **340／360／450px** 三種呈現；面板底部以灰色佔位畫出原生底部互動區的三種情況（只有輸入列 57px、置頂列＋輸入列 109px、投票卡 239px），確認可用空間與「↓ 恢復自動捲動」位置；面板頂部列含紅色「關閉優化面板」；F-07 面板內置頂卡片與原生置頂列並存時的呈現（預設收合為一行，避免重複感）；開關按鈕三種形態與**劇院模式退讓**狀態；訊息類型含 `author-type` 身分、會員加入、贈送／收到會員、系統訊息；VOD 模式（無底部互動區、當前訊息藍框）。
- 使用假資料（虛構頻道名稱與頭像色塊），不使用真實使用者頭像。
- （v27，D2）設計稿只保留方向 B，改為載入 `../src/styles/tokens.css`、`../src/styles/components.css`、`../src/theme.js`（仍不需網路，直接開啟即可）；頂部為正式的「自動／淺色／深色」分段按鈕，「自動」實際讀取系統設定並即時切換。

### 10.9 已選定方向
- **方向 B「柔和現代感」**（使用者 2026-11-15 選定）：帶紫的柔和底色、大圓角（`--ytcas-radius-sm` 8px／`--ytcas-radius-md` 14px）、以柔和陰影取代邊框、彩度較高的紫色強調、膠囊為實心底、訊息列留白較多。
- **主色**：紫色 `--ytcas-accent`（淺色、深色各一值，定稿數值與對比度見 `src/styles/tokens.css` 與 D2 報告）。時間碼、VOD 當前訊息維持藍色系；關閉優化面板維持紅色功能狀態色。
- **調整紀錄**：
  - v27：主題改為「自動／淺色／深色」三選一，自動跟隨 YouTube（內嵌面板）或系統（後台、popup、匯出 HTML），變更即時套用（10.2）；不做明暗程度滑桿。
  - v27：新增禮物卡、「👑 會員」膠囊、已刪除訊息、時段分隔線、場次覆蓋範圍（10.4）。

