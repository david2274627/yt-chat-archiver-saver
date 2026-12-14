// 共用常數（content script、background、viewer 皆會載入；不得依賴 DOM 或 chrome.* 以外的環境）
(function (root) {
  'use strict';

  const C = {
    NS: 'ytcas',
    YT_ORIGIN: 'https://www.youtube.com',
    // v61（T6-c）面板 iframe 的父頁可能的 origin（www 的 watch 頁與彈出視窗、studio 的彈出視窗）
    PANEL_HOST_ORIGINS: Object.freeze(['https://www.youtube.com', 'https://studio.youtube.com']),

    // F-01 DOM 修剪
    DOM_MAX_MESSAGES: 45,
    DOM_TRIM_INTERVAL_MS: 3500,

    // 擷取批次送出
    BATCH_INTERVAL_MS: 1000,
    BATCH_MAX: 50,

    // F-03 頻道名稱解析
    CHANNEL_RESOLVE_CONCURRENCY: 3,
    CHANNEL_CACHE_TTL_MS: 7 * 24 * 60 * 60 * 1000,

    // F-06 搜尋 debounce
    SEARCH_DEBOUNCE_MS: 200,

    // F-08 VOD 時間同步
    VOD_TIME_INTERVAL_MS: 250,

    // F-09 影片下方「聊天室」卡片的原生按鈕文字（用來挑出聊天室那張卡片）
    OPEN_PANEL_LABELS: Object.freeze(['開啟面板', '开启面板', 'Open panel', 'パネルを開く']),

    // F-10 輸入區狀態
    INPUT_STATE_DEBOUNCE_MS: 50,
    POPUP_POLL_INTERVAL_MS: 500,
    POPUP_TOP_MARGIN_PX: 8,

    // IndexedDB
    DB_NAME: 'ytcas-v3',
    // v56（T6.6，審查十一 38.5 第 2 點）擷取端的程式修訂號（＝規格版本）。P1 帶上它；沒有這欄＝分頁跑的是 v55 以前的程式（沒有重新注入）
    CAPTURE_REV: 61, // v61：彈出視窗的優化面板（T6-c PoC）；v60：超級貼圖／禮物延遲補送的獨立額度
    DB_VERSION: 3, // v27/v28：capture_sessions、fp／aliasIds 索引、offsets、versions；v35：diag_log（F-20）（SPEC 4.1）
    // v3 匯出格式（F-11；v28 升為 2：versions／offsets／linkedVideos／captureSessions）
    EXPORT_FORMAT_VERSION: 2,
    EXPORT_APP: 'ytcas',
    // F-14 後備去重：offset 分桶秒數
    FP_BUCKET_SEC: 3,
    // F-18 版本偵測：影片長度差 ≤ 此秒數視為同一版本
    VERSION_DURATION_TOLERANCE_SEC: 2,
    // 未收到 CAPTURE_END 的 session，超過此時間沒有寫入就以 lastWriteAt 補 endedAt
    CAPTURE_STALE_MS: 2 * 60 * 1000,
    // T3.5：同一 videoId＋source，上一筆收錄在這段時間內結束 → 重新載入，沿用同一筆收錄紀錄
    CAPTURE_MERGE_GAP_MS: 60 * 1000,
    // 覆蓋範圍合併時，小於此間隔的空檔忽略（批次送出的間隔）
    COVERAGE_GAP_TOLERANCE_MS: 5000,
    // F-11 遷移每批筆數
    LEGACY_BATCH: 500,
    // F-03 解析失敗：最多嘗試次數；失敗紀錄的快取時間
    CHANNEL_MAX_ATTEMPTS: 6,
    CHANNEL_FAIL_TTL_MS: 24 * 60 * 60 * 1000,

    // 設定（v28）：F-15、F-16。sync 有容量上限，長清單放 local（SPEC 3.8b）
    SETTINGS: Object.freeze({
      captureEnabled: { area: 'sync', default: true },
      captureExcludedChannels: { area: 'local', default: [] },
      storageWarnBytes: { area: 'sync', default: 2 * 1024 * 1024 * 1024 },
      popoutHandoff: { area: 'sync', default: true },
      // v52（T6.3，審查十一 33.1 第 6 點，使用者 2026-11-24 決定）降落後自動開彈出視窗繼續收錄原直播（預設開啟；T7 前以 SW Console 切換）
      raidAutoPopout: { area: 'sync', default: true },
    }),
    // chrome.storage.session：頻道名稱解析待辦佇列（SPEC 3.2）
    CHANNEL_QUEUE_KEY: 'channelQueue',
    // v2.6.0 舊資料庫（F-11：只能唯讀複製，不得升級、修改或刪除；結構見 docs/legacy-v2.6.0-data.md）
    LEGACY_DB_NAME: 'YTLiveChatArchiverDB_V6',

    // 訊息類型
    MSG_TYPE: Object.freeze({
      TEXT: 'text',
      SUPERCHAT: 'superchat',
      SUPERSTICKER: 'supersticker',
      GIFT: 'gift', // v27：YouTube 禮物（Jewels），F-13
      MEMBERSHIP: 'membership',
      MILESTONE: 'milestone',
      RAID: 'raid',
      SYSTEM: 'system',
    }),

    // runtime 訊息（chrome.runtime.sendMessage）
    RT: Object.freeze({
      SAVE_MESSAGES: 'SAVE_MESSAGES',
      SAVE_PINNED: 'SAVE_PINNED',
      NEW_MESSAGES: 'NEW_MESSAGES',
      QUERY_MESSAGES: 'QUERY_MESSAGES',
      LIST_STREAMS: 'LIST_STREAMS',
      DELETE_STREAM: 'DELETE_STREAM',
      EXPORT_STREAM: 'EXPORT_STREAM',
      RESOLVE_CHANNELS: 'RESOLVE_CHANNELS',
      // v52（T6.3，33.1 第 6 點）chat frame → bg：這個分頁的聊天室出現降落橫幅；bg → 分頁（tabs.sendMessage）：已開彈出視窗繼續收錄原直播
      RAID_SEEN: 'RAID_SEEN',
      // v52（T6.3，33.3）chat frame → bg：置頂被取消 { videoId, id, unpinnedAt }；bg → 頁面：置頂資料變了 { videoId }
      UNPIN: 'UNPIN',
      PINNED_CHANGED: 'PINNED_CHANGED',
      RAID_POPOUT: 'RAID_POPOUT',
      CHANNEL_RESOLVED: 'CHANNEL_RESOLVED',
      // v27
      CAPTURE_START: 'CAPTURE_START',
      CAPTURE_END: 'CAPTURE_END',
      RESET_STREAM: 'RESET_STREAM',
      RECLASSIFY_SYSTEM: 'RECLASSIFY_SYSTEM',
      MESSAGE_DELETED: 'MESSAGE_DELETED',
      // v28
      GET_CAPTURE_POLICY: 'GET_CAPTURE_POLICY',
      GET_STORAGE_USAGE: 'GET_STORAGE_USAGE',
      DELETE_STREAMS: 'DELETE_STREAMS',
      // v57（T7-a，審查十一 37.7）場次清單變動（刪除、匯入）的推播 { deleted?: videoId[], imported?: videoId[] }；
      // 目前有分頁開著的場次（收錄中警告）
      STREAMS_CHANGED: 'STREAMS_CHANGED',
      OPEN_STREAMS: 'OPEN_STREAMS',
      // v63（T6-d）面板的「診斷」區塊：SW Console 才拿得到的統計（只有筆數、網域、比例、videoId 4 碼）
      DIAG_STATS: 'DIAG_STATS',
      // v57.1（T7-a.1，審查十一 39.1.3）後台補抓舊場次的結束時間 { videoIds }（每次最多 3 場、每秒 1 場）
      REFRESH_ENDED: 'REFRESH_ENDED',
      LIST_CAPTURE_SESSIONS: 'LIST_CAPTURE_SESSIONS',
      MIGRATE_LEGACY: 'MIGRATE_LEGACY',
      IMPORT_DATA: 'IMPORT_DATA',
      SET_VERSION_LABEL: 'SET_VERSION_LABEL',
      LINK_VIDEO: 'LINK_VIDEO',
      UNLINK_VIDEO: 'UNLINK_VIDEO',
      // v43（T5.2 (I)）面板 → bg：以 chrome.tabs.create 開啟後台檢視器（嵌入的面板自己開會被 use_dynamic_url 擋下）
      OPEN_VIEWER: 'OPEN_VIEWER',
      // v35 F-20：DIAG_LOG（content → bg，記錄中才送）、DIAG_CONTROL（擴充功能頁面 → bg：start／stop／status／export／summary／clear）
      DIAG_LOG: 'DIAG_LOG',
      DIAG_CONTROL: 'DIAG_CONTROL',
      // v45（T5.4，審查十一 20.4）content → bg：禮物元件的結構（不含文字），非記錄期間也送；bg 存 storage.session 最近 5 筆
      GIFT_STRUCTURE: 'GIFT_STRUCTURE',
      // v36（T3.8）：bg → 分頁的 top frame，確認 content script 仍連線（無回應 = 斷線，需要重新整理或重新注入）
      PING: 'YTCAS_PING',
    }),

    // capture_sessions.source（v28 加 popout，F-19）
    CAPTURE_SOURCES: Object.freeze(['live', 'replay', 'popout']),

    // frame 間訊息（window.postMessage）
    FM: Object.freeze({
      CHAT_INPUT_STATE: 'CHAT_INPUT_STATE',
      VOD_TIME: 'VOD_TIME',
      SEEK_TO: 'SEEK_TO',
      TOGGLE_PANEL: 'TOGGLE_PANEL', // v24：chat frame 頂部列的 F-09 開關被點擊
      THEME: 'THEME', // v27：top → 面板 iframe，{ theme: 'light'|'dark' }（YouTube 實際外觀，SPEC 10.2）
      // v29（SPEC 4.3）：top frame 提供場次資訊與影片長度給 chat frame；chat frame 回報收錄狀態
      STREAM_INFO_REQUEST: 'STREAM_INFO_REQUEST',
      STREAM_INFO: 'STREAM_INFO',
      CAPTURE_STATUS: 'CAPTURE_STATUS',
      // v41（T5）：面板 iframe ↔ top frame。PANEL_READY：面板載入完成（top 回送 THEME、CAPTURE_STATUS、VOD_TIME）；
      // PANEL_CLOSE：面板頂部列的「關閉優化面板」；PANEL_STATE：top → chat frame，頂部列按鈕顯示用 { on, paused, reason }
      // （v43）PANEL_STATE 也由 top 送給面板 iframe { paused }：退讓中面板暫停補讀
      PANEL_READY: 'PANEL_READY',
      PANEL_CLOSE: 'PANEL_CLOSE',
      PANEL_STATE: 'PANEL_STATE',
      // v49（T6，SPEC 6.3、6.4）chat frame → top：底部互動區與彈窗狀態 CHAT_INPUT_STATE（上面）；top → chat：重新量測並回報
      CHAT_INPUT_REQUEST: 'CHAT_INPUT_REQUEST',
      // v49（T6，6.2 第 5 點）top → 面板 iframe：{ bottom: px } 面板底部被原生互動區蓋住的高度（面板底部留白）
      PANEL_INSET: 'PANEL_INSET',
      // v50（T6.1，審查十一 30.4）面板 iframe → top：{ wallA: number|null } 直播的牆上時間錨點（採用／作廢）。
      // top 依影片記住，面板 iframe 重建（版面切換）後經 VOD_TIME 的 anchorA 交回
      LIVE_ANCHOR: 'LIVE_ANCHOR',
      // v52（T6.3，33.1 第 6 點）top → 面板 iframe：{ kind: 'raid-popout' } 一行提示（固定文字由面板決定）
      PANEL_NOTE: 'PANEL_NOTE',
      // v64（T6-e）面板 iframe → top：PAGE_DIAG＝在頁面上顯示診斷統計（頁面診斷框，內容腳本畫）；
      // PANEL_LOADED＝第一次載入完成的時間 { queryMs, indexMs, firstScreenMs, n }（P4／P6 記錄，查面板空白）
      PAGE_DIAG: 'PAGE_DIAG',
      PANEL_LOADED: 'PANEL_LOADED',
    }),
    // v41（T5）優化面板（F-08、F-09、6.2）
    PANEL: Object.freeze({
      LOAD_TIMEOUT_MS: 10000,  // v64（T6-e）面板 iframe 送出 PANEL_READY 的等待上限；逾時重新載入（最多 LOAD_RETRIES 次）
      LOAD_RETRIES: 2,
      COLLAPSE_MIN_H: 200,     // iframe#chatframe 高度低於此值視為摺疊 → 退讓（6.2；v49 T6 定案為 200：劇院模式小框 152、一般最矮約 300）
      // v49（T6，SPEC 6.2、6.3）clip 狀態機與底部互動區量測
      PANEL_MIN_REMAIN_PX: 80,   // 面板剩餘高度（iframe 高度 − bottomZoneHeight）低於此值 → 視同摺疊退讓（v26）
      POPUP_GAP_PX: 8,           // 彈窗展開：inset(max(0, popupTop − 8)px 0 0 0)
      INPUT_POLL_MS: 500,        // chat frame 量測與彈窗偵測的保底輪詢
      INPUT_DEBOUNCE_MS: 50,     // 相同狀態合併
      TOP_POPUP_POLL_MS: 500,    // top frame 頁面層付款視窗的保底輪詢
      OVERLAY_MAX_RATIO: 0.6,    // 覆蓋層子元素（非白名單）量出的高度 > iframe 高度 × 0.6 → 不採計
      INPUT_STALE_PX: 2,         // 量測時的 iframe 高度與目前相差超過此值 → 視為過期（等重新量測，不套用舊值）
      ZONE_MIN_PX: 8,            // v50（30.3）#panel-pages／`$` 選單／購買流程高度 ≥ 此值才算「有互動區」（VOD 的 #panel-pages 高 1px）
      ZONE_LOG_MAX: 40,          // v50（30.1、30.3）F-20 P7 zone-structure 每頁最多筆數
      VOD_TIME_MS: 250,        // VOD_TIME 送出間隔（4.3）
      LIVE_EDGE_SEC: 15,       // 直播中距離直播邊緣幾秒內視為「在最新」：一般跟隨到底；超過則依時間軸同步
      // v50（30.4）讀不到「直播」徽章時：播放位置與「已知錨點換算的最新位置」差 < 此秒數 → 在最新（不直接當成倒轉）
      ANCHOR_EDGE_SEC: 15,
      ANCHOR_GRACE_MS: 8000,   // 頁面載入後多久仍找不到任何開關錨點才 warnOnce
      EXPAND_WAIT_MS: 5000,    // 從影片下方卡片展開聊天室後，等待 iframe 出現的上限
      // v67（T6-h）換頁、換影片或面板被自動移除（非使用者關閉）後，開關按鈕維持原本文字的時間；使用者點按立即更新
      ENTRY_SETTLE_MS: 1500,
      SYNC_SMOOTH_MAX_PX: 1500, // 時間軸同步：距離在此以內平滑捲動，否則直接跳
      // v43（T5.2）：播放位置與預期（上一次＋經過時間）差超過此秒數視為跳轉（seeked 沒觸發時的後備）
      SEEK_JUMP_SEC: 3,
      BASELINE_DRIFT: 0.05,    // 直播「在最新時的延遲」基準：延遲變大（仍在最新範圍內）時每次只往上追這個比例
      MENU_REFRESH_MS: 1000,   // ⋯ 選單開著時連線狀態的刷新間隔
      FULL_POLL_MS: 120000,    // 補讀後備：offset 未知、只能讀整場時的最短間隔（v42 為 30 秒）
      // v44（T5.3 (L)）直播同步微調（畫面落後真實時間的秒數）的初始值：沒有任何頻道校正過時使用。
      // 頻道校正過 → 用該頻道的值；沒校正過的頻道 → 用最近一次校正的值（等於使用者實測的典型延遲）
      LIVE_LATENCY_DEFAULT_SEC: 0,
      // v45（T5.4，審查十一 20.2）直播牆上時間錨點：在最新時每秒一個樣本，取最近這麼多個的中位數
      WALL_ANCHOR_SAMPLES: 60,
      // v47（T5.6，審查十一 26.2）錨點的有效條件：徽章「最新」且播放中連續穩定這麼久、期間沒有 seek，樣本才採用；
      // 採用後這段時間內被 seek 到「非最新」→ 作廢（載入初期短暫在最新、之後跳到 t= 的位置）；
      // 網址帶 t=（或讀不到徽章）時，第一個錨點要等使用者點過「直播」或穩定 URL_T 毫秒
      ANCHOR_STABLE_MS: 3000,
      // v56（T6.6，審查十一 38.4）直播離線（主播斷線）：直播中 currentTime 超過 OFFLINE_STALL_MS 不前進、播放器沒回報暫停、
      // 期間沒有 seek → 視為離線（面板顯示最新）；之後前進超過 OFFLINE_RESUME_SEC → 恢復、重新取得錨點。
      // 播放器離線畫面的元件**待實機確認**（dom-notes 2.12），確認前只用時間判斷
      OFFLINE_STALL_MS: 8000,
      OFFLINE_RESUME_SEC: 1.5,
      ANCHOR_GUARD_MS: 5000,
      ANCHOR_URL_T_MS: 10000,
      // v45（審查十一 20.3）面板頭像快取上限（同場次同作者的後備；LRU）
      AVATAR_CACHE_MAX: 2000,
      // v46（T5.5，審查十一第 23 節）「↓ 恢復自動捲動／回到播放位置」顯示時清單底部的留白（按鈕高度＋上下間距）
      RESUME_PAD_PX: 44,
    }),
    // v29：chat frame 等 STREAM_INFO 的重送間隔與上限
    STREAM_INFO_RETRY_MS: 1000,
    STREAM_INFO_MAX_WAIT_MS: 30000,
    // F-19：FETCH_STREAM_META 等待上限（彈出視窗 CAPTURE_START 時）
    STREAM_META_TIMEOUT_MS: 5000,
    // F-19（v30）：彈出視窗分頁 → 收錄 session 對照（chrome.storage.session，SW 重啟可接續）
    POPOUT_TABS_KEY: 'popoutTabs',
    // pagehide 送來的 CAPTURE_END 等這麼久再接手：期間同一分頁重新開始收錄（重新整理）就不接手
    POPOUT_RELOAD_GRACE_MS: 3000,
    // T3.4 cleanupJunkSystem：只清除 T3 部署之後收錄產生的垃圾 system 紀錄（2026-11-15 23:00 +08:00）
    T3_DEPLOYED_AT: Date.parse('2026-11-15T23:00:00+08:00'),
    // T3.6：T3.4（只擷取 #items 直接子節點）部署時間。之後收錄的 system 紀錄都是真訊息，清除函式不再處理（歡迎提示去重除外）
    T34_DEPLOYED_AT: Date.parse('2026-11-16T01:51:00+08:00'),
    // v62（審查十一 43.1）v60（CAPTURE_REV 60：超級貼圖／禮物圖片的獨立延遲補送額度）的提交時間。訊息不存收錄版本，
    // imageHosts() 以 firstSeenAt（第一次收到的時間）在此切分「v60 前／後」；實際按 🔄 的時間較晚，可用 { since } 指定
    V60_DEPLOYED_AT: Date.parse('2026-12-12T11:57:48+08:00'),
    // T3.6（審查十追加五 E-3）background 重新抓取 watch 頁 meta 的間隔：等待開播確認 60 秒（上限 3 小時）、直播中等結束 5 分鐘
    META_POLL_PENDING_MS: 60 * 1000,
    META_POLL_PENDING_MAX_MS: 3 * 60 * 60 * 1000,
    META_POLL_LIVE_MS: 5 * 60 * 1000,
    // v48（T5.7，審查十一 27 第 1 點）待機室（預定時間在未來）的重新抓取：預定時間前 30 分鐘內每 2 分鐘、更早每 15 分鐘
    META_POLL_SOON_WINDOW_MS: 30 * 60 * 1000,
    META_POLL_SOON_MS: 2 * 60 * 1000,
    META_POLL_FUTURE_MS: 15 * 60 * 1000,
    // F-20 診斷記錄模式（T3.7，審查十追加六 B）
    DIAG: Object.freeze({
      STATE_KEY: 'diagState',                       // chrome.storage.local：{ active, scheduled, startAt, endsAt, probes, … }
      PROBES: Object.freeze(['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10']),
      // v45（T5.4，審查十一 20.2 第 5 點）P10 直播時鐘：直播中每 10 秒記 { now, currentTime, seekStart, seekEnd, 徽章 }（只有數字）
      P10_SEC: 10,
      DEFAULT_HOURS: 6, MIN_HOURS: 1, MAX_HOURS: 24, // 一律有最長時限
      MAX_RECORDS: 50000, MAX_BYTES: 20 * 1024 * 1024,
      RETAIN_DAYS: 30,                               // 停止 30 天後自動清除
      P5_MINUTES: 10,
      P9_MINUTES: 5,                                 // T4.2 記憶體探針（start 沒指定 p9Minutes 時，例如 SW Console）
      // v44（T5.3，審查十一 18.4）P9 取樣間隔可設定（分鐘，1～30）；診斷頁預設 1 分鐘
      P9_MIN_MINUTES: 1, P9_MAX_MINUTES: 30, P9_PAGE_DEFAULT_MINUTES: 1,
      P7_MAX_PER_TAG: 3,                             // 結構探針：同一標籤每場最多 3 次
      FLUSH_MS: 5000, FLUSH_MAX: 50,                 // content script 端批次送出
      DOWNLOAD_DIR: 'YT聊天室診斷',
    }),
    // 播放器長度由無變有視為開播訊號：頁面載入後至少這麼久才採信（避免把「載入已在直播的頁面」誤認為剛開播）
    LIVE_SIGNAL_MIN_PAGE_AGE_MS: 60 * 1000,

    // v27 主題設定（chrome.storage.sync；邏輯在 src/theme.js）
    THEME_MODE_KEY: 'themeMode',
    THEME_MODES: Object.freeze(['auto', 'light', 'dark']),

    // F-05 機器人排除名單（比對不分大小寫，同時比對名稱與 @Handle）
    BOT_BLOCKLIST: Object.freeze([
      'nightbot',
      'streamelements',
      'streamlabs',
      'moobot',
      'fossabot',
    ]),

    // 第 7 節：允許顯示的圖片網域
    IMAGE_HOST_ALLOWLIST: Object.freeze([
      /(^|\.)ggpht\.com$/,
      /(^|\.)ytimg\.com$/,
      /(^|\.)googleusercontent\.com$/,
      /^fonts\.gstatic\.com$/,
      /^www\.gstatic\.com$/,
      // v46（T5.5，審查十一 24.3）禮物圖片（yt-image#gift-image img）的網域；host_permissions 已有 https://www.youtube.com/*
      /^www\.youtube\.com$/,
    ]),
  };

  // T3.5：聊天室歡迎／守則提示（viewer-engagement）每次重新整理 id 都不同 → 同一場次以內容產生固定 id，只存一筆。
  // capture.js（收錄）與 db.js（cleanupJunkSystem 合併既有重複）共用，確保兩邊算出相同的 id。
  const fnv = function (str) {
    let h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0x5bd1e995;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
      h2 = (h2 ^ (h2 >>> 15)) >>> 0;
    }
    return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
  };
  C.runsKeyText = function (runs) {
    if (!Array.isArray(runs)) return '';
    return runs.map((r) => (r && r.emoji ? (r.emoji.alt || r.emoji.shortcut || '') : (r && r.text) || ''))
      .join('').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  };
  C.viewerEngagementId = function (videoId, runs) {
    return C.NOTICE_ID_PREFIX + fnv(String(videoId || '') + '\u0001' + C.runsKeyText(runs));
  };

  // v48（T5.7，審查十一 28.3）分頁在背景時，同一次 MutationObserver 回呼新增超過這麼多則 → 視為「一批到達」（Chrome 節流），
  // 這批訊息不用到達時間、改用顯示時間（只到分鐘）
  C.ARRIVAL_HIDDEN_BATCH_MAX = 2;

  // v45（T5.4，審查十一 21.3）頁面狀態提示（歡迎／守則、聊天室模式、重播已啟用等「每次載入聊天室都會出現」的提示）：
  // 擷取時依元件標籤（selectors.js 的 viewerEngagement）標 notice: true；既有紀錄以 T3.5 起的內容 id（ytcas-ve-…）判斷。不比對任何文字
  C.NOTICE_ID_PREFIX = 'ytcas-ve-';
  C.isNotice = function (m) {
    return !!m && (m.notice === true || (typeof m.id === 'string' && m.id.startsWith(C.NOTICE_ID_PREFIX)));
  };

  // T3.6（審查十追加五 E、E-3）開播／結束時間的來源等級：等級高者覆蓋低者
  //   scheduled（預定，不得寫入 startedAt）< signal（頁面訊號，誤差 ≤ 30 秒）< meta-actual（重新取得 watch 頁的實際時間）< replay
  //   沒有來源的既有值（T3.5 以前、遷移、匯入）視同 signal：meta-actual 以上可以覆蓋
  // v52（T6.3，審查十一 33.1 第 4 點）raid：降落橫幅出現的時間，暫定為結束時間（與 signal 同級，meta 的 endDate 覆蓋）
  C.START_SOURCE_RANK = Object.freeze({ scheduled: 0, signal: 1, raid: 1, 'meta-actual': 2, replay: 3 });
  C.startRank = function (src) {
    return Object.prototype.hasOwnProperty.call(C.START_SOURCE_RANK, src) ? C.START_SOURCE_RANK[src] : 1;
  };
  // watch 頁 meta 的 startDate／endDate（ms）→ 時間與來源。實機（2026-11-16）：待機室時 startDate 是預定時間（整分），
  // 開播後不重新整理不會更新；重新取得頁面後為實際開播時間（有秒數）。
  // 規則：有 endDate → 已結束（startDate 為實際）；startDate 未到 → 預定；startDate 已過且「秒數不為 0」或
  // 「與已知的預定時間不同」→ 實際開播；否則 startPending（預定時間已過、尚未確認開播），不寫入 startedAt。
  C.deriveStartTimes = function (o) {
    const sd = typeof o.startDate === 'number' && Number.isFinite(o.startDate) ? o.startDate : null;
    const ed = typeof o.endDate === 'number' && Number.isFinite(o.endDate) ? o.endDate : null;
    const sch = typeof o.knownScheduled === 'number' ? o.knownScheduled : null;
    const now = typeof o.now === 'number' ? o.now : Date.now();
    // v47（T5.6，審查十一 26.1）scheduledFuture：這份 meta 說「預定開播時間在未來、沒有 endDate」（true）／
    // 說已開播或已結束（false）／沒有 startDate（null）。true 時一律是待機室（C.effectiveStart）
    const t = { startedAt: null, startedAtSource: null, endedAt: null, endedAtSource: null, scheduledStartAt: null, startPending: false, scheduledFuture: null };
    if (ed != null) {
      t.endedAt = ed; t.endedAtSource = 'meta-actual'; t.scheduledFuture = false;
      if (sd != null) { t.startedAt = sd; t.startedAtSource = 'meta-actual'; }
      return t;
    }
    if (sd == null) return t;
    if (sd > now) { t.scheduledStartAt = sd; t.scheduledFuture = true; return t; }
    t.scheduledFuture = false;
    if (sd % 60000 !== 0 || (sch != null && sd !== sch)) { t.startedAt = sd; t.startedAtSource = 'meta-actual'; return t; }
    t.scheduledStartAt = sd; t.startPending = true;
    return t;
  };

  // v47（T5.6，審查十一 26.1）硬性規則：最近一次看到的頁面 meta 說「預定開播時間在未來、沒有 endDate」→ 待機室，
  // 不論 startedAt 是否已有值（重播來源 replay 例外）。startedAtSuspect：曾在待機室狀態下發現已有 startedAt（降級，視同沒有；
  // 之後由實際開播時間 meta-actual／replay 覆蓋，或以 YTCAS_BG.fixPhases() 兩段式清除）
  // v48（T5.7，審查十一 27 第 1 點）liveConfirmedAt：background 重新抓到的頁面確認正在直播（isLiveNow＋實際開播時間）。
  // 之後分頁上沒重新整理的舊 meta 仍說「在未來」（提早開播），不得蓋過
  C.isFutureScheduled = function (s, now) {
    if (!s || s.endedAt != null || !s.scheduledFuture || s.liveConfirmedAt) return false;
    return typeof s.scheduledStartAt === 'number' && s.scheduledStartAt > (typeof now === 'number' ? now : Date.now());
  };
  // v54（T6.4，審查十一 35.6）重播來源的 phase：YouTube 重播聊天室以**負的影片時間**列出開播前的聊天（例「-56:00」）→ pre；
  // 其餘（0 以後、讀不到）→ live（重播不會有結束後的聊天）。v53 以前一律 live → 面板「直播中」段出現「影片開頭之前」
  C.replayPhase = function (off) {
    return typeof off === 'number' && Number.isFinite(off) && off < 0 ? 'pre' : 'live';
  };
  // v54（T6.4，審查十一 35.4 第 1 點）待機室判斷（寫入保底與 fixPhases 共用）：還沒有採用的開播時間，而且
  // 頁面 meta 說預定時間在未來、或等待開播確認、或訊息早於預定時間 → 直播來源的訊息應為 pre
  C.isWaitingAt = function (s, ts, now) {
    if (!s || C.effectiveStart(s, now) != null || s.endedAt != null) return false;
    if (C.isFutureScheduled(s, now) || s.startPending) return true;
    return typeof s.scheduledStartAt === 'number' && typeof ts === 'number' && ts < s.scheduledStartAt;
  };
  // 實際採用的開播時間：待機室（上一條）或已降級 → null
  C.effectiveStart = function (s, now) {
    if (!s || s.startedAt == null) return null;
    if (s.startedAtSource === 'replay') return s.startedAt;
    if (s.startedAtSuspect || C.isFutureScheduled(s, now)) return null;
    return s.startedAt;
  };

  // T3.8（審查十追加七 B-1）F-20 P8：只記 warnOnce 的 key（ASCII）＋等級＋這裡預先定義的說明，不取執行期字串。
  // key 以「前綴」比對（例：'F-12:failed:not-selected' 對到 'F-12:'）
  C.DIAG_WARN_TEXT = Object.freeze({
    'chat.items': '聊天室已渲染，但 10 秒內找不到訊息列表',
    'F-12:': '無法自動切換到「即時聊天室」',
    'popout:videoId': '彈出式聊天室網址沒有 v 參數，無法收錄',
    'chatframe:STREAM_INFO': '30 秒內沒有收到 top frame 的場次資訊，本聊天室不收錄',
    'handoff:teaser': '找不到可用的「開啟面板」，無法自動展開聊天室',
    'poc:': 'PoC 錨點或結構找不到',
    'panel:': '優化面板的開關位置找不到',
    'openViewer:': '無法開啟後台分頁',
  });
  C.diagWarnText = function (key) {
    const k = String(key || '');
    if (Object.prototype.hasOwnProperty.call(C.DIAG_WARN_TEXT, k)) return C.DIAG_WARN_TEXT[k];
    const hit = Object.keys(C.DIAG_WARN_TEXT).find((p) => p.endsWith(':') && k.startsWith(p));
    return hit ? C.DIAG_WARN_TEXT[hit] : null;
  };
  // 執行期字串只保留 ASCII（中日韓文字等換成 […]）：錯誤訊息若意外帶到聊天內容也不會進入診斷檔
  C.asciiOnly = function (s) {
    return String(s == null ? '' : s).replace(/[^\x20-\x7E\n]+/g, '[…]').slice(0, 800);
  };

  C.isAllowedImageUrl = function (url) {
    try {
      const u = new URL(url);
      return u.protocol === 'https:' && C.IMAGE_HOST_ALLOWLIST.some((re) => re.test(u.hostname));
    } catch (_) {
      return false;
    }
  };

  // T4.1（審查十一 5.1）置頂的「同一則」判斷：正規化內容（NFKC、小寫、去掉所有空白；表符取 alt、含禮物名稱）相同，
  // 且作者相同或其中一筆沒有作者資訊。同一則在不同時間可能被擷取成不同 id（YouTube 重新渲染置頂列）。
  // background（寫入合併、既有資料整理）與檢視器（顯示去重）共用
  C.pinnedContentKey = function (m) {
    const parts = [];
    for (const r of (m && m.runs) || []) {
      if (r && r.emoji) parts.push(r.emoji.alt || r.emoji.shortcut || '');
      else if (r && r.text) parts.push(r.text);
    }
    if (m && m.giftName) parts.push(m.giftName);
    if (!parts.length && m && typeof m.text === 'string') parts.push(m.text);
    return parts.join('').normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  };
  // 作者識別：handle、頻道 id、名稱任一相同即視為同一作者（同一則置頂的兩次擷取可能只有其中一筆有 handle）
  C.pinnedAuthors = function (m) {
    const n = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/^@/, '').trim();
    return [m && m.authorHandle, m && m.authorChannelId, m && m.authorName].map(n).filter(Boolean);
  };
  C.samePinned = function (a, b) {
    if (C.pinnedContentKey(a) !== C.pinnedContentKey(b)) return false;
    const x = C.pinnedAuthors(a), y = C.pinnedAuthors(b);
    return !x.length || !y.length || x.some((v) => y.includes(v));
  };
  // 依最後一次置頂時間（pinnedLastAt，舊資料為 pinnedAt）
  C.pinnedTime = function (p) { return (p && (p.pinnedLastAt || p.pinnedAt || p.timestampAbs)) || 0; };

  // v63（T6-d）診斷統計的純文字（DIAG_STATS 的回應 → 等寬表格）。只用回應裡的筆數、網域、比例、videoId 4 碼。
  // v64 從 viewer-core.js 移來：面板（iframe）與頁面診斷框（內容腳本）共用
  // v65（T6-f）診斷統計框要算的項目
  C.DIAG_WHICH = Object.freeze(['imageHosts', 'replayMerge']);
  // v65（T6-f）網址的 hash 帶 ytcas-diag（#ytcas-diag 或 #…&ytcas-diag）→ 自動打開頁面上的診斷框
  C.DIAG_HASH_RE = /(?:^#|&)ytcas-diag(?=$|&|=)/;
  C.diagStatsText = function (r) {
    const L = [];
    const ih = r && r.imageHosts;
    const rm = r && r.replayMerge;
    if (!ih && !rm) return '（沒有資料）';
    if (ih) diagImageHosts(L, ih);
    if (rm) {
      if (ih) L.push('');
      const t = rm.total || {};
      L.push('[42.4 重播合併] 場次 ' + (t.streams || 0) + ' / 合併(v65起) ' + (t.merged || 0) + ' / 已合併紀錄 ' + (t.folded || 0) + ' / 剩暫時id ' + (t.tempLeft || 0));
      const pad = (v, n) => { const s = String(v); return s.length >= n ? s + ' ' : s + ' '.repeat(n - s.length); };
      if (!(rm.streams || []).length) L.push('（沒有合併或暫時 id 的場次）');
      else L.push(pad('場次', 8) + pad('合併(v65起)', 13) + pad('已合併紀錄', 12) + '剩暫時id');
      for (const s of rm.streams || []) L.push(pad(s.v, 8) + pad(s.merged, 13) + pad(s.folded, 12) + s.tempLeft);
      if (rm.truncated) L.push('…另有 ' + rm.truncated + ' 場');
    }
    return L.join('\n');
  };
  function diagImageHosts(L, ih) {
    const pad = (v, n) => { const t = v == null ? '—' : String(v); return t.length >= n ? t + ' ' : t + ' '.repeat(n - t.length); };
    L.push('[imageHosts] 切點 ' + (ih.since || '—') + '（依第一次收到的時間）');
    L.push(pad('類型.欄位', 26) + pad('v60前 空/總', 13) + pad('%', 7) + pad('v60後 空/總', 13) + '%');
    const ba = ih.beforeAfter || {};
    const keys = Object.keys(ba);
    if (!keys.length) L.push('（沒有圖片欄位）');
    for (const k of keys) { const b = ba[k]; L.push(pad(k, 26) + pad(b.before, 13) + pad(b.beforePct, 7) + pad(b.after, 13) + (b.afterPct == null ? '—' : b.afterPct)); }
    const es = ih.emptySticker || {};
    const bs = Object.entries(es.byStream || {}).map(([v, n]) => v + ' ' + n).join(', ');
    L.push('emptySticker: count ' + (es.count || 0) + ' / withAlt ' + (es.withAlt || 0) + ' / before ' + (es.before ?? '—') + ' / after ' + (es.after ?? '—') + (bs ? ' / byStream ' + bs : ''));
    const eg = ih.emptyGift || {};
    L.push('emptyGift: count ' + (eg.count || 0) + ' / withName ' + (eg.withName || 0) + ' / before ' + (eg.before ?? '—') + ' (withName ' + (eg.beforeWithName ?? '—') + ')' +
      ' / after ' + (eg.after ?? '—') + ' (withName ' + (eg.afterWithName ?? '—') + ')');
    const na = Object.entries(ih.notAllowed || {}).map(([k, hs]) => k + ': ' + Object.entries(hs).map(([h, n]) => h + ' ' + n).join(', '));
    L.push('notAllowed: ' + (na.length ? na.join(' | ') : '（無）'));
  }
  // v64（T6-e）「複製診斷結果」：純文字表格＋原始 JSON（貼給審查用）。同樣只有筆數、網域、比例、videoId 4 碼
  // v66（T6-g）第一行加「範圍：全部場次」與台北時間，避免貼出來被誤會是單場數字
  C.taipeiTime = function (t) {
    if (typeof t !== 'number' || !Number.isFinite(t)) return '—';
    const d = new Date(t + 8 * 3600 * 1000); // 台北 UTC+8，沒有日光節約
    const p2 = (n) => String(n).padStart(2, '0');
    return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()) + ' ' + p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()) + ':' + p2(d.getUTCSeconds()) + '（台北時間）';
  };
  C.diagStatsCopyText = function (r) {
    return '[YT 加強版聊天室 診斷統計] 範圍：全部場次｜時間：' + C.taipeiTime(r && r.at) + '\n' + C.diagStatsText(r) + '\n\n[JSON]\n' + JSON.stringify(r);
  };

  // T5.1（審查十一第 10 節）頭像共用的作者識別：只用 @handle 或頻道 id（名稱可能重複，不用）
  C.avatarAuthorKey = function (m) {
    return (m && (m.authorHandle || (m.authorChannelId ? 'ch:' + m.authorChannelId : ''))) || '';
  };

  // v45（T5.4，審查十一 20.6 第 2 點）診斷匯出檔名格式。參數：{yy} {yyyy} {MM} {dd} {HH} {mm} {ss}（記錄開始時間，本機時區）、{probes}（例 P1-P9-P10）。
  // 只允許英數、_ - .；其他字元（含未知的 {參數}）轉成 _；不提供 videoId、頻道等參數（個資規則）。結果不含副檔名與資料夾
  C.DIAG_FILE_FORMAT_KEY = 'diagFileFormat';
  C.DIAG_FILE_FORMAT_DEFAULT = 'ytcas-diag-{yy}_{MM}_{dd}_{HH}_{mm}';
  C.DIAG_FILE_FORMAT_PRESETS = Object.freeze([
    'ytcas-diag-{yy}_{MM}_{dd}_{HH}_{mm}',
    'ytcas-diag-{yyyy}{MM}{dd}-{HH}{mm}',
    'ytcas-diag-{yyyy}-{MM}-{dd}_{HH}{mm}{ss}',
    'ytcas-diag-{yy}_{MM}_{dd}_{HH}_{mm}_{probes}',
  ]);
  C.diagFileName = function (fmt, t, probes) {
    const d = new Date(typeof t === 'number' && Number.isFinite(t) ? t : Date.now());
    const p2 = (n) => String(n).padStart(2, '0');
    const v = { yyyy: String(d.getFullYear()), yy: p2(d.getFullYear() % 100), MM: p2(d.getMonth() + 1), dd: p2(d.getDate()),
      HH: p2(d.getHours()), mm: p2(d.getMinutes()), ss: p2(d.getSeconds()),
      probes: (Array.isArray(probes) ? probes : []).filter((x) => /^P\d{1,2}$/.test(x)).join('-') };
    const f = typeof fmt === 'string' && fmt.trim() ? fmt.trim().slice(0, 120) : C.DIAG_FILE_FORMAT_DEFAULT;
    let s = f.replace(/\{(yyyy|yy|MM|dd|HH|mm|ss|probes)\}/g, (_, k) => v[k]);
    s = s.replace(/[^A-Za-z0-9_.-]/g, '_').replace(/^[.\-_]+/, '').replace(/\.+$/, '').slice(0, 120);
    return s || C.diagFileName(C.DIAG_FILE_FORMAT_DEFAULT, t, probes);
  };

  // v45（T5.4，審查十一 20.4）文字開頭的 @handle（YouTube handle：3～30 個字母、數字、. _ -，可含各語系文字）→ '@handle'；不是 → ''。
  // 只看 @ 與 handle 的字元格式，不比對任何語言的文字。
  // v48（T5.7，審查十一 28.2）**只用於「從內文推出 handle」等後備**（嚴格：3～30 字，且後面要接空白或標點）。
  C.handleOf = function (text) {
    const m = /^\s*(@[\p{L}\p{N}\p{M}._\-·]{3,30})(?=$|[\s:：,，、)）])/u.exec(String(text == null ? '' : text));
    return m ? m[1] : '';
  };
  // v48（T5.7，審查十一 28.2）聊天室 DOM 給的 @handle（作者名稱元件、@提及連結的文字、已存的 authorHandle）：YouTube 已驗證，
  // 長度下限 1（實機：`@无恋`、`@魚` 這類非拉丁文字的 handle 短於 3 個字元）、上限 100；字元類別與 handleOf 相同。
  // 整個字串（去掉前後空白）必須就是 handle → '@handle'；不是 → ''。background 的頻道解析佇列（HANDLE_RE）也用這條
  C.DOM_HANDLE_RE = /^@[\p{L}\p{N}\p{M}._\-·]{1,100}$/u;
  C.domHandle = function (text) {
    const t = String(text == null ? '' : text).trim();
    return C.DOM_HANDLE_RE.test(t) ? t : '';
  };
  C.handleUrl = function (h) {
    return h && h[0] === '@' ? 'https://www.youtube.com/@' + encodeURIComponent(h.slice(1)) : '';
  };

  // v50（T6.1，審查十一 30.5）自己送出的訊息：暫時節點與正式節點的配對鍵（只限一般文字訊息；同作者＋同內容）。
  // 沒有作者或沒有內容 → ''（不配對）。正規化與 db.js normText 相同（NFKC、小寫、空白收斂、表符取 alt）
  C.OWN_REPLACE_WINDOW_MS = 90 * 1000;
  // v51（T6.2，審查十一 32.7）直播／待機室訊息的時間不得晚於擷取時間＋此值（時鐘誤差的容許範圍）
  C.CLOCK_FUTURE_TOL_MS = 60 * 1000;
  C.ownKey = function (m) {
    if (!m || m.type !== 'text') return '';
    const who = (m.authorHandle || '').toLowerCase() || m.authorChannelId || m.authorName || '';
    const runs = Array.isArray(m.runs) ? m.runs : [];
    const text = runs.map((r) => (r && r.emoji ? (r.emoji.alt || r.emoji.shortcut || '') : (r && r.text) || '')).join('')
      .normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
    return who && text ? who + '\u0001' + text : '';
  };

  root.YTCAS_CONST = Object.freeze(C);
})(typeof globalThis !== 'undefined' ? globalThis : self);
