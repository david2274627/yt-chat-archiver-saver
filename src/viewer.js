// 檢視器（T4：SPEC F-04～F-07、F-13、F-14、10.4）。內嵌面板（viewer.html?embed=1&v=…）與後台獨立分頁共用。
// - 資料：直接以唯讀交易讀 IndexedDB（SPEC 3.2 v21）；新訊息由 background 的 NEW_MESSAGES 推播。
// - 安全（第 7 節）：所有使用者文字一律 textContent；圖片只顯示白名單網域，其他以 alt 文字代替。
//   innerHTML 只用於本檔內的固定 SVG 圖示字串。
// - T5 以後：VOD 時間軸同步（VOD_TIME）、關閉優化面板按鈕、F-18 版本切換；T7：後台側欄、匯出、刪除。
(function (root) {
  'use strict';

  const C = root.YTCAS_CONST;
  const CORE = root.YTCAS_VIEWER_CORE;
  const T = C.MSG_TYPE;
  const RT = C.RT;

  const GLYPH = {
    search: '<svg class="glyph" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M10.2 10.2L14 14" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    user: '<svg class="glyph" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="5.5" r="2.7" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M2.8 13.5c.8-2.6 2.8-3.7 5.2-3.7s4.4 1.1 5.2 3.7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    more: '<svg class="glyph" viewBox="0 0 16 16" aria-hidden="true"><circle cx="3.5" cy="8" r="1.4" fill="currentColor"/><circle cx="8" cy="8" r="1.4" fill="currentColor"/><circle cx="12.5" cy="8" r="1.4" fill="currentColor"/></svg>',
  };
  const BADGE = { owner: ['owner', '主播'], moderator: ['mod', '管理員'], member: ['member', '會員'] };
  const PILL_LABEL = { all: ['', '全部 '], sc: ['💰 ', 'SC／禮物 '], mem: ['👑 ', '會員 '], raid: ['✨ ', '降落 '], pin: ['📌 ', '置頂 '] }; // v52（33.3）置頂
  const fmtN = (n) => n.toLocaleString('en-US');

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  // v64（T6-e）複製文字：navigator.clipboard → 失敗時 textarea＋execCommand('copy')（內嵌 iframe 需要 allow="clipboard-write"）
  async function copyText(text) {
    try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return true; } } catch (_) { /* 後備 */ }
    try {
      const ta = el('textarea');
      ta.value = text; ta.setAttribute('readonly', '');
      ta.style.position = 'absolute'; ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return !!ok;
    } catch (_) { return false; }
  }
  function glyph(name) { const s = el('span'); s.innerHTML = GLYPH[name]; return s.firstChild; } // 固定字串

  // ================================================================ 虛擬清單（高度不一，量測後快取）
  function VList(scroller, renderEntry, estimate) {
    const space = el('div', 'vspace');
    scroller.appendChild(space);
    const OVER = 600; // 上下預先繪製的像素
    let entries = [];
    let off = new Float64Array(1);
    const hcache = new Map();
    let rendered = new Map(); // key → node
    let follow = false;
    let progTop = -1;
    let raf = 0;
    let onFollow = null;
    let onUserScroll = null;
    let width = 0;
    let pad = 0; // v46（第 23 節）底部留白（浮動的「↓ 恢復自動捲動／回到播放位置」顯示時），最後一則不被遮住
    let smoothUntil = 0; // T5：時間軸同步的平滑捲動中（到達目標、使用者操作或 2 秒逾時前），捲動事件不視為使用者捲動

    const keyOf = (e) => e.key;
    const hOf = (i) => { const h = hcache.get(keyOf(entries[i])); return h != null ? h : estimate(entries[i]); };
    function rebuild() {
      const n = entries.length;
      off = new Float64Array(n + 1);
      for (let i = 0; i < n; i++) off[i + 1] = off[i] + hOf(i);
      space.style.height = (off[n] + pad) + 'px';
    }
    function find(y) { // 最後一個 off[i] <= y 的 i
      let lo = 0, hi = entries.length - 1;
      if (hi < 0) return 0;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (off[mid] <= y) lo = mid; else hi = mid - 1; }
      return lo;
    }
    const maxTop = () => Math.max(0, off[entries.length] + pad - scroller.clientHeight);
    function setTop(y) { progTop = Math.round(Math.min(maxTop(), Math.max(0, y))); scroller.scrollTop = progTop; }

    function draw() {
      raf = 0;
      const n = entries.length;
      if (follow) setTop(maxTop());
      const top = scroller.scrollTop, vh = scroller.clientHeight;
      const want = new Map();
      if (n) {
        const a = find(Math.max(0, top - OVER)), b = find(top + vh + OVER);
        for (let i = a; i <= b && i < n; i++) {
          const k = keyOf(entries[i]);
          let node = rendered.get(k);
          if (!node) { // 外層 flow-root：子元素的 margin 計入量測高度
            node = el('div', 'vrow');
            node.appendChild(renderEntry(entries[i]));
            space.appendChild(node);
          }
          node.style.top = off[i] + 'px';
          node.__i = i;
          want.set(k, node);
        }
      }
      for (const [k, node] of rendered) if (!want.has(k)) node.remove();
      rendered = want;
      // 量測：高度與估計不同 → 更新快取並重新排位；目前位置以上的高度變化以捲動補償（畫面不跳動）
      let changed = false, above = 0;
      for (const node of rendered.values()) {
        const i = node.__i, h = node.offsetHeight;
        if (h && Math.abs(h - hOf(i)) > 0.5) {
          if (off[i] + hOf(i) <= top) above += h - hOf(i);
          hcache.set(keyOf(entries[i]), h);
          changed = true;
        }
      }
      if (changed) {
        rebuild();
        for (const node of rendered.values()) node.style.top = off[node.__i] + 'px';
        if (follow) setTop(maxTop());
        else if (above) setTop(top + above);
      }
    }
    // 背景分頁不會觸發 requestAnimationFrame：隱藏時改用 setTimeout（新訊息推播時清單仍保持正確）
    // T5：requestAnimationFrame 有時不觸發（例如 iframe 在畫面外、視窗被遮住）→ 100ms 後仍未繪製就以 setTimeout 補上
    const schedule = () => {
      if (raf) return;
      if (document.hidden) { raf = setTimeout(draw, 50); return; }
      raf = requestAnimationFrame(draw);
      setTimeout(() => { if (raf) draw(); }, 100);
    };

    scroller.addEventListener('scroll', () => {
      const t = scroller.scrollTop;
      if (smoothUntil) {
        if (Math.abs(t - progTop) <= 1 || Date.now() > smoothUntil) smoothUntil = 0; // 到達目標或逾時
        schedule();
        return;
      }
      // T5.1：只有最近 1.2 秒內有使用者操作（滾輪、觸控、指標、按鍵）才算使用者捲動。內容高度改變時瀏覽器自己夾住
      // scrollTop 也會觸發 scroll 事件，v41 把它當成使用者捲動而關掉「跟隨到底」（載入、篩選、重繪時偶發）
      if (Math.abs(t - progTop) > 1 && Date.now() - lastInput > 1200) {
        if (follow) setTop(maxTop());
        schedule();
        return;
      }
      if (Math.abs(t - progTop) > 1) { // 使用者捲動
        const atBottom = t >= maxTop() - 24;
        if (atBottom !== follow) { follow = atBottom; if (onFollow) onFollow(follow); }
        progTop = -1;
        if (onUserScroll) onUserScroll(atBottom);
      }
      schedule();
    }, { passive: true });
    // 使用者主動操作時立即結束平滑捲動的忽略期（之後的捲動視為使用者捲動）
    let lastInput = 0;
    for (const ev of ['wheel', 'touchstart', 'touchmove', 'pointerdown', 'keydown']) scroller.addEventListener(ev, () => { smoothUntil = 0; lastInput = Date.now(); }, { passive: true });
    if (root.ResizeObserver) {
      new ResizeObserver(() => {
        const w = scroller.clientWidth;
        if (w !== width) { width = w; hcache.clear(); rebuild(); } // 寬度改變：換行不同，重新量測
        schedule();
      }).observe(scroller);
    }

    return {
      // opts.reset：清除既有節點（篩選條件或顯示內容改變）；opts.toBottom／toTop：捲動位置
      set(list, opts) {
        opts = opts || {};
        entries = list;
        if (opts.reset) { for (const node of rendered.values()) node.remove(); rendered = new Map(); }
        rebuild();
        if (opts.toBottom) { follow = true; if (onFollow) onFollow(true); }
        else if (opts.toTop) { follow = false; setTop(0); if (onFollow) onFollow(false); }
        draw();
      },
      refresh() { for (const node of rendered.values()) node.remove(); rendered = new Map(); draw(); },
      toBottom() { follow = true; if (onFollow) onFollow(true); draw(); },
      // T5 時間軸同步：把第 i 列捲到可視範圍底部（像原生聊天室：目前的訊息在最下方）；不改變 follow 以外的狀態
      reveal(i, smooth) {
        if (i < 0 || i >= entries.length) return;
        if (follow) { follow = false; if (onFollow) onFollow(false); }
        const y = Math.round(Math.min(maxTop(), Math.max(0, off[i + 1] + pad - scroller.clientHeight + 8)));
        if (Math.abs(y - scroller.scrollTop) < 2) { draw(); return; }
        if (smooth && Math.abs(y - scroller.scrollTop) <= (C.PANEL ? C.PANEL.SYNC_SMOOTH_MAX_PX : 1500) && scroller.scrollTo) {
          smoothUntil = Date.now() + 2000;
          progTop = y;
          scroller.scrollTo({ top: y, behavior: 'smooth' });
          schedule();
        } else { setTop(y); draw(); }
      },
      setFollow(v) { if (follow !== !!v) { follow = !!v; if (onFollow) onFollow(follow); } },
      setPadBottom(px) { px = Math.max(0, px | 0); if (px === pad) return; pad = px; rebuild(); schedule(); },
      get padBottom() { return pad; },
      get follow() { return follow; },
      set onFollow(f) { onFollow = f; },
      set onUserScroll(f) { onUserScroll = f; },
      get count() { return entries.length; },
      get renderedCount() { return rendered.size; },
      _nodes: () => Array.from(rendered.values()),
    };
  }

  // ================================================================ 檢視器
  function mount(host, opts) {
    opts = opts || {};
    const DB = root.YTCAS_DB;
    const embed = !!opts.embed;
    // v61（T6-c）彈出視窗的面板（host=popout）：沒有播放器 → 時間碼以新分頁開 watch 頁；父頁可能是 studio
    const popout = embed && opts.host === 'popout';
    const parentOrigin = CORE.hostOrigin ? CORE.hostOrigin(root.location && root.location.ancestorOrigins) : C.YT_ORIGIN;
    const S = {
      videoId: opts.videoId || '', stream: null, items: [], byId: new Map(), channels: new Map(), pinned: [],
      f: { pill: 'all', hideDeleted: false, userQuery: '', userChip: '', userChipLabel: '', keyword: '' },
      counts: { all: 0, sc: 0, mem: 0, raid: 0 }, long: false, loading: true, streams: [], pinOpen: false, menuOpen: false,
      timings: {},
      // T5（F-08、F-18）：clock＝top 的 VOD_TIME；mode：tail（跟隨到底）／sync（依播放位置）；ver：同步用的版本；link：連結影片
      clock: null, mode: 'tail', syncPaused: false, currentId: null, entries: [], points: null,
      ver: 'v1', verManual: false, link: null, capture: null, noteKey: '', noteDismissed: null, avatars: new Map(),
      // T5.1（審查十一 13.1 (A)(B)、13.3）：連線診斷計數（只有數字）、載入期間暫存的推播、最後一次推播時間
      diag: { vodTime: 0, theme: 0, capture: 0, pushRecv: 0, pushApplied: 0, pushBuffered: 0, pushOther: 0, polls: 0, pollAdded: 0, loads: 0, dbCount: null,
        // v43（T5.2）：seeked 收到次數、播放位置跳轉（後備判定）次數、直播目標時間與對應訊息的時間、實際資料庫筆數、清單重複數
        seeks: 0, jumps: 0, target: null, targetMsg: null, dbReal: null, dups: null },
      pendingPush: [], lastPushAt: 0,
      // v43：直播在最新時的延遲基準（秒）、上一次的 seeked 累計次數、面板是否退讓中（top 的 PANEL_STATE）
      baseline: null, lastSeeks: null, hostPaused: false,
      // v44（T5.3 (K)）VOD 校正值（CORE.vodCalibration）、計算時的筆數、點時間碼後的藍框固定、目前清單是否依 VOD 時間排序
      cal: null, calN: 0, pin: null, sortedVod: false,
      // v44（T5.3 (L)）直播：倒轉時的錨點、同步微調（直播延遲，秒；依頻道記住）、記住的基準（進入頁面時已不在最新用）、seekEnd 前進速度
      latency: 0, latencyFrom: 'default', liveSync: null, seekEndRate: null,
      // v45（T5.4，審查十一 20.2）直播牆上時間錨點：在最新時的 now − currentTime×1000 樣本（ms）與其中位數 A；本頁沒量過時為 null
      wallSamples: [], wallA: null, lastWallAt: 0, anchor: null, // v47（26.2）anchor：CORE.anchorStep 的狀態
      // v46（T5.5，第 23 節）同步提示的種類與本頁已關閉的種類
      hintKind: '', hintOff: new Set(),
    };

    // ---------------- 版面
    host.textContent = '';
    const panel = el('div', 'panel app' + (embed ? ' embed' : ''));
    host.appendChild(panel);

    const top = el('div', 'p-top');
    const mark = el('span', 'mark'); mark.setAttribute('aria-hidden', 'true');
    const ttl = el('span', 'ttl', '聊天紀錄');
    const meta = el('span', 'meta');
    const moreBtn = el('button', 'btn icon sm'); moreBtn.type = 'button';
    moreBtn.setAttribute('aria-label', '更多選項'); moreBtn.title = '更多選項'; moreBtn.setAttribute('aria-haspopup', 'menu');
    moreBtn.appendChild(glyph('more'));
    top.append(mark, ttl, meta);
    // T5（F-09、10.4）：內嵌面板頂部列的紅色「關閉優化面板」
    let closeBtn = null;
    if (embed) {
      closeBtn = el('button', 'btn danger close-panel', '關閉優化面板'); closeBtn.type = 'button';
      closeBtn.addEventListener('click', () => toTop({ type: C.FM.PANEL_CLOSE }));
      top.appendChild(closeBtn);
    }
    top.appendChild(moreBtn);
    panel.appendChild(top);

    // T5：版本切換（F-18）與連結影片的時間差（F-18 第 6 點）；有需要時才顯示
    const sub = el('div', 'p-sub'); sub.hidden = true;
    const verPick = el('select', 'ver-pick'); verPick.setAttribute('aria-label', '影片版本'); verPick.hidden = true;
    verPick.addEventListener('change', () => { S.ver = verPick.value; S.verManual = true; S.points = null; apply({ reset: true }); });
    const linkBox = el('div', 'link-box'); linkBox.hidden = true;
    const linkText = el('span', 'link-txt');
    linkBox.appendChild(linkText);
    for (const d of [-10, -1, 1, 10]) {
      const b = el('button', 'btn sm shift', (d > 0 ? '+' : '−') + Math.abs(d)); b.type = 'button';
      b.setAttribute('aria-label', '時間差' + (d > 0 ? '加 ' : '減 ') + Math.abs(d) + ' 秒');
      b.addEventListener('click', () => shiftLink(d));
      linkBox.appendChild(b);
    }
    // v44（T5.3 (L)）直播倒轉時的「同步微調」：內部存直播延遲（畫面落後真實時間的秒數），依頻道記住。
    // v45（T5.4，審查十一 20.2）顯示改為「藍框提早／延後 N 秒」（提早＝−延遲）：+ 讓藍框往較新的訊息移動、− 往較舊移動
    const latBox = el('div', 'link-box lat-box'); latBox.hidden = true;
    const latText = el('span', 'link-txt');
    latBox.appendChild(latText);
    for (const d of [-10, -1, 1, 10]) {
      const b = el('button', 'btn sm shift', (d > 0 ? '+' : '−') + Math.abs(d)); b.type = 'button';
      b.setAttribute('aria-label', '藍框往較' + (d > 0 ? '新' : '舊') + '的訊息移動 ' + Math.abs(d) + ' 秒');
      b.addEventListener('click', () => shiftLatency(-d));
      latBox.appendChild(b);
    }
    const latHelp = el('span', 'lat-help', '按 + 藍框往較新的訊息移動，按 − 往較舊移動');
    latBox.appendChild(latHelp);
    sub.append(verPick, linkBox, latBox);
    panel.appendChild(sub);
    // T5：F-12 說明與收錄狀態（一行，不是大型橫幅；非持續性的 10 秒後自動隱藏）
    const note = el('div', 'p-note'); note.hidden = true; note.setAttribute('role', 'status');
    const noteText = el('span');
    const noteX = el('button', 'note-x', '×'); noteX.type = 'button'; noteX.setAttribute('aria-label', '關閉說明');
    noteX.addEventListener('click', () => { note.hidden = true; S.noteDismissed = S.noteKey; });
    note.append(noteText, noteX);
    panel.appendChild(note);

    // v63（T6-d）診斷區塊：純文字表格＋JSON，元素有固定 id。只有筆數、網域、比例、videoId 4 碼（background 的 DIAG_STATS）
    const dBox = el('section', 'p-diagbox'); dBox.id = 'ytcas-diag-box'; dBox.hidden = true; dBox.setAttribute('aria-label', '診斷統計');
    const dHead = el('div', 'd-head');
    const dTitle = el('span', 'd-title', '診斷統計');
    const dRun = el('button', 'btn sm', '重新計算'); dRun.type = 'button'; dRun.id = 'ytcas-diag-run';
    // v64（T6-e）複製診斷結果（純文字表格＋JSON），方便貼給審查
    const dCopy = el('button', 'btn sm', '複製診斷結果'); dCopy.type = 'button'; dCopy.id = 'ytcas-diag-copy'; dCopy.disabled = true;
    const dX = el('button', 'note-x', '×'); dX.type = 'button'; dX.setAttribute('aria-label', '關閉診斷統計');
    dHead.append(dTitle, dRun, dCopy, dX);
    const dStatus = el('div', 'd-status'); dStatus.id = 'ytcas-diag-status'; dStatus.setAttribute('role', 'status');
    const dOut = el('pre', 'd-out'); dOut.id = 'ytcas-diag-text';
    // 原始資料（JSON）：預設收合，展開後可整段複製
    const dDet = el('details', 'd-det'); dDet.id = 'ytcas-diag-raw';
    dDet.appendChild(el('summary', null, '原始資料（JSON）'));
    const dJson = el('pre', 'd-json'); dJson.id = 'ytcas-diag-json';
    dDet.appendChild(dJson);
    dBox.append(dHead, dStatus, dOut, dDet);
    panel.appendChild(dBox);
    dX.addEventListener('click', () => { dBox.hidden = true; });
    dRun.addEventListener('click', () => runStats());
    let dLast = null;
    dCopy.addEventListener('click', async () => {
      if (!dLast) return;
      const ok = await copyText(C.diagStatsCopyText(dLast));
      dStatus.dataset.state = ok ? 'done' : 'error';
      dStatus.textContent = ok ? '已複製診斷結果，可以直接貼上' : '無法複製，請展開下方原始資料手動選取';
    });
    async function runStats() {
      dBox.hidden = false;
      dStatus.dataset.state = 'running';
      dStatus.textContent = '計算中…';
      dRun.disabled = true; dCopy.disabled = true; dLast = null;
      try {
        const r = await chrome.runtime.sendMessage({ type: RT.DIAG_STATS, which: (C.DIAG_WHICH || ['imageHosts']).slice() });
        if (!r || r.error) throw new Error((r && r.error) || 'no-response');
        dOut.textContent = CORE.diagStatsText(r);
        dLast = r;
        dJson.textContent = JSON.stringify(r);
        dStatus.dataset.state = 'done';
        dStatus.textContent = '完成：' + new Date(r.at).toLocaleString('zh-TW', { hour12: false });
      } catch (e) {
        dStatus.dataset.state = 'error';
        dStatus.textContent = '無法取得（擴充功能可能剛重新載入，請重新整理頁面）';
        dOut.textContent = '';
        dJson.textContent = '';
      } finally { dRun.disabled = false; dCopy.disabled = !dLast; }
    }

    // 後台獨立分頁：場次選擇（T7 改為側欄場次清單）
    // v57（T7-a）backend.html 用側欄場次清單（src/sessions.js，opts.noPick）→ 不建下拉選單
    let pick = null;
    if (!embed && !opts.noPick) {
      const bar = el('div', 'actions');
      pick = el('select', 'sess-pick');
      pick.setAttribute('aria-label', '選擇場次');
      bar.appendChild(pick);
      panel.appendChild(bar);
      pick.addEventListener('change', () => load(pick.value));
    }

    const menu = el('div', 'menu'); menu.setAttribute('role', 'menu'); menu.hidden = true;
    const miTheme = el('button'); miTheme.type = 'button'; miTheme.setAttribute('role', 'menuitem');
    const miThemeVal = el('span', 'val');
    miTheme.append('切換主題', miThemeVal);
    const miDel = el('button'); miDel.type = 'button'; miDel.setAttribute('role', 'menuitemcheckbox');
    const miDelChk = el('span', 'chk');
    miDel.append('隱藏已刪除訊息', miDelChk);
    // T5.1：連線狀態（實機排查用，只有計數）
    const miDiag = el('div', 'diag-line'); miDiag.setAttribute('role', 'note');
    // v63（T6-d）診斷統計：SW Console 才拿得到的統計直接顯示在面板（之後的面板測試由 Claude in Chrome 讀取 #ytcas-diag-box）
    const miStats = el('button'); miStats.type = 'button'; miStats.setAttribute('role', 'menuitem'); miStats.id = 'ytcas-diag-open';
    miStats.append('診斷統計', el('span', 'val', '…'));
    menu.append(miTheme, miDel, miStats, miDiag);
    if (embed) {
      menu.appendChild(el('hr'));
      const miOpen = el('button'); miOpen.type = 'button'; miOpen.setAttribute('role', 'menuitem');
      miOpen.append('在後台開啟此場次', el('span', 'val', '↗'));
      miOpen.addEventListener('click', () => { closeMenu(); openBackend(); });
      menu.appendChild(miOpen);
    }
    panel.appendChild(menu);

    const tools = el('div', 'p-tools');
    const pills = el('div', 'pills'); pills.setAttribute('role', 'tablist'); pills.setAttribute('aria-label', '訊息分類');
    const pillBtn = {};
    for (const p of CORE.PILLS) {
      const b = el('button', 'pill'); b.type = 'button'; b.setAttribute('role', 'tab'); b.dataset.pill = p;
      const [ico, lbl] = PILL_LABEL[p];
      if (ico) b.appendChild(el('span', 'pi', ico));
      // v52（33.4）「SC／禮物」的「／禮物」在很窄的面板隱藏（文字仍在、aria-label 完整），讓 🔍 與 5 個膠囊單列
      if (p === 'sc') { const s = el('span', 'lbl', 'SC'); s.appendChild(el('span', 'lbl-more', '／禮物')); s.appendChild(document.createTextNode(' ')); b.appendChild(s); b.setAttribute('aria-label', 'SC／禮物'); }
      else b.appendChild(el('span', p === 'all' ? 'lbl-all' : 'lbl', lbl));
      b.appendChild(el('span', 'num', '0'));
      if (p === 'pin') b.title = '置頂過的訊息';
      b.addEventListener('click', () => { S.f.pill = p; apply({ toBottom: S.vl && S.vl.follow, reset: true }); });
      pills.appendChild(b); pillBtn[p] = b;
    }
    const search = el('div', 'search');
    const uField = searchField('user', '過濾使用者 (頻道名稱 / @代碼)...', '過濾使用者');
    const kField = searchField('search', '搜尋訊息關鍵字或表符...', '搜尋訊息');
    search.append(uField.root, kField.root);
    // v52（T6.3，審查十一 33.4、33.8，使用者 2026-11-24）過濾使用者與搜尋欄**預設收起**（面板與後台都是），膠囊列右側 🔍 手動開關；
    // 點名稱等套用使用者篩選的操作 → 自動展開；收起時有篩選生效 → 🔍 顯示啟用中，膠囊列多一個「@xxx ✕」小標籤可直接清除。
    // 不記住展開狀態（每次開面板都收起）
    S.searchOpen = false;
    const pillRow = el('div', 'pill-row');
    const fTag = el('button', 'filter-tag'); fTag.type = 'button'; fTag.hidden = true;
    const sToggle = el('button', 'search-toggle'); sToggle.type = 'button'; sToggle.appendChild(glyph('search'));
    sToggle.setAttribute('aria-label', '篩選／搜尋'); sToggle.title = '篩選／搜尋'; sToggle.setAttribute('aria-expanded', 'false');
    sToggle.addEventListener('click', () => { setSearchOpen(!S.searchOpen); if (S.searchOpen) (S.f.userChip ? kField.input : uField.input).focus(); });
    fTag.addEventListener('click', () => {
      S.f.userChip = ''; S.f.userChipLabel = ''; S.f.userQuery = ''; S.f.keyword = ''; uField.input.value = ''; kField.input.value = '';
      syncFields(); apply({ reset: true });
    });
    pillRow.append(pills, fTag, sToggle);
    function setSearchOpen(on) {
      S.searchOpen = !!on;
      search.hidden = !S.searchOpen;
      sToggle.setAttribute('aria-expanded', String(S.searchOpen));
      syncFilterTag();
    }
    function syncFilterTag() {
      const active = !!(S.f.userChip || S.f.userQuery || S.f.keyword);
      sToggle.classList.toggle('active', active);
      const parts = [];
      if (S.f.userChip) parts.push(S.f.userChipLabel || '使用者');
      else if (S.f.userQuery) parts.push(S.f.userQuery);
      if (S.f.keyword) parts.push('「' + S.f.keyword + '」');
      fTag.hidden = S.searchOpen || !active;
      if (!fTag.hidden) { fTag.textContent = parts.join(' ').slice(0, 40) + ' ✕'; fTag.setAttribute('aria-label', '清除篩選：' + parts.join(' ')); }
    }
    tools.append(pillRow, search);
    search.hidden = true;
    panel.appendChild(tools);

    const pin = el('div', 'pin'); pin.setAttribute('role', 'button'); pin.tabIndex = 0; pin.hidden = true;
    panel.appendChild(pin);

    const list = el('div', 'list vlist');
    list.setAttribute('role', 'log'); list.setAttribute('aria-label', '聊天訊息'); list.tabIndex = 0;
    const empty = el('div', 'empty'); empty.hidden = true;
    const resume = el('button', 'resume', '↓ 恢復自動捲動'); resume.type = 'button'; resume.hidden = true;
    // v46（T5.5，審查十一第 23 節）同步提示（先回到最新／此時間點之前沒有收錄）：版面內的一列（與 F-12 說明列相同），
    // 把清單往下推，不浮在清單或 ⋯ 選單上；文字可換行、不截斷；✕ 關閉後本頁不再顯示同一種提示
    const syncHint = el('div', 'p-note sync-hint'); syncHint.hidden = true; syncHint.setAttribute('role', 'status');
    const hintText = el('span');
    const hintX = el('button', 'note-x', '×'); hintX.type = 'button'; hintX.setAttribute('aria-label', '關閉提示（本頁不再顯示）');
    hintX.addEventListener('click', () => { if (S.hintKind) S.hintOff.add(S.hintKind); syncHint.hidden = true; });
    syncHint.append(hintText, hintX);
    panel.appendChild(syncHint);
    const listWrap = el('div', 'list-wrap');
    listWrap.append(list, empty, resume);
    panel.appendChild(listWrap);

    S.vl = VList(list, renderEntry, estimate);
    // 「↓ 恢復自動捲動／回到播放位置」浮在清單底部：顯示時清單底部留出等高的空白，最後一則不會被遮住（第 23 節第 1 點）
    function setResume(show) {
      resume.hidden = !show;
      S.vl.setPadBottom(show ? C.PANEL.RESUME_PAD_PX : 0);
    }
    S.vl.onFollow = (f) => { setResume(S.mode === 'sync' ? S.syncPaused : !(f || !S.items.length)); };
    // T5：時間軸同步中使用者自己捲動 → 暫停同步（F-08）
    S.vl.onUserScroll = () => {
      if (S.mode !== 'sync') return;
      S.syncPaused = true; S.vl.setFollow(false); setResume(true);
    };
    resume.addEventListener('click', () => {
      if (S.mode === 'sync') { S.syncPaused = false; setResume(false); doSync(false); } else S.vl.toBottom();
    });

    function searchField(icon, placeholder, label) {
      const r = el('div', 'field');
      r.appendChild(glyph(icon));
      const chip = el('span', 'chip'); chip.hidden = true;
      const chipText = el('span');
      const chipX = el('button', 'chip-x', '×'); chipX.type = 'button'; chipX.setAttribute('aria-label', '移除使用者篩選');
      chip.append(chipText, chipX);
      const input = el('input'); input.type = 'search'; input.placeholder = placeholder; input.setAttribute('aria-label', label);
      input.spellcheck = false; input.autocomplete = 'off';
      const clear = el('button', 'clr', '×'); clear.type = 'button'; clear.setAttribute('aria-label', '清除'); clear.hidden = true;
      r.append(chip, input, clear);
      return { root: r, input, clear, chip, chipText, chipX };
    }

    // ---------------- 篩選與搜尋（debounce 200ms，F-06）
    let deb = 0;
    const debounced = () => { clearTimeout(deb); deb = setTimeout(() => apply({ reset: true, toBottom: S.vl.follow }), C.SEARCH_DEBOUNCE_MS); };
    uField.input.addEventListener('input', () => { S.f.userQuery = uField.input.value; syncFields(); debounced(); });
    kField.input.addEventListener('input', () => { S.f.keyword = kField.input.value; syncFields(); debounced(); });
    uField.clear.addEventListener('click', () => { uField.input.value = ''; S.f.userQuery = ''; syncFields(); apply({ reset: true }); uField.input.focus(); });
    kField.clear.addEventListener('click', () => { kField.input.value = ''; S.f.keyword = ''; syncFields(); apply({ reset: true }); kField.input.focus(); });
    uField.chipX.addEventListener('click', () => { S.f.userChip = ''; S.f.userChipLabel = ''; syncFields(); apply({ reset: true }); uField.input.focus(); });
    function syncFields() {
      const chipOn = !!S.f.userChip;
      uField.chip.hidden = !chipOn; uField.chipText.textContent = S.f.userChipLabel;
      uField.input.hidden = chipOn;
      uField.clear.hidden = chipOn || !S.f.userQuery;
      kField.clear.hidden = !S.f.keyword;
      uField.root.classList.toggle('has', chipOn || !!S.f.userQuery);
      kField.root.classList.toggle('has', !!S.f.keyword);
      syncFilterTag();
    }
    function setUserChip(it) {
      if (!it.key) return;
      S.f.userChip = it.key; S.f.userChipLabel = it.name || it.m.authorHandle || '';
      S.f.userQuery = ''; uField.input.value = '';
      setSearchOpen(true); // v52（33.4）點名稱 → 自動展開
      syncFields();
      apply({ reset: true, toTop: true });
    }

    // ---------------- ⋯ 選單（只在面板內，10.1 原則 6）
    const THEME_NAME = { auto: '自動', light: '淺色', dark: '深色' };
    const BADGE_NAME = { class: '最新', disabled: '最新', behind: '非最新', missing: '找不到', hidden: '未顯示', 'n/a': '—' };
    function diagText() {
      const d = S.diag;
      // v43（16.1 (G)）資料庫＝實際筆數（選單開著時每秒以 count 查詢）；重複＝清單中 id／別名對應到其他位置的筆數
      const db = d.dbReal != null ? d.dbReal : d.dbCount;
      const parts = ['訊息 ' + fmtN(S.items.length) + (db != null ? '／資料庫 ' + fmtN(db) : '') + (d.dups ? '（重複 ' + d.dups + '）' : ''),
        '推播 ' + d.pushRecv + '（套用 ' + d.pushApplied + '、載入中暫存 ' + d.pushBuffered + '、其他場次 ' + d.pushOther + '）', '補讀 ' + d.polls + ' 次 +' + d.pollAdded, '載入 ' + d.loads + ' 次'];
      if (embed) {
        parts.splice(1, 0, '播放時間 ' + d.vodTime + '、主題 ' + d.theme + '、收錄狀態 ' + d.capture);
        // v43（16.1 (F)、16.3）：模式、延遲（seekEnd − currentTime）與基準、徽章、seeked／跳轉次數、目標時間 → 對應訊息的時間
        const c = S.clock;
        const sync = ['模式 ' + S.mode + (S.syncPaused ? '（暫停）' : '')];
        if (c && c.live) {
          const lag = CORE.liveLag(c);
          sync.push('延遲 ' + (lag == null ? '—' : lag.toFixed(1) + ' 秒') + '（基準 ' + (S.baseline == null ? '—' : S.baseline.toFixed(1)) + '）');
          sync.push('徽章 ' + (BADGE_NAME[c.badge] || '—'));
          // v45（T5.4，20.2）牆上時間錨點：樣本數與範圍（在最新期間應在數秒內）；沒量過時提示先回到最新
          // v47（26.2）：等待穩定中的候選樣本數、作廢次數、網址帶 t= 時的嚴格模式
          const ws = S.wallSamples || [];
          const an = S.anchor || {};
          const extra = (an.cand && an.cand.length ? '、候選 ' + an.cand.length : '') + (an.voids ? '、作廢 ' + an.voids + ' 次' : '') + (an.strict ? '、等點「直播」' : '');
          sync.push((S.wallA == null ? '錨點 未量（請先點「直播」回到最新）' : '錨點 ' + ws.length + ' 樣本、範圍 ' + (ws.length ? (Math.max(...ws) - Math.min(...ws)) / 1000 : 0).toFixed(1) + ' 秒') + extra);
          // v44（T5.3 (L)）同步微調與 seekEnd 前進速度（每秒，正常約 1.00；只供參考，同步不再使用 seekEnd）
          sync.push('同步微調 ' + latLabel() + '（' + ({ channel: '本頻道', last: '沿用上次', default: '預設' }[S.latencyFrom] || '') + '）');
          if (S.seekEndRate != null) sync.push('seekEnd 速度 ' + S.seekEndRate.toFixed(2));
        }
        if (c && !c.live && S.cal) {
          const k = S.cal;
          sync.push('VOD 校正 ' + (k.delta == null ? '無' : (k.delta >= 0 ? '+' : '−') + Math.abs(k.delta).toFixed(1) + ' 秒') + '（已合併 ' + k.pairs + '、疑似重複 ' + (k.dupPairs || 0) + '、只有 live ' + k.liveOnly + '）');
        }
        sync.push('seeked ' + d.seeks + '、跳轉 ' + d.jumps);
        if (d.target != null) sync.push('目標 ' + CORE.fmtClock(d.target) + ' → ' + (d.targetMsg != null ? CORE.fmtClock(d.targetMsg) : '無'));
        parts.splice(2, 0, sync.join('、'));
        if (d.openErr) parts.push('開啟後台失敗 ' + C.asciiOnly(d.openErr));
      }
      return parts.join(' · ');
    }
    // 清單中重複的筆數：id 或別名在 byId 對應到別的位置（同一則以不同 id 各佔一筆）
    function countDups() {
      let n = 0;
      S.items.forEach((it, i) => {
        for (const k of [it.m.id, ...(it.m.aliasIds || [])]) { const j = S.byId.get(k); if (j != null && j !== i) { n++; break; } }
      });
      return n;
    }
    // ⋯ 選單開著時每秒刷新（16.1 (H)），並查詢實際資料庫筆數
    let menuTimer = 0;
    async function refreshDiag() {
      if (!S.menuOpen) return;
      S.diag.dups = countDups();
      try {
        const vid = S.link ? S.link.orig : S.videoId;
        if (vid && DB.countMessages) S.diag.dbReal = await DB.countMessages(vid);
      } catch (_) { /* 下次再試 */ }
      if (S.menuOpen) miDiag.textContent = '連線狀態：' + diagText();
    }
    function syncMenu() {
      miDiag.textContent = '連線狀態：' + diagText();
      const th = root.YTCAS_THEME && root.YTCAS_THEME.current;
      miThemeVal.textContent = th ? THEME_NAME[th.mode] || '' : '';
      miDelChk.textContent = S.f.hideDeleted ? '✓' : '';
      miDel.setAttribute('aria-checked', String(S.f.hideDeleted));
    }
    function closeMenu() {
      S.menuOpen = false; menu.hidden = true; moreBtn.setAttribute('aria-expanded', 'false');
      if (menuTimer) { clearInterval(menuTimer); menuTimer = 0; }
    }
    moreBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      S.menuOpen = !S.menuOpen; menu.hidden = !S.menuOpen; moreBtn.setAttribute('aria-expanded', String(S.menuOpen));
      if (S.menuOpen) {
        syncMenu(); refreshDiag();
        if (!menuTimer) menuTimer = setInterval(refreshDiag, C.PANEL.MENU_REFRESH_MS);
        const f = menu.querySelector('button'); if (f) f.focus();
      } else closeMenu();
    });
    document.addEventListener('click', (e) => { if (S.menuOpen && !menu.contains(e.target)) closeMenu(); });
    menu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeMenu(); moreBtn.focus(); } });
    miTheme.addEventListener('click', () => { const th = root.YTCAS_THEME && root.YTCAS_THEME.current; if (th) th.cycle(); syncMenu(); });
    miDel.addEventListener('click', () => { S.f.hideDeleted = !S.f.hideDeleted; syncMenu(); apply({ reset: true, toBottom: S.vl.follow }); });
    // v64（T6-e）內嵌面板（直播頁、彈出視窗）：診斷統計畫在 YouTube 頁面上（外部工具讀不到面板 iframe 的內容）；
    // 頁面沒有回應（舊的內容腳本）時才在面板內顯示。後台：面板內
    miStats.addEventListener('click', () => { closeMenu(); if (!(embed && toTop({ type: C.FM.PAGE_DIAG }))) runStats(); });

    // v43（T5.2 (I)）內嵌面板由 background 以 chrome.tabs.create 開啟：嵌在 youtube.com 裡的面板自己開，
    // 新分頁的導覽被視為網頁發起、存取 use_dynamic_url 的資源 → ERR_BLOCKED_BY_CLIENT（16.1 (I)）
    // v44（T5.3 (J)）：嵌入模式**不再退回 window.open**（嵌入環境開出的分頁一定被擋）；失敗時在面板顯示原因代碼。
    // 開的是不在 web_accessible_resources 的 backend.html（background 端）
    async function openBackend() {
      const vid = S.link ? S.link.orig : S.videoId;
      let code = 'no-runtime';
      if (root.chrome && chrome.runtime && chrome.runtime.sendMessage) {
        try {
          const r = await chrome.runtime.sendMessage({ type: RT.OPEN_VIEWER, videoId: vid });
          if (r && r.ok) return;
          code = r ? String(r.error || 'failed') : 'no-response';
        } catch (e) { code = 'send:' + C.asciiOnly(String((e && e.message) || e)).slice(0, 60); }
      }
      S.diag.openErr = code;
      if (embed) {
        console.warn('[ytcas] 無法開啟後台分頁', 'openViewer:' + C.asciiOnly(code));
        showNotice('無法開啟後台分頁（' + C.asciiOnly(code) + '）。可從擴充功能圖示的選單開啟後台。', 'warn');
        return;
      }
      // 後台分頁本身（測試頁等沒有 background 時）：同一個擴充功能頁面內開新分頁不受限制
      const url = (root.chrome && chrome.runtime && chrome.runtime.getURL ? chrome.runtime.getURL('src/backend.html') : 'backend.html') + '?v=' + encodeURIComponent(vid);
      try { if (chrome.tabs && chrome.tabs.create) { chrome.tabs.create({ url }); return; } } catch (_) { /* 退回 window.open */ }
      root.open(url, '_blank', 'noopener');
    }

    // ---------------- 置頂卡片（F-07）
    // v50（T6.1，審查十一 30.2，使用者選 A）直播有輸入區時不露出原生置頂列，只用這張卡：展開看完整內容，
    // 卡內的連結與頭像連結照常開啟（不切換展開／收合；Enter 也交給連結）
    const inLink = (e) => !!(e.target && e.target.closest && e.target.closest('a[href]'));
    pin.addEventListener('click', (e) => { if (inLink(e)) return; S.pinOpen = !S.pinOpen; renderPin(); });
    pin.addEventListener('keydown', (e) => { if (inLink(e)) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); S.pinOpen = !S.pinOpen; renderPin(); } });
    // v52（T6.3，審查十一 33.3）卡片只顯示「目前置頂中」（沒有 unpinnedAt）的最新一則；✕ 關掉只影響這次顯示：
    // 同一則（id＋最後置頂時間）不再出現，新的置頂出現時再顯示；不寫入資料、不影響收錄
    const pinKey = (p) => p.id + '|' + C.pinnedTime(p);
    function renderPin() {
      const p = (S.pinned || []).find((q) => !q.unpinnedAt);
      pin.hidden = !p || S.pinDismissed === pinKey(p);
      if (pin.hidden) return;
      pin.textContent = '';
      pin.classList.toggle('open', S.pinOpen);
      pin.setAttribute('aria-expanded', String(S.pinOpen));
      pin.appendChild(avatar(p, CORE.displayName(p, S.channels)));
      pin.appendChild(el('span', 'tag', '置頂'));
      const txt = el('span', 'txt');
      renderRuns(txt, p.runs, '');
      const older = S.pinned.filter((q) => q !== p);
      if (S.pinOpen && older.length) {
        const more = el('span', 'pin-more', `較早的置頂 ${older.length} 則（完整清單在「📌 置頂」）`);
        txt.appendChild(more);
        for (const q of older) { const d = el('span', 'pin-old'); renderRuns(d, q.runs, ''); txt.appendChild(d); }
      }
      pin.appendChild(txt);
      pin.appendChild(el('span', 'hint', S.pinOpen ? '收合 ▲' : '▼'));
      const x = el('button', 'pin-x', '×'); x.type = 'button'; x.setAttribute('aria-label', '關閉置頂卡（新的置頂出現時再顯示）');
      x.addEventListener('click', (e) => { e.stopPropagation(); S.pinDismissed = pinKey(p); renderPin(); });
      x.addEventListener('keydown', (e) => e.stopPropagation());
      pin.appendChild(x);
    }

    // ---------------- 列渲染
    function estimate(e) {
      if (e.kind === 'phase') return 34;
      if (e.kind === 'day') return 28; // v46（24.7）跨日分隔線（實際高度量測後快取）
      const t = e.it.m.type;
      if (t === T.SUPERCHAT) return 84;
      if (t === T.SUPERSTICKER) return 128;
      if (t === T.GIFT) return 64;
      if (CORE.isMilestone(e.it.m)) return 96;
      if (t === T.MEMBERSHIP || t === T.MILESTONE || t === T.RAID) return 56;
      return 40;
    }
    // T5.1（審查十一第 10 節 3）頭像後備：訊息本身 → 同場次同作者 → 頻道資料（F-03）→ 首字圓點
    function rememberAvatar(m) {
      const k = C.avatarAuthorKey(m);
      if (k && m.authorAvatar && !S.avatars.has(k)) {
        S.avatars.set(k, m.authorAvatar);
        // v45（審查十一 20.3）上限 PANEL.AVATAR_CACHE_MAX（LRU：最久沒用到的先移除）
        while (S.avatars.size > C.PANEL.AVATAR_CACHE_MAX) S.avatars.delete(S.avatars.keys().next().value);
      }
    }
    function avatarUrl(m) {
      if (m.authorAvatar) return m.authorAvatar;
      const k = C.avatarAuthorKey(m);
      if (k && S.avatars.has(k)) { const u = S.avatars.get(k); S.avatars.delete(k); S.avatars.set(k, u); return u; }
      const ch = m.authorHandle && S.channels ? S.channels.get(m.authorHandle) : null;
      return (ch && ch.avatar) || '';
    }
    // v47（T5.6，審查十一 26.3）頭像可點＝以新分頁開啟作者頻道（CORE.channelUrl：頻道 id → @handle，只限 youtube.com）。
    // 所有卡片類型一致（一般、SC、貼圖、禮物、會員、里程碑、置頂）；點名稱＝只看這位使用者不變。沒有頻道資訊 → 不可點
    function avatar(m, name) {
      const src = CORE.safeImg(avatarUrl(m));
      let face;
      if (src) {
        const img = el('img', 'av'); img.src = src; img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer'; img.decoding = 'async';
        img.addEventListener('error', () => { img.replaceWith(initial(name)); }, { once: true });
        face = img;
      } else face = initial(name);
      const url = CORE.channelUrl(m);
      if (!url) return face;
      const a = el('a', 'av-link'); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.title = '開啟頻道'; a.setAttribute('aria-label', '開啟頻道：' + (name || ''));
      a.addEventListener('click', (e) => e.stopPropagation()); // 置頂列：不展開／收合
      a.appendChild(face);
      return a;
    }
    function initial(name) {
      const s = el('span', 'av', Array.from(String(name || '').replace(/^@/, ''))[0] || '?');
      s.setAttribute('aria-hidden', 'true');
      return s;
    }
    // 內容：文字 runs（關鍵字以 <mark> 標示）＋ 表符（白名單圖片或 alt 文字）
    function renderRuns(box, runs, kw) {
      for (const r of runs || []) {
        if (r && r.emoji) {
          const src = CORE.safeImg(r.emoji.src);
          const hit = kw && CORE.emojiMatches(r.emoji, kw);
          let node;
          if (src) {
            node = el('img', 'emo-img'); node.src = src; node.alt = r.emoji.alt || r.emoji.shortcut || '';
            node.title = r.emoji.shortcut || r.emoji.alt || ''; node.loading = 'lazy'; node.referrerPolicy = 'no-referrer';
          } else node = el('span', 'emo-alt', r.emoji.alt || r.emoji.shortcut || '');
          if (hit) { const mk = el('mark'); mk.appendChild(node); box.appendChild(mk); } else box.appendChild(node);
        } else if (r && r.text) {
          // v44（17.1）連結：<a target="_blank" rel="noopener noreferrer">，文字照原樣（可能是截斷的），title 顯示完整網址
          // v45（20.4 第 4 點）文字是 @handle 的連結：一律連到 https://www.youtube.com/@handle（舊紀錄的網址可能指向別處，點了沒反應）
          const hd = r.link ? C.domHandle(r.text) : ''; // v48（28.2）連結文字＝DOM 給的 handle：短 handle 也算
          const url = r.link ? (hd ? C.handleUrl(hd) : CORE.safeLink(r.link.url)) : '';
          let target = box;
          if (url) {
            const a = el('a', 'lnk'); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.title = url;
            a.addEventListener('click', (e) => e.stopPropagation());
            box.appendChild(a); target = a;
          }
          const ranges = kw ? CORE.matchRanges(r.text, kw) : [];
          if (!ranges.length) { target.appendChild(document.createTextNode(r.text)); continue; }
          let p = 0;
          for (const [a, b] of ranges) {
            if (a > p) target.appendChild(document.createTextNode(r.text.slice(p, a)));
            target.appendChild(el('mark', null, r.text.slice(a, b)));
            p = b;
          }
          if (p < r.text.length) target.appendChild(document.createTextNode(r.text.slice(p)));
        }
      }
    }
    // v45（20.4 第 3 點）送禮者是從內文開頭的 @handle 推出的（authorSource: 'text'）：名稱已顯示，內文去掉開頭的 @handle
    function giftRuns(m) {
      const runs = m.runs || [];
      if (m.authorSource !== 'text' || !m.authorHandle) return runs;
      const i = runs.findIndex((x) => x && typeof x.text === 'string' && x.text.trim());
      if (i < 0 || C.handleOf(runs[i].text) !== m.authorHandle) return runs;
      const rest = runs[i].text.replace(/^\s*/, '').slice(m.authorHandle.length).replace(/^\s+/, '');
      const out = runs.slice();
      if (rest) out[i] = { text: rest };
      else {
        out.splice(i, 1);
        if (out[i] && typeof out[i].text === 'string') out[i] = Object.assign({}, out[i], { text: out[i].text.replace(/^\s+/, '') });
      }
      return out;
    }
    // v48（T5.7，審查十一 28.3，使用者 2026-11-22 同意）直播訊息的時間只精確到分鐘（tsSource: 'clock'，YouTube 只顯示到分鐘）：
    // 時間碼前加淡色「≈」，title 說明。面板與後台一致；VOD 排序時顯示的是影片時間、重播來源的 offset 是精確值 → 不加
    function tcNode(m) {
      const n = tcNode0(m);
      // v51（T6.2，32.7）clock-ambiguous：進入頁面時載入的前幾天訊息，日期是依順序推出來的
      if ((m.tsSource === 'clock' || m.tsSource === 'clock-ambiguous') && m.offsetSource !== 'replay' && !vodOrder()) {
        const ap = el('span', 'approx', '≈'); ap.setAttribute('aria-hidden', 'true');
        n.prepend(ap);
        const why = '只精確到分鐘（YouTube 只顯示到分鐘）' + (m.tsSource === 'clock-ambiguous' ? '；日期可能不準（YouTube 不顯示日期，依訊息順序推算）' : '');
        n.title = n.title ? n.title + '；' + why : why;
      }
      // v55（T6.5，37.2／37.6）等待開播期間、預定時間之後的訊息：淡色「確認中」（確認開播、依實際時間重算後拿掉）
      if (CORE.confirmingStart(m, S.stream, Date.now())) {
        const cf = el('span', 'confirming', '確認中');
        n.append(cf);
        const why = '等待確認開播：預定時間已過，確認開播後依實際開播時間重新分段';
        n.title = n.title ? n.title + '；' + why : why;
      }
      return n;
    }
    function tcNode0(m) {
      const tc = CORE.timecode(m, S.stream, { long: S.long, refMs: S.refMs });
      // T5：內嵌面板收到播放器時間後，可點與否、跳到哪裡依時間軸換算（VOD：版本 offset＋連結時間差；直播：DVR 範圍）
      // v45（21.2 第 3 點）不可點的時間碼在 title 說明原因；VOD 的長度判斷面板與後台一致
      const stat = (text, why) => { const s = el('span', 'tc static', text); if (why) s.title = why; return s; };
      // v51（T6.2，審查十一 32.3）VOD 校正後 < 0（直播開頭、VOD 被剪掉的那段）：顯示「影片開頭之前」、不可點；
      // v50 以 fmtDur 夾到 0，開頭一串「0:00」看起來像都在第 0 秒
      const beforeStart = (t) => stat('影片開頭之前', '這段在 VOD 中被剪掉（校正後在影片開頭前約 ' + CORE.fmtDur(-t) + '），影片裡沒有這一段');
      const dur = vodDuration();
      if (embed && S.clock) {
        if (waiting()) return stat(tc.text, '待機室（還沒開播），不能跳轉');
        const vt = CORE.videoTimeOf(m, S.clock, syncOpts());
        if (vt == null) {
          const ph = CORE.phaseOf(m);
          // v52（33.8.1）VOD：開播前／結束後的訊息不在影片裡
          if (!S.clock.live && ph === 'pre') return stat(tc.text, '開播前（待機室）的訊息，VOD 不含這段');
          if (!S.clock.live && ph === 'post') return stat(tc.text, '直播結束後的訊息，VOD 不含這段');
          return stat(tc.text, S.clock.live && S.wallA == null && ph === 'live' ? '先點播放器的「直播」回到最新一次，才能跳轉' : '');
        }
        if (!CORE.inRange(vt, S.clock)) {
          if (S.clock.live) return stat(tc.text, '不在直播可倒轉的範圍內');
          if (vt < 0) return beforeStart(vt);
          return stat(CORE.fmtDur(vt), '超出影片長度（' + CORE.fmtDur(dur || 0) + '）');
        }
        const text = S.clock.live ? tc.text : CORE.fmtDur(vt);
        const b = el('button', 'tc', text); b.type = 'button'; b.setAttribute('aria-label', '跳轉至 ' + text);
        b.addEventListener('click', (e) => { e.stopPropagation(); if (!S.clock.live) pinAt(m, vt); seek(vt); });
        return b;
      }
      // v52（T6.3，審查十一 33.8.1）開播前（待機室）／結束後的訊息：VOD 不含這段 → 照直播的規則顯示「開播前 …」等、不可點。
      // v51 一律以 offset < 0 判斷，開播前 56 分鐘的待機室訊息也被標成「影片開頭之前（被剪掉）」
      const ph = CORE.phaseOf(m);
      if (vodOrder() && ph !== 'live') return stat(tc.text, ph === 'pre' ? '開播前（待機室）的訊息，VOD 不含這段' : ph === 'post' ? '直播結束後的訊息，VOD 不含這段' : '');
      if (tc.seconds == null) return stat(tc.text, '');
      // 後台看已結束場次：與面板相同，用校正後的影片時間、超出影片長度不可點
      let sec = tc.seconds, text = tc.text;
      if (vodOrder()) { const v = CORE.versionOffset(m, S.ver, S.cal); if (v != null) { sec = Math.floor(v); text = CORE.fmtDur(v); } }
      if (sec < 0) return vodOrder() ? beforeStart(sec) : stat(text, '在影片開頭之前');
      if (dur != null && sec > dur + 1) return stat(text, '超出影片長度（' + CORE.fmtDur(dur) + '）');
      const b = el('button', 'tc', text); b.type = 'button'; b.setAttribute('aria-label', '跳轉至 ' + text);
      b.addEventListener('click', (e) => { e.stopPropagation(); seek(sec); });
      return b;
    }
    function nameNode(it, cls) {
      const n = el('span', 'nm' + (cls ? ' ' + cls : ''), it.name || '（未知）');
      if (it.key) {
        n.setAttribute('role', 'button'); n.tabIndex = 0; n.title = '只看這位使用者';
        n.addEventListener('click', () => setUserChip(it));
        n.addEventListener('keydown', (e) => { if (e.key === 'Enter') setUserChip(it); });
      }
      return n;
    }
    function roleOf(m) {
      const b = m.authorBadges || [];
      return b.includes('owner') ? 'owner' : b.includes('moderator') ? 'mod' : b.includes('member') ? 'member' : '';
    }
    function head(body, it) {
      const m = it.m;
      body.appendChild(tcNode(m));
      body.appendChild(nameNode(it, roleOf(m)));
      if (m.authorHandle && m.authorHandle !== it.name) body.appendChild(el('span', 'hd', m.authorHandle));
      for (const b of m.authorBadges || []) if (BADGE[b]) body.appendChild(el('span', 'bdg ' + BADGE[b][0], BADGE[b][1]));
      if (it.cats.includes('raid') && m.type !== T.RAID) body.appendChild(el('span', 'bdg raid', '✨ 降落'));
      if (m.deleted) body.appendChild(el('span', 'bdg del', '已刪除'));
    }

    function renderEntry(e) {
      if (e.kind === 'phase') {
        const d = el('div', 'phase'); d.setAttribute('role', 'separator');
        d.appendChild(el('span', null, e.label));
        return d;
      }
      if (e.kind === 'day') {
        const d = el('div', 'day-sep'); d.setAttribute('role', 'separator'); d.setAttribute('aria-label', e.label);
        d.appendChild(el('span', null, e.label));
        return d;
      }
      const it = e.it, m = it.m, kw = S.f.keyword;
      let row;
      if (m.type === T.SUPERCHAT || m.type === T.SUPERSTICKER) {
        row = el('div', 'card' + (m.deleted ? ' deleted' : ''));
        // v47（T5.6，審查十一 26.4）文字色沿用 YouTube 給這則 SC 的值（標題列／名稱／時間／內文），取不到的欄位才用對比度規則
        const col = CORE.scColors(m);
        const hr = el('div', 'hd-row');
        const tcn = tcNode(m), nmn = nameNode(it, ''), amt = el('span', 'amt', m.amount || '');
        hr.append(avatar(m, it.name), tcn, nmn, amt);
        if (col) {
          row.style.background = col.bg; row.style.color = col.body;
          row.classList.add(col.onDark ? 'on-dark' : 'on-light');
          if (col.from === 'youtube') {
            row.classList.add('yt-colors');
            hr.style.color = col.header; amt.style.color = col.header; nmn.style.color = col.author; tcn.style.color = col.timestamp;
          }
        } else row.classList.add('nocolor');
        row.appendChild(hr);
        if (m.deleted) hr.appendChild(el('span', 'bdg del', '已刪除'));
        if (m.type === T.SUPERSTICKER) {
          const stk = el('div', 'stk');
          const src = CORE.safeImg(m.stickerSrc);
          // v44（17.2）alt：貼圖描述；沒有圖時以 alt 文字當後備（都沒有才顯示 🏷）
          const alt = typeof m.stickerAlt === 'string' ? m.stickerAlt : '';
          if (src) {
            const img = el('img'); img.src = src; img.alt = alt || '超級貼圖'; img.title = alt; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
            img.addEventListener('error', () => { img.replaceWith(alt ? el('span', 'stk-alt', alt) : document.createTextNode('🏷')); }, { once: true });
            stk.appendChild(img);
          } else if (alt) stk.appendChild(el('span', 'stk-alt', alt));
          else stk.textContent = '🏷';
          row.appendChild(stk);
        }
        if ((m.runs || []).length) { const tx = el('div', 'tx content'); renderRuns(tx, m.runs, kw); row.appendChild(tx); }
      } else if (m.type === T.GIFT) {
        row = el('div', 'giftcard' + (m.deleted ? ' deleted' : ''));
        // v46（T5.5，審查十一 24.3、24.4）禮物圖片的 alt＝禮物名稱（giftName）；名稱列與一般訊息相同：
        // 時間碼 → 名稱（點＝只看這位使用者）→ 灰色 @handle（名稱不是 handle 時）→ 徽章；內文＝#message-v2
        const gname = typeof m.giftName === 'string' ? m.giftName : '';
        const g = el('span', 'gimg');
        const src = CORE.safeImg(m.giftImage);
        if (src) {
          const img = el('img'); img.src = src; img.alt = gname; img.title = gname; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
          img.addEventListener('error', () => { img.replaceWith(document.createTextNode('🎁')); }, { once: true });
          g.appendChild(img);
        } else g.textContent = '🎁';
        if (gname) g.title = gname;
        if (!gname) g.setAttribute('aria-hidden', 'true');
        const info = el('div', 'ginfo');
        head(info, it);
        info.appendChild(el('span', 'bdg gift', '🎁 禮物'));
        const sub = el('div', 'sub content');
        const runs = giftRuns(m);
        if (runs.some((r) => r && (r.emoji || (typeof r.text === 'string' && r.text.trim())))) renderRuns(sub, runs, kw);
        else if (gname) {
          sub.append('送出 ');
          const gn = el('span', 'gname'); renderRuns(gn, [{ text: gname }], kw); sub.appendChild(gn);
          if (m.giftCount > 1) sub.append(' ×' + m.giftCount);
        }
        info.appendChild(sub);
        // v47（26.3）送禮者頭像（可點開頻道），與其他卡片一致
        row.append(avatar(m, it.name), g, info);
        if (m.jewels) row.appendChild(el('span', 'jw', fmtN(m.jewels) + ' Jewels'));
      } else if (CORE.isMilestone(m)) {
        // v46（T5.5，審查十一 24.6）里程碑（會員訊息帶留言）：會員色卡片。標題列＝頭像、時間碼、名稱、@handle、
        // 「里程碑」與月數／徽章名稱（#header-primary-text／#header-subtext）；下方＝使用者的留言。新會員（沒有留言）維持左側色條列
        const parts = CORE.memberParts(m);
        row = el('div', 'milestone' + (m.deleted ? ' deleted' : ''));
        const hr = el('div', 'ms-head');
        const who = el('div', 'ms-who');
        who.append(tcNode(m), nameNode(it, ''));
        if (m.authorHandle && m.authorHandle !== it.name) who.appendChild(el('span', 'hd', m.authorHandle));
        who.appendChild(el('span', 'bdg member', '里程碑'));
        if (m.deleted) who.appendChild(el('span', 'bdg del', '已刪除'));
        if (parts.head.length) { const t = el('div', 'ms-title'); renderRuns(t, parts.head, kw); who.appendChild(t); }
        hr.append(avatar(m, it.name), who);
        const body = el('div', 'ms-body content'); renderRuns(body, parts.body, kw);
        row.append(hr, body);
      } else if (m.type === T.MEMBERSHIP || m.type === T.MILESTONE) {
        row = el('div', 'msg member-ev' + (m.deleted ? ' deleted' : ''));
        const body = el('div', 'body');
        body.append(tcNode(m), nameNode(it, 'member'), el('span', 'bdg member', m.type === T.MILESTONE ? '里程碑' : '會員'));
        if (m.deleted) body.appendChild(el('span', 'bdg del', '已刪除'));
        const sub = el('div', 'sub content'); renderRuns(sub, m.runs, kw); body.appendChild(sub);
        row.append(avatar(m, it.name), body);
      } else if (m.type === T.RAID) {
        row = el('div', 'msg raid');
        const body = el('div', 'body');
        body.append(tcNode(m), el('span', 'bdg raid', CORE.raidLabel(m))); // v53（34.2.1）進場／降落到 @…
        const sub = el('div', 'sub content'); renderRuns(sub, m.runs, kw); body.appendChild(sub);
        const ic = el('span', 'av', '✨'); ic.setAttribute('aria-hidden', 'true');
        row.append(ic, body);
      } else if (m.type === T.SYSTEM) {
        row = el('div', 'msg sys');
        const ic = el('span', 'av', 'i'); ic.setAttribute('aria-hidden', 'true');
        const body = el('div', 'body');
        body.appendChild(tcNode(m));
        const c = el('span', 'content'); renderRuns(c, m.runs, kw); body.appendChild(c);
        row.append(ic, body);
      } else {
        row = el('div', 'msg' + (m.deleted ? ' deleted' : ''));
        const body = el('div', 'body');
        head(body, it);
        const c = el('span', 'content'); renderRuns(c, m.runs, kw); body.appendChild(c);
        row.append(avatar(m, it.name), body);
      }
      row.dataset.id = m.id;
      if (m.id === S.currentId) row.classList.add('current');
      // F-18：選了剪輯版時，剪輯版中沒有的訊息淡色顯示並標示
      if (S.ver !== 'v1' && (m.phase || 'live') === 'live' && CORE.versionOffset(m, S.ver) == null) {
        row.classList.add('cut');
        row.appendChild(el('span', 'bdg cut', '剪輯版中不存在'));
      }
      // v52（T6.3，33.3）「📌 置頂」膠囊：每則標示置頂時間與「已取消」
      if (S.f.pill === 'pin') {
        const meta = el('div', 'pin-meta', '置頂 ' + CORE.fmtClock(C.pinnedTime(m) || m.pinnedAt || m.timestampAbs, S.refMs) + (m.unpinnedAt ? '・已取消' : ''));
        row.insertBefore(meta, row.firstChild);
      }
      return row;
    }

    // 內嵌面板 → top frame（只送給 youtube.com）
    function toTop(msg) {
      if (!(embed && root.parent && root.parent !== root)) return false;
      try { root.parent.postMessage(Object.assign({ __ytcas: true }, msg), parentOrigin); } catch (_) { return false; }
      return true;
    }
    function seek(seconds) {
      if (!popout && toTop({ type: C.FM.SEEK_TO, seconds })) return; // T5：由 top frame 執行跳轉（彈出視窗沒有播放器）
      root.open('https://www.youtube.com/watch?v=' + encodeURIComponent(S.videoId) + '&t=' + Math.max(0, seconds) + 's', '_blank', 'noopener');
    }

    // ---------------- 套用篩選
    function apply(o) {
      o = o || {};
      const t0 = performance.now();
      const r = CORE.filter(S.items, S.f);
      S.counts = r.counts;
      // v52（T6.3，審查十一 33.3）「📌 置頂」：這場所有置頂過的訊息（依第一次置頂時間），套用同樣的使用者／關鍵字篩選；不分段、不同步
      const pinR = CORE.filter(pinItems(), Object.assign({}, S.f, { pill: 'all' }));
      S.counts.pin = pinR.counts.all;
      // v44（T5.3 (K)）VOD 模式（v1）：清單依同步用的時間排序（live 來源的訊息以校正值換算），同步點才涵蓋所有訊息
      let list = r.list;
      const pinMode = S.f.pill === 'pin';
      if (pinMode) list = pinR.list.slice().sort((a, b) => (a.m.pinnedAt || 0) - (b.m.pinnedAt || 0));
      else if (vodOrder()) {
        if (!S.cal || Math.abs(S.calN - S.items.length) > Math.max(50, S.calN * 0.05)) { S.cal = CORE.vodCalibration(S.items.map((x) => x.m), S.stream); S.calN = S.items.length; }
        list = CORE.sortForVod(list, S.ver, S.cal);
      } else {
        // v45（21.3）頁面狀態提示一律在最上方（不混在時間軸裡）；v51（T6.2，32.9）直播／待機室也依 phase 分段、段內順序不變
        list = CORE.sortByPhase(list);
      }
      S.sortedVod = vodOrder();
      // 列的 key：訊息用 id；分隔線用 phase 名稱＋出現序號（量測高度快取以 key 為準）
      const entries = pinMode ? list.map((it) => ({ kind: 'msg', it })) : CORE.withPhaseDividers(list);
      let seq = 0;
      // v46（24.7）跨日分隔線：'day:' 日期＋序號（同一天可能在不同段各出現一次）
      for (const e of entries) e.key = e.kind === 'phase' ? 'ph:' + e.phase + ':' + (seq++) : e.kind === 'day' ? 'day:' + e.day + ':' + (seq++) : (pinMode ? 'pin:' : '') + e.it.m.id;
      S.timings.filterMs = performance.now() - t0;
      for (const p of CORE.PILLS) {
        const b = pillBtn[p];
        b.setAttribute('aria-selected', String(S.f.pill === p));
        b.querySelector('.num').textContent = fmtN(S.counts[p]);
        if (p === 'all') b.setAttribute('aria-label', '全部訊息 ' + fmtN(S.counts.all));
      }
      S.entries = entries; S.points = null;
      if (S.mode === 'sync') o = Object.assign({}, o, { toBottom: false });
      S.vl.set(entries, o);
      showEmpty(entries.length ? null : (S.items.length ? 'nomatch' : 'none'));
      setResume(S.mode === 'sync' ? S.syncPaused : !(S.vl.follow || !entries.length));
      renderMeta();
      if (S.mode === 'sync' && !pinMode) doSync(false);
    }
    // v52（33.3）置頂的索引（S.pinned 改變時重建）
    function pinItems() {
      if (S.pinSrc !== S.pinned || !S.pinCache) { S.pinSrc = S.pinned; S.pinCache = (S.pinned || []).map((m) => CORE.indexMessage(m, S.channels)); }
      return S.pinCache;
    }

    // ---------------- T5：時間軸同步（F-08）
    // v45（T5.4，審查十一 20.2）直播：目標＝牆上時間錨點 A + currentTime − 同步微調；本頁沒量過 A → target: null（不同步、提示先回到最新）。
    // 不再沿用其他分頁或其他時間記下的基準（currentTime 的起點每次載入可能不同）
    const syncOpts = () => ({ ver: S.ver, shift: S.link ? S.link.shift : 0, points: S.points, baseline: S.baseline, cal: vodOrder() ? S.cal : null,
      latency: S.latency, wallA: S.wallA,
      target: S.clock && S.clock.live && S.mode === 'sync' ? CORE.wallTarget(S.clock, S.wallA, S.latency) : undefined });
    // v45（審查十一 21.1）直播中：不是待機室（預定時間未到／等待開播確認）、也還沒結束
    // v46（第 23 節第 2 點）待機室判定改用 CORE.isWaitingRoom：場次還沒載入、或沒有開播／預定時間但訊息全是 pre 也算待機室
    const waiting = () => CORE.isWaitingRoom(S.stream, S.items);
    function onAir() {
      if (waiting()) return false;
      return !(S.stream && S.stream.endedAt != null);
    }
    // 依播放器時間與場次決定模式：待機室一律 tail（不論播放器回報 live 與否）；VOD → sync；直播在最新或不在直播中 → tail
    function wantMode() {
      if (!S.clock || waiting()) return 'tail';
      if (S.offline) return 'tail'; // v56（38.4）主播斷線：沒有影片可對照，顯示最新
      if (!S.clock.live) return 'sync';
      return !onAir() || CORE.atLiveEdge(S.clock, C.PANEL.LIVE_EDGE_SEC, S.baseline, S.wallA, C.PANEL.ANCHOR_EDGE_SEC) ? 'tail' : 'sync';
    }
    function setMode(mode) {
      if (mode === S.mode) return false;
      S.mode = mode; S.syncPaused = false;
      if (mode === 'tail') { setCurrent(null); setHint(''); S.diag.target = null; S.diag.targetMsg = null; resume.textContent = '↓ 恢復自動捲動'; S.vl.toBottom(); }
      else resume.textContent = '↓ 回到播放位置';
      setResume(false);
      renderSub(); // 同步微調只在直播倒轉時顯示
      return true;
    }
    // 「藍框提早／延後 N 秒」：提早＝−直播延遲
    function latLabel() {
      const N = Math.round(-S.latency * 10) / 10;
      return N === 0 ? '0 秒' : '藍框' + (N > 0 ? '提早 ' : '延後 ') + Math.abs(N) + ' 秒';
    }

    // ---------------- v44（T5.3 (L)）同步微調（直播延遲）：chrome.storage.local = { byChannel: { 頻道: 秒 }, last: 秒 }
    // v45：改用新的 key（v44 的 'liveSync' 是在錯誤的錨點上校正的，數值不適用，不沿用；記住的基準也不再使用）
    const LS_KEY = 'liveSyncV2';
    const chanKey = () => (S.stream && (S.stream.channelHandle || S.stream.channelId)) || '';
    async function loadLiveSync() {
      try { const r = await chrome.storage.local.get(LS_KEY); S.liveSync = (r && r[LS_KEY]) || {}; } catch (_) { S.liveSync = S.liveSync || {}; }
      applyLatency();
    }
    function applyLatency() {
      const ls = S.liveSync || {};
      const k = chanKey();
      const by = ls.byChannel || {};
      if (k && typeof by[k] === 'number') { S.latency = by[k]; S.latencyFrom = 'channel'; }
      else if (typeof ls.last === 'number') { S.latency = ls.last; S.latencyFrom = 'last'; } // 沒校正過的頻道：用最近一次校正的值
      else { S.latency = C.PANEL.LIVE_LATENCY_DEFAULT_SEC; S.latencyFrom = 'default'; }
      renderSub();
    }
    let lsSave = 0;
    function saveLiveSync(patch) {
      S.liveSync = Object.assign({}, S.liveSync || {}, patch);
      clearTimeout(lsSave);
      lsSave = setTimeout(() => { try { const p = chrome.storage.local.set({ [LS_KEY]: S.liveSync }); if (p && p.catch) p.catch(() => {}); } catch (_) { /* 測試頁 */ } }, 800);
    }
    function shiftLatency(d) {
      S.latency = Math.max(-600, Math.min(600, Math.round((S.latency + d) * 10) / 10));
      S.latencyFrom = 'channel';
      const k = chanKey();
      const by = Object.assign({}, (S.liveSync && S.liveSync.byChannel) || {});
      if (k) by[k] = S.latency;
      // 只保留最近 200 個頻道
      const keys = Object.keys(by); if (keys.length > 200) delete by[keys[0]];
      saveLiveSync({ byChannel: by, last: S.latency });
      renderSub(); S.vl.refresh(); doSync(false);
    }
    // VOD 模式：內嵌面板收到 live: false 的播放器時間，且看的是 v1
    // v45（21.2 第 3 點）後台（獨立分頁）看已結束場次時也依同一規則（排序、校正後的影片時間、超出影片長度不可點），與面板一致
    function vodOrder() {
      if (S.ver && S.ver !== 'v1') return false;
      if (embed) return !!(S.clock && !S.clock.live) && !waiting();
      return !!(S.stream && S.stream.endedAt != null);
    }
    // 影片長度：面板用播放器回報的；後台用場次記錄的版本長度
    function vodDuration() {
      if (embed && S.clock && !S.clock.live && typeof S.clock.duration === 'number') return S.clock.duration;
      const vs = (S.stream && Array.isArray(S.stream.versions)) ? S.stream.versions : [];
      const v = vs.find((x) => x && x.id === (S.ver || 'v1'));
      return v && typeof v.duration === 'number' ? v.duration : null;
    }
    // v43（16.1 (F)）直播倒轉到最早收錄的訊息之前：提示，不要看起來像停著不動
    // v46（第 23 節）kind：'anchor'（先回到最新）／'range'（此時間點之前沒有收錄）；✕ 關閉過的種類本頁不再顯示
    function setHint(text, kind) {
      S.hintKind = text ? kind || 'other' : '';
      const show = !!text && !S.hintOff.has(S.hintKind);
      if (show && hintText.textContent !== text) hintText.textContent = text;
      syncHint.hidden = !show;
    }
    function rowOf(id) {
      for (const n of list.querySelectorAll('.vrow > [data-id]')) if (n.dataset.id === id) return n;
      return null;
    }
    function setCurrent(id) {
      if (id === S.currentId) return;
      const old = S.currentId;
      S.currentId = id;
      if (old) { const n = rowOf(old); if (n) n.classList.remove('current'); }
      if (id) { const n = rowOf(id); if (n) n.classList.add('current'); }
    }
    // 點時間碼：記下被點的訊息與「下一則」的時間（同步點中第一個時間大於它的）
    function pinAt(m, t) {
      if (!S.points) S.points = CORE.syncPoints(S.entries, syncOpts());
      const nx = S.points.find((p) => p.t > t + 0.001);
      S.pin = { id: m.id, t, next: nx ? nx.t : null };
      S.syncPaused = false;
      setCurrent(m.id);
    }
    function doSync(smooth) {
      if (!S.clock || S.mode !== 'sync') return;
      if (!S.points && !S.clock.live) S.points = CORE.syncPoints(S.entries, syncOpts());
      let i = CORE.syncIndex(S.entries, S.clock, syncOpts());
      // v44（T5.3 (K) 4）點時間碼跳轉後：藍框標在被點的那則，直到播放位置越過下一則（或往回超過 5 秒）
      if (S.pin && !S.clock.live) {
        const pi = S.entries.findIndex((e) => e.kind === 'msg' && e.it.m.id === S.pin.id);
        const t = S.clock.currentTime;
        if (pi >= 0 && t >= S.pin.t - 5 && (S.pin.next == null || t < S.pin.next)) i = pi;
        else S.pin = null;
      }
      setCurrent(i >= 0 ? S.entries[i].it.m.id : null);
      S.diag.target = S.clock.live ? CORE.wallTarget(S.clock, S.wallA, S.latency) : null;
      S.diag.targetMsg = i >= 0 ? S.entries[i].it.m.timestampAbs : null;
      let hint = '';
      // v45（20.2 第 4 點）進入頁面時就不在最新、本頁沒量過錨點：提示先回到最新一次；清單不動
      if (S.clock.live && S.wallA == null) {
        setHint('請先點播放器的「直播」回到最新一次，藍框才能對齊（本頁還沒量過直播的時間基準）', 'anchor');
        return;
      }
      if (S.clock.live && i < 0 && S.entries.length) {
        const firstLive = S.entries.find((e) => e.kind === 'msg' && CORE.phaseOf(e.it.m) === 'live');
        if (firstLive) hint = '此時間點之前沒有收錄（最早 ' + CORE.fmtClock(firstLive.it.m.timestampAbs, S.refMs) + '）';
      }
      setHint(hint, 'range');
      if (!S.syncPaused && S.entries.length) S.vl.reveal(Math.max(0, i), smooth);
    }
    // v56（T6.6，審查十一 38.4）直播離線（主播斷線）：播放器的 currentTime 停住、徽章不是最新 → v55 以前被判為倒轉，
    // 面板停在斷線那一刻。只用時間判斷（離線畫面的元件待實機確認）：直播中、播放器沒回報暫停、沒有 seek，
    // currentTime 超過 OFFLINE_STALL_MS 不前進 → 離線；之後前進超過 OFFLINE_RESUME_SEC → 恢復、清掉錨點重新取得。
    // 使用者暫停或跳轉 → 不是離線（倒轉模式照舊）
    // v59（審查十一 40.2 第 4 點、40.3）實機：面板剛建立、或新頁面載入中（currentTime 0）時被判為離線，幾百毫秒後又恢復。
    // 「8 秒不前進」改為在本面板看到播放器**真的開始播放**之後才開始計算：currentTime > 0、沒暫停、沒 seek，
    // 且比上一次回報前進了。之前（載入中、面板建立時沿用的舊時間）一律不判斷。
    // 限制：面板建立時直播已經斷線 → 恢復播放前不會顯示離線（顯示照舊）
    function trackOffline(seeked) {
      const P = C.PANEL, c = S.clock;
      if (!c.live || !onAir()) { S.stall = null; S.playSeen = false; S.playPrev = null; if (S.offline) setOffline(false); return; }
      if (!S.playSeen) {
        const p = S.playPrev;
        S.playPrev = c.paused || seeked ? null : { t: c.currentTime };
        if (p && !c.paused && !seeked && c.currentTime > 0 && c.currentTime > p.t) S.playSeen = true;
        S.stall = null;
        return;
      }
      if (!S.stall || seeked || c.paused) {
        S.stall = { t: c.currentTime, since: c.at };
        if (S.offline && (seeked || c.paused)) setOffline(false);
        return;
      }
      if (c.currentTime - S.stall.t > P.OFFLINE_RESUME_SEC) {
        S.stall = { t: c.currentTime, since: c.at };
        if (S.offline) setOffline(false);
      } else if (!S.offline && c.at - S.stall.since >= P.OFFLINE_STALL_MS) setOffline(true);
    }
    function setOffline(on) {
      S.offline = on;
      const ms = on ? 0 : Math.max(0, Date.now() - (S.offlineAt || Date.now()));
      if (on) { S.offlineAt = Date.now(); S.syncPaused = false; }
      else { S.anchor = null; S.wallA = null; S.wallSamples = []; S.offlineAt = null; } // 恢復：依現有規則重新取得錨點
      if (probeOn('P4')) diagSend({ ts: Date.now(), probe: 'P4', kind: 'live-offline', ctx: { env: 'panel', videoId: S.videoId }, data: on ? { offline: true } : { offline: false, ms } });
    }
    function onClock(c) {
      if (!c || typeof c.currentTime !== 'number' || !Number.isFinite(c.currentTime)) return;
      const first = !S.clock;
      const prev = S.clock;
      const liveChanged = !!S.clock && !!S.clock.live !== !!c.live;
      const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
      S.clock = { currentTime: c.currentTime, paused: !!c.paused, duration: num(c.duration), seekStart: num(c.seekStart), seekEnd: num(c.seekEnd),
        live: !!c.live, at: num(c.at) || Date.now(), liveHead: c.liveHead === true || c.liveHead === false ? c.liveHead : null,
        badge: typeof c.badge === 'string' ? c.badge.slice(0, 16) : null, urlT: c.urlT === true, seeks: num(c.seeks) };
      let anchorEv = ''; // v47（26.2）P10 事件
      // v43（T5.2，審查十一 16.3）使用者在播放器上跳轉 → 視為要求重新跟隨，解除「同步暫停」。
      // 依據：top 的 seeked 累計次數（seeks）有變化；或播放位置與預期（上一次＋經過時間）差超過 SEEK_JUMP_SEC（seeked 沒觸發時的後備）
      let seeked = false;
      const seeks = num(c.seeks);
      if (seeks != null) { if (S.lastSeeks != null && seeks !== S.lastSeeks) { seeked = true; S.diag.seeks++; } S.lastSeeks = seeks; }
      if (!seeked && prev && !first) {
        const expect = prev.currentTime + (prev.paused ? 0 : (S.clock.at - prev.at) / 1000);
        if (Math.abs(S.clock.currentTime - expect) > C.PANEL.SEEK_JUMP_SEC) { seeked = true; S.diag.jumps++; }
      }
      if (seeked) S.syncPaused = false;
      trackOffline(seeked);
      // v43（16.1 (F)）在最新時本來就有的延遲（基準）
      if (S.clock.live) S.baseline = CORE.nextBaseline(S.baseline, S.clock, C.PANEL.LIVE_EDGE_SEC, C.PANEL.BASELINE_DRIFT);
      else S.baseline = null;
      // F-18：VOD 依影片長度自動選版本（使用者手動選過就不改）
      if (!S.clock.live && !S.verManual && S.stream && Array.isArray(S.stream.versions) && S.stream.versions.length > 1) {
        const v = CORE.pickVersion(S.stream.versions, S.clock.duration);
        if (v && v !== S.ver) { S.ver = v; S.points = null; renderSub(); S.vl.refresh(); }
      }
      // v45（21.1）待機室（還沒開播）時播放器也可能回報 live：不做時間軸同步，一律跟隨到底
      // v46（第 23 節）不論播放器回報 live 與否（預告／倒數影片 currentTime 會走、徽章「非最新」）
      // v45（T5.4，審查十一 20.2）牆上時間錨點：每次回到最新（從倒轉回來、或在最新時跳轉）重新量；
      // 在最新、播放中時每秒取一個樣本（最多 60 個），A＝中位數。倒轉中不更新。
      // 已知是待機室時不量（還沒開播，沒有意義）；場次還在載入時照常量（模式維持 tail，載入後若是直播即可使用）
      // v47（T5.6，審查十一 26.2）有效條件與作廢規則見 CORE.anchorStep：徽章「最新」且播放中穩定 3 秒、期間沒有 seek；
      // 採用後 5 秒內被 seek 到非最新就作廢並重新提示；網址帶 t= 時等使用者點過「直播」或穩定 10 秒
      // v56（38.4）離線期間不取樣、不採用錨點（恢復時 trackOffline 已清掉錨點，依現有規則重新取得）
      if (S.offline) { /* 錨點凍結 */ }
      else if (S.clock.live && !(S.stream && waiting())) {
        if (!S.anchor || liveChanged) S.anchor = CORE.anchorInit(c.urlT === true);
        // v50（T6.1，審查十一 30.4）面板 iframe 重建（版面切換）：沿用 top 記住的本頁錨點（同一部影片、同一個播放器），
        // 不必重新等「最新且穩定」；之後在最新時照常重新取樣
        if (S.anchor.wallA == null && S.anchor.acceptedAt == null && !S.anchor.fromTop && typeof c.anchorA === 'number' && Number.isFinite(c.anchorA)) {
          S.anchor = Object.assign({}, S.anchor, { wallA: c.anchorA, strict: false, fromTop: true });
          S.wallA = c.anchorA;
          anchorEv = 'anchor-top';
        }
        const acc0 = S.anchor.acceptedAt, wa0 = S.anchor.wallA;
        const r = CORE.anchorStep(S.anchor, S.clock, { seeked, edge: CORE.atLiveEdge(S.clock, C.PANEL.LIVE_EDGE_SEC, S.baseline, S.anchor.wallA, C.PANEL.ANCHOR_EDGE_SEC),
          stableMs: C.PANEL.ANCHOR_STABLE_MS, guardMs: C.PANEL.ANCHOR_GUARD_MS, strictMs: C.PANEL.ANCHOR_URL_T_MS, maxN: C.PANEL.WALL_ANCHOR_SAMPLES });
        S.anchor = r.state; S.wallA = r.state.wallA; S.wallSamples = r.state.samples;
        // 錨點改變（採用、作廢）→ 告訴 top 記住（面板 iframe 重建後由 VOD_TIME 的 anchorA 交回）
        if (embed && r.state.wallA !== wa0 && (r.state.wallA == null || S.lastSentA == null || Math.abs(r.state.wallA - S.lastSentA) >= 250)) {
          S.lastSentA = r.state.wallA;
          toTop({ type: C.FM.LIVE_ANCHOR, wallA: r.state.wallA });
        }
        if (r.invalidated) S.hintOff.delete('anchor'); // 作廢：重新顯示「請先點直播…」（即使先前按過 ✕）
        anchorEv = r.invalidated ? 'anchor-void' : r.state.acceptedAt != null && r.state.acceptedAt !== acc0 ? 'anchor-ok' : seeked ? 'live-seek' : anchorEv;
      } else { S.anchor = null; S.wallSamples = []; S.wallA = null; S.lastWallAt = 0; }
      // v50（30.4）模式在錨點更新之後決定（wantMode 依錨點判斷是否在最新：沿用 top 的錨點、作廢都在同一次生效）
      const mode = wantMode();
      if (setMode(mode)) { /* 已切換 */ } else if (seeked && mode === 'sync') setResume(false);
      if (S.offline) setHint('主播連線中斷，顯示最新訊息', 'offline');
      else if (S.hintKind === 'offline') setHint('');
      else if (seeked && mode === 'tail' && S.clock.live) S.vl.toBottom(); // 跳回最新：回到跟隨到底
      // seekEnd 前進速度（連線狀態參考用；同步不使用 seekEnd）
      if (S.clock.live) {
        if (prev && prev.live && typeof prev.seekEnd === 'number' && typeof S.clock.seekEnd === 'number') {
          const dt = (S.clock.at - prev.at) / 1000;
          if (dt > 0.2 && dt < 10) { const r = (S.clock.seekEnd - prev.seekEnd) / dt; S.seekEndRate = S.seekEndRate == null ? r : S.seekEndRate * 0.9 + r * 0.1; }
        }
      } else S.seekEndRate = null;
      // 時間碼的可點與文字依 clock 而定：重新繪製可見列；VOD 排序改變時重新套用（T5.3 (K)）
      if (vodOrder() !== S.sortedVod && !S.loading) apply({ reset: true });
      else if (first || liveChanged || anchorEv === 'anchor-ok' || anchorEv === 'anchor-void' || anchorEv === 'anchor-top') S.vl.refresh(); // v47：錨點採用／作廢 → 時間碼可點與否改變
      if (mode === 'sync') doSync(!first && !seeked);
      if (S.clock.live && embed) { if (anchorEv) p10Tick(anchorEv); p10Tick(); }
    }

    // ---------------- T5：版本（F-18）與連結影片（F-18 第 6 點）
    function renderSub() {
      const vers = (S.stream && Array.isArray(S.stream.versions)) ? S.stream.versions : [];
      verPick.textContent = '';
      if (vers.length > 1 && !S.link) {
        for (const v of vers) {
          const o = el('option', null, (v.label || v.id) + (typeof v.duration === 'number' ? ' ' + CORE.fmtDur(v.duration) : ''));
          o.value = v.id;
          verPick.appendChild(o);
        }
        verPick.value = S.ver;
        verPick.hidden = false;
      } else verPick.hidden = true;
      if (S.link) {
        const sh = S.link.shift;
        linkText.textContent = '同步原始場次「' + ((S.stream && S.stream.title) || S.link.orig) + '」・時間差 ' + (sh >= 0 ? '+' : '−') + Math.abs(sh) + ' 秒';
        linkBox.hidden = false;
      } else linkBox.hidden = true;
      // v45（審查十一 21.1）只在「直播中且倒轉（sync）」顯示：待機室（還沒開播、等待開播）、已結束、VOD、在最新時都隱藏
      const showLat = !!(embed && S.clock && S.clock.live && S.mode === 'sync' && onAir());
      if (showLat) {
        latText.textContent = '同步微調：' + latLabel() + (S.latencyFrom === 'channel' ? '（本頻道）' : S.latencyFrom === 'last' ? '（沿用上次）' : '');
        latText.title = '藍框標的訊息比畫面內容舊（畫面已經演到、藍框還沒到）→ 按 +；藍框標的訊息比畫面內容新（畫面還沒演到）→ 按 −';
      }
      latBox.hidden = !showLat;
      sub.hidden = verPick.hidden && linkBox.hidden && latBox.hidden;
    }
    let linkSave = 0;
    function shiftLink(d) {
      if (!S.link) return;
      S.link.shift = Math.round((S.link.shift + d) * 10) / 10;
      S.points = null;
      renderSub();
      S.vl.refresh();
      doSync(false);
      clearTimeout(linkSave);
      linkSave = setTimeout(() => {
        try {
          const p = chrome.runtime.sendMessage({ type: RT.LINK_VIDEO, videoId: S.link.orig, linkedVideoId: S.videoId, offsetShift: S.link.shift });
          if (p && p.catch) p.catch(() => {});
        } catch (_) { /* 測試頁 */ }
      }, 800);
    }

    // ---------------- T5：收錄狀態與 F-12 說明
    let noteTimer = 0;
    function renderNote() {
      // v52（33.1 第 6 點）降落彈出視窗的提示優先（按 × 關掉後回到收錄狀態的說明）
      const n = S.extNote && S.noteDismissed !== S.extNote ? { text: S.extNote, tone: 'info', sticky: true } : CORE.captureNote(S.capture);
      clearTimeout(noteTimer);
      const key = n ? n.text : '';
      S.noteKey = key;
      if (!n || S.noteDismissed === key) { note.hidden = true; return; }
      noteText.textContent = n.text;
      note.className = 'p-note ' + n.tone;
      note.hidden = false;
      if (!n.sticky) noteTimer = setTimeout(() => { note.hidden = true; }, 10000);
    }

    // 一次性的提示（用同一個 p-note 列，10 秒後隱藏；之後的收錄狀態會覆蓋它）
    function showNotice(text, tone) {
      clearTimeout(noteTimer);
      S.noteKey = 'notice:' + text;
      noteText.textContent = text;
      note.className = 'p-note ' + (tone || 'info');
      note.hidden = false;
      noteTimer = setTimeout(() => { note.hidden = true; }, 10000);
    }

    function showEmpty(kind) {
      empty.hidden = !kind;
      if (!kind) return;
      empty.textContent = '';
      const map = {
        loading: ['⏳', '正在載入聊天紀錄…', ''],
        none: ['💬', '還沒有訊息', '有人留言後會顯示在這裡'],
        nomatch: ['🔍', '找不到符合的訊息', '試試其他關鍵字，或清除篩選'],
        nostream: ['📂', '還沒有收錄任何場次', '在 YouTube 開著有聊天室的影片，訊息就會自動收錄'],
        error: ['⚠', '無法讀取聊天紀錄', '請重新開啟此頁'],
      }[kind];
      const ico = el('span', 'ico', map[0]); ico.setAttribute('aria-hidden', 'true');
      empty.append(ico, el('b', null, map[1]));
      if (map[2]) empty.appendChild(el('span', null, map[2]));
    }

    function renderMeta() {
      meta.textContent = '';
      const s = S.stream;
      if (!s) return;
      // v47（26.1）預定開播時間在未來 → 待機室（不論 startedAt）；已降級的 startedAt 視同沒有
      const eff = C.effectiveStart(s);
      // v57.1（39.1.3）沒有結束時間、最後一則超過 12 小時 → 不是紅點「直播中」，標「狀態不明」
      const stale = CORE.staleLive(s, Date.now());
      const liveNow = s.isLive && s.endedAt == null && eff != null && !stale;
      if (liveNow) { const d = el('span', 'live-dot'); d.setAttribute('aria-hidden', 'true'); meta.appendChild(d); }
      const status = stale ? '狀態不明' : liveNow ? '直播中' : C.isFutureScheduled(s) ? '待機室' : s.startPending ? '等待開播' : (eff == null && s.scheduledStartAt) ? '待機室' : s.endedAt ? '已結束' : '';
      const parts = [];
      if (embed && status) parts.push(status);
      if (!embed) parts.push(s.title || s.videoId);
      if (!embed && stale) parts.push('狀態不明');
      parts.push(fmtN(S.items.length) + ' 則');
      meta.append(parts.join(' · '));
      meta.title = parts.join(' · ');
    }

    // ---------------- 載入
    let loadSeq = 0;
    async function load(videoId) {
      const my = ++loadSeq;
      // T5.1（13.3）：載入期間 S.loading 必須為 true。v41 以前重新載入時沒有設，載入中收到的推播寫進即將被覆蓋的清單而遺失
      if (S.videoId !== (videoId || '')) S.pendingPush = [];
      S.loading = true;
      S.diag.loads++;
      S.videoId = videoId || '';
      S.items = []; S.byId = new Map(); S.pinned = []; S.stream = null; S.pinOpen = false;
      S.currentId = null; S.syncPaused = false; S.entries = []; S.points = null; S.cal = null; S.calN = 0; S.pin = null;
      renderPin();
      S.vl.set([], { reset: true });
      showEmpty('loading');
      if (!embed && S.videoId && root.history && root.history.replaceState) {
        try { const u = new URL(location.href); u.searchParams.set('v', S.videoId); history.replaceState(null, '', u); } catch (_) { /* 略過 */ }
      }
      if (!S.videoId) { showEmpty(embed ? 'none' : 'nostream'); S.loading = false; return; }
      try {
        const t0 = performance.now();
        // T5（F-18 第 6 點）：內嵌面板看的是某場的連結影片（剪輯版重新上傳）→ 載入原始場次，以時間差同步
        S.link = null;
        let dataVid = S.videoId;
        if (embed && !(await DB.getStream(S.videoId))) {
          const hit = CORE.findLinkedStream(await DB.listStreams(), S.videoId);
          if (hit) { S.link = { orig: hit.stream.videoId, shift: Number(hit.link.offsetShift) || 0, label: hit.link.label || '' }; dataVid = hit.stream.videoId; }
        }
        if (my !== loadSeq) return;
        const [stream, msgs, pinned] = await Promise.all([DB.getStream(dataVid), DB.queryMessages(dataVid), DB.queryPinned(dataVid)]);
        if (my !== loadSeq) return;
        S.timings.queryMs = performance.now() - t0;
        S.stream = stream || { videoId: S.videoId };
        S.long = CORE.isLongStream(S.stream);
        // v45（21.3）日期顯示：不是今天就一律顯示月／日（v44 以開播日為準，待機室跨日時同一段有的有日期、有的沒有）
        S.refMs = Date.now();
        const handles = new Set();
        for (const m of msgs) if (m.authorHandle) handles.add(m.authorHandle);
        for (const p of pinned) if (p.authorHandle) handles.add(p.authorHandle);
        S.channels = await DB.getChannels(Array.from(handles));
        if (my !== loadSeq) return;
        const t1 = performance.now();
        S.items = msgs.map((m) => CORE.indexMessage(m, S.channels));
        S.avatars = new Map();
        S.items.forEach((it, i) => { indexIds(it.m, i); rememberAvatar(it.m); });
        S.timings.indexMs = performance.now() - t1;
        S.pinned = CORE.dedupePinned(pinned);
        renderPin();
        S.ver = 'v1'; S.verManual = false; S.points = null;
        if (S.liveSync) applyLatency(); // 頻道已知：套用該頻道的同步微調（v44）
        renderSub();
        S.loading = false;
        S.diag.dbCount = msgs.length;
        // 載入期間收到的推播：資料庫快照之後的才補上（upsert 以 id／別名去重，不會重複計數）
        if (S.pendingPush.length) { const pend = S.pendingPush; S.pendingPush = []; upsert(pend); }
        const liveNow = S.stream.isLive && S.stream.endedAt == null && !CORE.staleLive(S.stream, Date.now());
        // T5.1：時間軸同步中（播放器時間比資料先到）不覆寫「↓ 回到播放位置」
        if (S.mode !== 'sync') resume.textContent = embed || liveNow ? '↓ 恢復自動捲動' : '↓ 跳到最新';
        apply({ reset: true, toBottom: embed || liveNow, toTop: !(embed || liveNow) });
        if (typeof opts.onLoaded === 'function') try { opts.onLoaded(S.videoId, msgs.length); } catch (_) { /* ignore */ } // v57（T7-a）側欄標示目前場次
        // v46（第 23 節）播放器時間比資料先到時，模式是在場次未知時決定的：載入後依場次重新決定（待機室的播放器可能之後不再回報）
        if (S.clock) setMode(wantMode());
        setCurrentCount();
        S.timings.firstScreenMs = performance.now() - t0;
        // v64（T6-e）第一次載入完成的時間交給 top（P4／P6 記錄，查面板空白；只有數字）
        if (!S.loadedSent) {
          S.loadedSent = true;
          toTop({ type: C.FM.PANEL_LOADED, queryMs: S.timings.queryMs, indexMs: S.timings.indexMs, firstScreenMs: S.timings.firstScreenMs,
            sinceStartMs: performance.now(), n: S.items.length });
        }
      } catch (e) {
        console.warn('[ytcas] 檢視器載入失敗', C.asciiOnly(e && e.message));
        S.loading = false;
        showEmpty('error');
      }
    }

    const optLabel = (s, n) => {
      const d = s.startedAt || s.scheduledStartAt || s.lastMessageAt;
      return [s.title || s.videoId, d ? new Date(d).toLocaleDateString() : '', fmtN(n != null ? n : s.messageCount || 0) + ' 則'].filter(Boolean).join(' · ');
    };
    async function loadStreamList() {
      try { S.streams = await DB.listStreams(); } catch (_) { S.streams = []; }
      if (!pick) return;
      pick.textContent = '';
      for (const s of S.streams) {
        const o = el('option', null, optLabel(s));
        o.value = s.videoId;
        pick.appendChild(o);
      }
      pick.hidden = !S.streams.length;
    }
    // T4.1（審查十一 5.2）選單筆數：目前場次隨推播更新（以已載入的筆數為準）；其他場次在游標移到選單上或取得焦點時重新查詢
    //（最多每 2 秒一次）。只改選項文字與新增場次，不重建選單，不影響目前的選擇
    function setCurrentCount() {
      if (!pick || !S.videoId) return;
      const o = Array.from(pick.options).find((x) => x.value === S.videoId);
      const s = S.streams.find((x) => x.videoId === S.videoId);
      if (o && s) { const t = optLabel(Object.assign({}, s, S.stream || {}), S.items.length); if (o.textContent !== t) o.textContent = t; }
    }
    let lastListRefresh = 0;
    async function refreshStreamCounts() {
      if (!pick || Date.now() - lastListRefresh < 2000) return;
      lastListRefresh = Date.now();
      let list;
      try { list = await DB.listStreams(); } catch (_) { return; }
      const opts = new Map(Array.from(pick.options).map((o) => [o.value, o]));
      list.forEach((s, i) => {
        const n = s.videoId === S.videoId && !S.loading ? Math.max(S.items.length, s.messageCount || 0) : null;
        let o = opts.get(s.videoId);
        if (!o) { // 新的場次：依清單順序插入
          o = el('option', null, '');
          o.value = s.videoId;
          pick.insertBefore(o, pick.options[i] || null);
        }
        const t = optLabel(s, n);
        if (o.textContent !== t) o.textContent = t;
      });
      S.streams = list;
      pick.hidden = !list.length;
    }
    if (pick) for (const ev of ['pointerenter', 'focus']) pick.addEventListener(ev, () => { refreshStreamCounts(); });

    // ---------------- 推播：新訊息、刪除標記、頻道名稱
    // 推播合併成每 300ms 最多一次；reset：既有訊息內容改變（刪除標記、名稱），可見列需重新繪製
    let pendingApply = 0;
    let pendingReset = false;
    let lastStreamCheck = 0;
    function scheduleApply(reset) {
      if (reset) pendingReset = true;
      if (pendingApply) return;
      pendingApply = setTimeout(() => {
        pendingApply = 0;
        const r = pendingReset; pendingReset = false;
        apply({ toBottom: S.vl.follow, reset: r });
      }, 300);
    }
    // id 與別名（F-14 aliasIds）都對應到清單位置：同一則訊息以不同 id 送來時更新既有那筆，不重複計數（13.3）
    function indexIds(m, i) {
      S.byId.set(m.id, i);
      for (const a of m.aliasIds || []) if (a) S.byId.set(a, i);
    }
    function findIndex(m) {
      let i = S.byId.get(m.id);
      if (i == null) for (const a of m.aliasIds || []) { i = S.byId.get(a); if (i != null) break; }
      return i == null ? null : i;
    }
    function upsert(messages) {
      let added = false;
      for (const m of messages) {
        if (!m || !m.id || m.videoId !== (S.link ? S.link.orig : S.videoId)) continue;
        const it = CORE.indexMessage(m, S.channels);
        rememberAvatar(m);
        const i = findIndex(m);
        // v50（T6.1，30.5）合併後的紀錄（正式 id＋暫時 id 別名）：清單裡兩筆都在 → 移除另一筆；時間改變 → 移到正確位置
        const hits = new Set([m.id, ...(m.aliasIds || [])].map((k) => S.byId.get(k)).filter((x) => x != null));
        if (i != null && (hits.size > 1 || S.items[i].m.timestampAbs !== m.timestampAbs)) {
          for (const k of Array.from(hits).sort((a, b) => b - a)) S.items.splice(k, 1);
          let j = S.items.length;
          while (j > 0 && S.items[j - 1].m.timestampAbs > m.timestampAbs) j--;
          S.items.splice(j, 0, it);
          S.byId = new Map(); S.items.forEach((x, k) => indexIds(x.m, k));
          added = true;
          continue;
        }
        if (i != null) { S.items[i] = it; indexIds(m, i); continue; }
        // 通常是最新的訊息：從尾端往前找插入位置
        let j = S.items.length;
        while (j > 0 && S.items[j - 1].m.timestampAbs > m.timestampAbs) j--;
        S.items.splice(j, 0, it);
        added = true;
        if (j !== S.items.length - 1) { S.byId = new Map(); S.items.forEach((x, k) => indexIds(x.m, k)); } else indexIds(m, j);
      }
      return added;
    }
    // v51（T6.2，審查十一 32.10 第 2 點）可見優先：畫面上還沒有頻道名稱的作者 handle 送給 background，排到解析佇列最前面。
    // 每 3 秒看一次（分頁在背景時不送）；同一組 handle 30 秒內不重送
    let visKey = '', visAt = 0;
    function visibleUnresolved() {
      const out = new Set();
      for (const n of list.querySelectorAll('.vrow > [data-id]')) {
        const i = S.byId.get(n.dataset.id);
        const m = i != null && S.items[i] ? S.items[i].m : null;
        const h = m && m.authorHandle;
        if (h && !(S.channels.get(h) && S.channels.get(h).displayName)) out.add(h);
        if (out.size >= 50) break;
      }
      return Array.from(out);
    }
    function sendVisibleNames() {
      if (!list.isConnected) { clearInterval(S.visTimer); return; } // 已被換掉（重新掛載）
      if (document.hidden || S.loading) return;
      const hs = visibleUnresolved();
      if (!hs.length) return;
      const key = hs.slice().sort().join('\u0001');
      if (key === visKey && Date.now() - visAt < 30000) return;
      visKey = key; visAt = Date.now();
      S.diag.namePrio = (S.diag.namePrio || 0) + 1;
      try { const p = chrome.runtime.sendMessage({ type: RT.RESOLVE_CHANNELS, handles: hs }); if (p && p.catch) p.catch(() => {}); } catch (_) { /* 測試頁、擴充功能重新載入 */ }
    }
    S.visTimer = setInterval(sendVisibleNames, 3000);
    function onRuntime(msg) {
      if (!msg || typeof msg !== 'object') return;
      // v57（T7-a，37.7 第 4 點）場次被刪除（或匯入）：目前這場受影響 → 重新載入（刪除後顯示「沒有資料」）；後台選單重讀
      if (msg.type === RT.STREAMS_CHANGED) {
        const ids = [].concat(msg.deleted || [], msg.imported || []);
        const cur = S.link ? S.link.orig : S.videoId;
        if (pick) { lastListRefresh = 0; refreshStreamCounts(); }
        if (cur && ids.includes(cur)) load(S.videoId);
        return;
      }
      if (msg.type === RT.NEW_MESSAGES && Array.isArray(msg.messages)) {
        S.diag.pushRecv++;
        if (msg.videoId !== (S.link ? S.link.orig : S.videoId)) { S.diag.pushOther++; return; }
        S.lastPushAt = Date.now();
        if (S.loading) { S.diag.pushBuffered++; S.pendingPush.push(...msg.messages); return; }
        S.diag.pushApplied++;
        const changed = msg.messages.some((m) => m && findIndex(m) != null); // 既有訊息更新（例如被刪除）
        if (upsert(msg.messages)) setCurrentCount();
        scheduleApply(changed);
        maybeRefreshStream();
      } else if (msg.type === RT.PINNED_CHANGED && msg.videoId === S.videoId) {
        // v52（33.3）置頂新增或取消：立即重讀（不等 15 秒的場次檢查）
        DB.queryPinned(S.videoId).then((pinned) => { S.pinned = CORE.dedupePinned(pinned); renderPin(); scheduleApply(false); }).catch(() => {}); // 膠囊的置頂數也要更新
      } else if (msg.type === RT.CHANNEL_RESOLVED && msg.handleOrId && msg.displayName) {
        S.channels.set(msg.handleOrId, { handleOrId: msg.handleOrId, displayName: msg.displayName, avatar: msg.avatar });
        let hit = false;
        S.items.forEach((it, i) => { if (it.m.authorHandle === msg.handleOrId) { S.items[i] = CORE.indexMessage(it.m, S.channels); hit = true; } });
        if (hit) scheduleApply(true);
      }
    }
    // 場次資訊（開播／結束時間）變化時重新載入：phase 與 offset 可能已被 background 重算（F-14）
    async function maybeRefreshStream() {
      const now = Date.now();
      if (now - lastStreamCheck < 15000) return;
      lastStreamCheck = now;
      try {
        const [s, pinned] = await Promise.all([DB.getStream(S.videoId), DB.queryPinned(S.videoId)]);
        const old = S.stream || {};
        if (s && (s.startedAt !== old.startedAt || s.endedAt !== old.endedAt || !!s.startPending !== !!old.startPending
          || !!s.scheduledFuture !== !!old.scheduledFuture || !!s.startedAtSuspect !== !!old.startedAtSuspect)) { load(S.videoId); return; }
        if (s) { S.stream = s; renderMeta(); }
        S.pinned = CORE.dedupePinned(pinned); renderPin();
      } catch (_) { /* 下次再試 */ }
    }
    if (root.chrome && chrome.runtime && chrome.runtime.onMessage) chrome.runtime.onMessage.addListener(onRuntime);

    // T5.1（13.1 (B)）推播的後備：收錄中的場次（直播中）超過 15 秒沒有收到推播時，每 5 秒比對資料庫筆數，
    // 有新訊息就以 offset 索引只讀新的部分（offset 未知時才讀整場，最多每 30 秒一次）
    // v43（審查十一 15 節第 2 點）：退讓中（劇院模式，top 的 PANEL_STATE）或分頁隱藏時暫停；比對改用實際筆數（count，只讀索引鍵）；
    // offset 未知只能讀整場時，間隔拉長為 FULL_POLL_MS（messages 沒有 videoId＋timestampAbs 索引，記入 F-20）
    let pollBusy = false, lastFullPoll = 0;
    async function pollNew() {
      if (pollBusy || S.loading || !S.stream || !S.videoId) return;
      if (S.hostPaused || (root.document && document.hidden)) return;
      const s0 = S.stream;
      if (!(s0.isLive && s0.endedAt == null) || Date.now() - S.lastPushAt < 15000) return;
      pollBusy = true;
      try {
        const vid = S.link ? S.link.orig : S.videoId;
        const s = await DB.getStream(vid);
        if (!s) return;
        const known = S.items.length;
        const real = DB.countMessages ? await DB.countMessages(vid) : (s.messageCount || 0);
        S.diag.dbReal = real;
        if (real <= known && (s.lastMessageAt || 0) <= (S.items.length ? S.items[S.items.length - 1].m.timestampAbs : 0)) return;
        S.diag.polls++;
        let fresh;
        let maxOff = null;
        for (let i = S.items.length - 1; i >= 0 && i >= S.items.length - 200; i--) { const o = S.items[i].m.videoOffsetSec; if (typeof o === 'number') { maxOff = maxOff == null ? o : Math.max(maxOff, o); } }
        if (maxOff != null) fresh = await DB.queryMessagesFromOffset(vid, maxOff - 120);
        else {
          if (Date.now() - lastFullPoll < C.PANEL.FULL_POLL_MS) return;
          lastFullPoll = Date.now();
          fresh = await DB.queryMessages(vid);
        }
        if (S.loading || vid !== (S.link ? S.link.orig : S.videoId)) return;
        const before = S.items.length;
        upsert(fresh);
        S.diag.pollAdded += S.items.length - before;
        S.diag.dbCount = real;
        if (S.items.length !== before) { setCurrentCount(); scheduleApply(false); }
      } catch (_) { /* 下次再試 */ } finally { pollBusy = false; }
    }
    setInterval(pollNew, 5000);

    // v49（T6，SPEC 6.2 第 5 點）面板底部被原生互動區（輸入列、置頂列、投票卡）蓋住的高度：整個面板底部留白，
    // 清單與「↓ 恢復自動捲動」都在這個高度之上（清單容器變矮，虛擬列表由 ResizeObserver 重新計算）
    function setBottomInset(px) {
      const v = typeof px === 'number' && Number.isFinite(px) ? Math.max(0, Math.min(2000, Math.round(px))) : 0;
      if (v === S.bottomInset) return;
      S.bottomInset = v;
      panel.style.paddingBottom = v ? v + 'px' : '';
    }

    // ---------------- T5：top frame 的訊息（只接受 youtube.com 的 parent；THEME 由 theme.js 處理）
    function onFrame(e) {
      if (!embed || e.source !== root.parent || e.origin !== parentOrigin) return;
      const d = e.data;
      if (!d || d.__ytcas !== true) return;
      if (d.type === C.FM.VOD_TIME) { S.diag.vodTime++; onClock(d); }
      else if (d.type === C.FM.THEME) S.diag.theme++;
      else if (d.type === C.FM.PANEL_STATE) S.hostPaused = !!d.paused;
      else if (d.type === C.FM.PANEL_INSET) setBottomInset(d.bottom); // v49（T6，6.2 第 5 點）
      // v52（T6.3，33.1 第 6 點）降落後已自動開彈出視窗：一行提示（可關閉；只有固定文字，不帶任何頁面內容）
      else if (d.type === C.FM.PANEL_NOTE && d.kind === 'raid-popout') { S.extNote = '已在彈出視窗繼續收錄原直播（降落後的聊天）'; renderNote(); }
      else if (d.type === C.FM.CAPTURE_STATUS) {
        S.diag.capture++;
        S.capture = { capturing: !!d.capturing, reason: d.reason || null, f12: d.f12 || null, viewMode: d.viewMode || null, policy: d.policy || null, switching: !!d.switching };
        renderNote();
      }
    }
    if (embed) { root.addEventListener('message', onFrame); toTop({ type: C.FM.PANEL_READY }); }

    // ---------------- v44（T5.3，審查十一 18.4）F-20 P9：面板 viewer 本身的記憶體
    // 面板是擴充功能 origin 的 iframe（另一個程序），top 與聊天室框架的 P9 量不到。記錄中且選了 P9 才取樣；只有數字。
    // heap（performance.memory）、DOM 節點、清單筆數（訊息／篩選後列）、虛擬列表實際繪出的列數
    const DG = C.DIAG;
    let diagSt = { active: false };
    let lastP9 = 0;
    if (embed && root.chrome && chrome.storage && chrome.storage.local) {
      try {
        const p = chrome.storage.local.get(DG.STATE_KEY);
        if (p && p.then) p.then((o) => { diagSt = (o && o[DG.STATE_KEY]) || { active: false }; lastP9 = 0; }).catch(() => {});
        if (chrome.storage.onChanged) chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch[DG.STATE_KEY]) { diagSt = ch[DG.STATE_KEY].newValue || { active: false }; lastP9 = 0; } });
      } catch (_) { /* 測試頁 */ }
    }
    const probeOn = (p) => !!diagSt.active && Array.isArray(diagSt.probes) && diagSt.probes.includes(p);
    const p9On = () => probeOn('P9');
    const diagSend = (rec) => { try { const p = chrome.runtime.sendMessage({ type: RT.DIAG_LOG, records: [rec] }); if (p && p.catch) p.catch(() => {}); } catch (_) { /* ignore */ } };
    // v45（T5.4，審查十一 20.2 第 5 點）F-20 P10 直播時鐘：直播中每 10 秒記錄播放器時間（只有數字與徽章代碼），
    // 用來驗證「在最新時 A = now − currentTime × 1000 是否穩定」「currentTime 是否連續」「seekEnd 是否前進」。
    // wallA：這一筆的 now − currentTime × 1000；anchorA：面板目前採用的錨點（中位數）；anchorN：錨點的樣本數
    let lastP10 = 0;
    function p10Sample() {
      const c = S.clock;
      if (!c || !c.live) return null;
      return { now: c.at, currentTime: Math.round(c.currentTime * 1000) / 1000, seekStart: c.seekStart, seekEnd: c.seekEnd,
        badge: c.badge || null, liveHead: c.liveHead, paused: c.paused, mode: S.mode, wallA: Math.round(c.at - c.currentTime * 1000),
        anchorA: S.wallA != null ? Math.round(S.wallA) : null, anchorN: S.wallSamples ? S.wallSamples.length : 0, latency: S.latency,
        // v47（26.2）候選樣本數、作廢次數、嚴格模式（網址帶 t=）、本次 seeked 累計
        anchorCand: S.anchor && S.anchor.cand ? S.anchor.cand.length : 0, anchorVoids: S.anchor ? S.anchor.voids : 0,
        anchorStrict: !!(S.anchor && S.anchor.strict), urlT: c.urlT === true, seeks: typeof c.seeks === 'number' ? c.seeks : null };
    }
    // v47（26.2 第 4 點）事件（seek、錨點採用、錨點作廢）立即記一筆（kind 'live-seek'／'anchor-ok'／'anchor-void'），
    // 用來以時間序列確認「&t= 載入時先在最新、之後才跳」
    function p10Tick(ev) {
      if (!probeOn('P10') || !S.clock) return;
      // 間隔依播放器時間的取樣時刻（at）計算
      if (!ev && Math.abs(S.clock.at - lastP10) < DG.P10_SEC * 1000 - 200) return;
      const d = p10Sample();
      if (!d) return;
      if (!ev) lastP10 = S.clock.at;
      diagSend({ ts: S.clock.at, probe: 'P10', kind: ev || 'live-clock', ctx: { env: 'panel', videoId: S.link ? S.link.orig : S.videoId }, data: d });
    }
    function p9Sample() {
      const pm = (typeof performance !== 'undefined' && performance.memory) || null;
      const mb = (v) => (typeof v === 'number' ? Math.round(v / 104857.6) / 10 : null);
      return { usedJSHeapMB: mb(pm && pm.usedJSHeapSize), totalJSHeapMB: mb(pm && pm.totalJSHeapSize), heapLimitMB: mb(pm && pm.jsHeapSizeLimit),
        domNodes: document.getElementsByTagName('*').length, items: S.items.length, entries: S.entries.length,
        rendered: list.querySelectorAll('.vrow').length, avatars: S.avatars.size, hidden: !!document.hidden, hostPaused: !!S.hostPaused, mode: S.mode };
    }
    function p9Tick(force) {
      if (!p9On()) return;
      const every = Math.max(DG.P9_MIN_MINUTES, Number(diagSt.p9Minutes) || DG.P9_MINUTES) * 60000;
      if (!force && lastP9 && Date.now() - lastP9 < every - 1000) return;
      lastP9 = Date.now();
      const rec = { ts: lastP9, probe: 'P9', kind: 'memory', ctx: { env: 'panel', videoId: S.link ? S.link.orig : S.videoId }, data: p9Sample() };
      try { const p = chrome.runtime.sendMessage({ type: RT.DIAG_LOG, records: [rec] }); if (p && p.catch) p.catch(() => {}); } catch (_) { /* ignore */ }
    }
    if (embed) setInterval(() => p9Tick(false), 15000);

    // ---------------- 啟動
    const ready = (async () => {
      if (embed) await loadLiveSync();
      if (!embed) await loadStreamList();
      let v = S.videoId;
      if (!v && !embed && S.streams.length) v = S.streams[0].videoId;
      if (pick && v) pick.value = v;
      await load(v);
    })();

    return {
      ready, load, state: S, _onRuntime: onRuntime, _sendVisibleNames: sendVisibleNames, _visibleUnresolved: visibleUnresolved, _shiftLatency: shiftLatency, _p9Sample: p9Sample, _p9Tick: p9Tick, _p10Sample: p10Sample, _avatarUrl: (m) => avatarUrl(m), _onFrame: onFrame, _onClock: onClock, _onCapture: (d) => { S.capture = d; renderNote(); }, _refreshStreamCounts: refreshStreamCounts, apply,
      els: { panel, list, pills: pillBtn, user: uField, keyword: kField, search, searchToggle: sToggle, filterTag: fTag, pin, menu, moreBtn, miDel, empty, resume, meta, pick, closeBtn, verPick, linkBox, linkText, note, noteText, latBox, latText, syncHint },
    };
  }

  root.YTCAS_VIEWER = { mount, VList };

  // viewer.html：<main id="app" data-autostart>
  try {
    const app = document.getElementById('app');
    // v60（審查十一 42.5）viewer.html 以頂層頁面開啟（舊網址、舊書籤；不在 iframe、沒有 embed=1）→ 導向 backend.html（保留 ?v=），
    // 避免開到沒有側欄、不會補抓的檢視器
    const to = app && app.hasAttribute('data-autostart') && !app.hasAttribute('data-sessions') && CORE.viewerRedirect
      ? CORE.viewerRedirect(location.href, root.top === root) : null;
    if (to) { location.replace(to); return; }
    if (app && app.hasAttribute('data-autostart')) {
      const q = new URLSearchParams(location.search);
      // v57（T7-a）backend.html：側欄場次清單（data-sessions）由 src/sessions.js 掛上，檢視器不建下拉選單
      root.YTCAS_VIEWER.current = mount(app, { embed: q.get('embed') === '1', host: q.get('host') || '', videoId: q.get('v') || '', noPick: app.hasAttribute('data-sessions'),
        onLoaded: (v, n) => { const s = root.YTCAS_SESSIONS && root.YTCAS_SESSIONS.current; if (s) s.setCurrent(v, n); } });
    }
  } catch (e) { console.warn('[ytcas] 檢視器啟動失敗', C.asciiOnly(e && e.message)); }
})(typeof globalThis !== 'undefined' ? globalThis : self);
