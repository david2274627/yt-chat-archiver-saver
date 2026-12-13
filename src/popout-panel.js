// v61（T6-c，SPEC F-19 第 6 點）彈出式聊天室的優化面板 PoC。
// - 彈出視窗（頂層頁面的 /live_chat，www 與 studio）沒有 ytd-live-chat-frame 外框，F-10 的 clip-path 不適用：
//   面板（檢視器 iframe：viewer.html?embed=1&host=popout&v=…）覆蓋在原生訊息列表（#item-list）的範圍上，
//   上緣＝頂部列下緣（頂部列保留：本套件的開關按鈕、YouTube 的 ⋮ 選單），下緣＝底部互動區頂端（bottomZoneHeight）。
// - 底部互動區（輸入列、`$`、表符選單、投票卡、購買流程）不覆蓋；彈窗展開時面板縮到彈窗上方（與 clipState 相同的規則）。
// - 量測沿用 chat-input.js（measure／create：ResizeObserver、投票搬動、500ms 保底輪詢），CHAT_INPUT_STATE 直接在本頁處理，
//   不經 postMessage。面板開啟時隱藏原生訊息列表與置頂列（visibility，投票卡露出），頂部列不隱藏。
// - 沒有播放器：不送 VOD_TIME（面板一律跟隨最新）；時間碼由面板以新分頁開 watch 頁。
// - 不加 position: fixed（10.1 原則 6）：面板是 body 的 position: absolute 子元素，座標以 renderer 的位置換算。
// 實際結構（彈出視窗的 body 是否捲動、頂部列高度、深色模式屬性）待實機確認；測試頁以同源模擬頁驗證邏輯。
(function (root) {
  'use strict';

  const PANEL_ID = 'ytcas-popout-panel';
  const STYLE_ID = 'ytcas-popout-style';

  // 純函式（測試頁直接呼叫）。o: { m: measure() 的結果, top: 面板上緣（頂部列下緣，px） }；P: C.PANEL
  // 回傳 { mode, top, height, paused }：mode = 'input'（底部互動區上方）／'popup'（彈窗上方）／'none'（沒有輸入區，到底）／
  //   'small'（視窗太矮或剩餘高度 < PANEL_MIN_REMAIN_PX：面板隱藏、原生聊天室還原）
  function layout(o, P) {
    const m = o.m || {};
    const vh = Math.max(0, Math.round(m.vh || 0));
    const top = Math.max(0, Math.min(vh, Math.round(o.top || 0)));
    if (vh < P.COLLAPSE_MIN_H) return { mode: 'small', top, height: 0, paused: true };
    const bz = Math.max(0, Math.min(vh, Math.round(m.bottomZoneHeight || 0)));
    const zoneTop = m.hasInput && bz > 0 ? vh - bz : vh;
    if (m.popupOpen && typeof m.popupTop === 'number') {
      const bottom = Math.max(top, Math.min(Math.round(m.popupTop), zoneTop) - P.POPUP_GAP_PX);
      return { mode: 'popup', top, height: bottom - top, paused: false };
    }
    const height = Math.max(0, zoneTop - top);
    // 剩餘高度不足：`$` 流程進行中不判斷（與嵌入式 remainTooSmall 相同）
    if (m.hasInput && !m.purchase && height < P.PANEL_MIN_REMAIN_PX) return { mode: 'small', top, height: 0, paused: true };
    return { mode: m.hasInput && bz > 0 ? 'input' : 'none', top, height, paused: false };
  }

  // opts: { doc, win, C, S, CI（YTCAS_CHAT_INPUT）, videoId, viewerUrl(videoId) → string, extOrigin,
  //         onLog?(reason, data), onZoneLog?(kind, data), onState?({ on, paused, reason }),
  //         diagSend?(msg) → Promise（v64：頁面診斷框）, PT?（YTCAS_PAGE_TOOLS；省略＝全域） }
  function create(opts) {
    const doc = opts.doc || document;
    const win = opts.win || window;
    const C = opts.C, S = opts.S, CI = opts.CI;
    const P = C.PANEL, FM = C.FM;
    const log = (reason, data) => { try { if (opts.onLog) opts.onLog(reason, data || {}); } catch (_) { /* ignore */ } };
    // v64（T6-e）載入保護與頁面診斷框（src/page-tools.js）
    const PT = opts.PT || root.YTCAS_PAGE_TOOLS || null;
    let guard = null, pageDiag = null;
    const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null);
    const st = { started: false, destroyed: false, on: true, paused: false, reason: null, mode: null, m: null,
      panel: null, viewer: null, ready: false, capture: null, theme: null, themeMo: null, watchdog: 0, ci: null, lastState: '', box: '' };

    const css = () => `
      #${PANEL_ID} { position: absolute; z-index: 2019; box-sizing: border-box; overflow: hidden; margin: 0; padding: 0;
        background: #fff; border: 0; }
      html[dark] #${PANEL_ID} { background: #0f0f0f; }
      #${PANEL_ID}[hidden] { display: none !important; }
      #${PANEL_ID} > iframe { display: block; width: 100%; height: 100%; border: 0; background: transparent; color-scheme: normal; }`;
    function ensureStyle() {
      if (doc.getElementById(STYLE_ID)) return;
      const s = doc.createElement('style');
      s.id = STYLE_ID;
      s.textContent = css();
      (doc.head || doc.documentElement).appendChild(s);
    }

    const visibleRect = (el) => {
      if (!el || !el.getBoundingClientRect) return null;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return null;
      const cs = win.getComputedStyle(el);
      return cs.display === 'none' || cs.visibility === 'hidden' ? null : r;
    };
    // 面板的左右與上緣：renderer 的左右；頂部列可見 → 其下緣，否則 renderer 頂端
    function frameBox() {
      const r = visibleRect(doc.querySelector(S.chat.renderer)) || { left: 0, width: win.innerWidth, top: 0 };
      const h = visibleRect(doc.querySelector(S.chat.header));
      return { left: r.left, width: r.width, top: h ? h.bottom : r.top };
    }

    function mount() {
      if (st.panel) return;
      ensureStyle();
      st.panel = doc.createElement('div');
      st.panel.id = PANEL_ID;
      st.viewer = doc.createElement('iframe');
      st.viewer.className = 'ytcas-viewer';
      st.viewer.setAttribute('title', '優化面板');
      st.viewer.setAttribute('allow', 'clipboard-write'); // v64：面板的「複製診斷結果」
      st.viewer.src = opts.viewerUrl(opts.videoId);
      st.ready = false;
      st.panel.appendChild(st.viewer);
      (doc.body || doc.documentElement).appendChild(st.panel);
      if (PT) {
        guard = PT.loadGuard({ doc, win, container: st.panel, iframe: st.viewer, makeSrc: () => opts.viewerUrl(opts.videoId),
          timeoutMs: opts.loadTimeoutMs || P.LOAD_TIMEOUT_MS, maxRetries: P.LOAD_RETRIES,
          log: (r, d) => log(r === 'ready' ? 'panel-ready-time' : 'panel-' + r, Object.assign({ hidden: !!doc.hidden }, d)),
          onGiveUp: () => close('load-failed') });
        guard.begin();
      }
      log('panel-open', {});
      if (autoDiag) autoDiag.check(opts.videoId); // v65
    }
    function unmount(why) {
      if (!st.panel) return;
      if (guard) { guard.destroy(); guard = null; }
      if (pageDiag) { pageDiag.destroy(); pageDiag = null; }
      if (autoDiag) autoDiag.reset();
      st.panel.remove();
      st.panel = null; st.viewer = null; st.ready = false; st.box = '';
      const s = doc.getElementById(STYLE_ID);
      if (s) s.remove();
      log('panel-close', { reason: why || '' });
    }

    function current() {
      const m = st.m;
      if (m && Math.abs((m.vh || 0) - win.innerHeight) <= P.INPUT_STALE_PX) return m;
      return CI.measure(doc, win, S, C); // 還沒收到或已過期：直接量（同一頁，不用等）
    }
    function apply(why) {
      if (st.destroyed) return;
      if (!st.on) {
        if (st.ci) st.ci.setHidden(false);
        unmount(why);
        setState(false, null);
        return;
      }
      mount();
      const box = frameBox();
      const L = layout({ m: current(), top: box.top }, P);
      if (L.mode !== st.mode) { log('layout', { mode: L.mode, why: why || '' }); st.mode = L.mode; }
      if (L.paused) {
        st.panel.hidden = true;
        st.ci.setHidden(false);
      } else {
        const sx = win.scrollX || 0, sy = win.scrollY || 0;
        const key = [Math.round(box.left + sx), Math.round(L.top + sy), Math.round(box.width), Math.max(0, L.height)].join(',');
        if (key !== st.box) {
          st.box = key;
          const [l, t, w, h] = key.split(',');
          Object.assign(st.panel.style, { left: l + 'px', top: t + 'px', width: w + 'px', height: h + 'px' });
        }
        st.panel.hidden = L.height <= 0;
        st.ci.setHidden(true);
      }
      setState(true, L.paused ? 'small' : null);
    }
    function setState(on, reason) {
      const paused = !!reason;
      if (paused !== st.paused) { log(paused ? 'panel-pause' : 'panel-resume', { reason }); toViewer({ type: FM.PANEL_STATE, paused }); }
      st.paused = paused; st.reason = reason;
      const key = JSON.stringify([on, paused, reason]);
      if (key === st.lastState) return;
      st.lastState = key;
      try { if (opts.onState) opts.onState({ on, paused, reason }); } catch (_) { /* ignore */ }
    }

    // ---------------------------------------------------------------- 面板 iframe
    function viewerTargets() {
      const out = [];
      try { const o = new URL(st.viewer.src).origin; if (o && o !== 'null') out.push(o); } catch (_) { /* ignore */ }
      if (opts.extOrigin && !out.includes(opts.extOrigin)) out.push(opts.extOrigin);
      return out;
    }
    function viewerOriginOk(origin) {
      if (!st.viewer) return false;
      try { if (origin === new URL(st.viewer.src).origin) return true; } catch (_) { /* ignore */ }
      return !!opts.extOrigin && origin === opts.extOrigin;
    }
    function toViewer(msg) {
      if (!st.viewer || !st.viewer.contentWindow || !st.ready) return;
      const data = Object.assign({ __ytcas: true }, msg);
      for (const t of viewerTargets()) { try { st.viewer.contentWindow.postMessage(data, t); } catch (_) { /* ignore */ } }
    }
    const ytTheme = () => (doc.documentElement.hasAttribute('dark') ? 'dark' : 'light');
    function sendTheme(force) {
      const t = ytTheme();
      if (!force && t === st.theme) return;
      st.theme = t;
      toViewer({ type: FM.THEME, theme: t });
    }
    function onMessage(e) {
      if (st.destroyed || !st.viewer || e.source !== st.viewer.contentWindow || !viewerOriginOk(e.origin)) return;
      const d = e.data;
      if (!d || d.__ytcas !== true) return;
      if (d.type === FM.PANEL_READY) {
        st.ready = true;
        if (guard) guard.ready();
        sendTheme(true);
        if (st.capture) toViewer(Object.assign({ type: FM.CAPTURE_STATUS }, st.capture));
        toViewer({ type: FM.PANEL_STATE, paused: st.paused });
        toViewer({ type: FM.PANEL_INSET, bottom: 0 }); // 面板不在原生互動區下面：不留白
      } else if (d.type === FM.PANEL_CLOSE) close('panel-button');
      else if (d.type === FM.PAGE_DIAG) openPageDiag();
      else if (d.type === FM.PANEL_LOADED) {
        log('panel-loaded', { queryMs: num(d.queryMs), indexMs: num(d.indexMs), firstScreenMs: num(d.firstScreenMs), sinceStartMs: num(d.sinceStartMs), n: num(d.n) });
      }
      // SEEK_TO、LIVE_ANCHOR：彈出視窗沒有播放器（面板以 host=popout 自己處理時間碼）
    }

    function openPageDiag(auto) {
      if (!PT || !opts.diagSend || !st.panel) return false;
      if (!pageDiag) pageDiag = PT.diagBox({ doc, win, C, send: opts.diagSend });
      log('page-diag', auto ? { auto: true } : {});
      return auto ? pageDiag.open(st.panel) : pageDiag.toggle(st.panel);
    }
    // v65（T6-f）網址帶 #ytcas-diag → 面板掛上後自動打開診斷框
    const autoDiag = PT && PT.autoDiag ? PT.autoDiag({ win, C, open: () => openPageDiag(true) }) : null;
    const onHash = () => { if (autoDiag && st.panel) autoDiag.check(opts.videoId); };

    // ---------------------------------------------------------------- 開關
    function open(why) { st.on = true; apply(why || 'open'); }
    function close(why) { st.on = false; apply(why || 'close'); }
    function toggle(why) { if (st.on) close(why || 'toggle'); else open(why || 'toggle'); }
    function capture(s) {
      if (!s) return;
      st.capture = { videoId: s.videoId || null, capturing: !!s.capturing, reason: s.reason || null, f12: s.f12 || null, viewMode: s.viewMode || null,
        policy: s.policy || null, switching: !!s.switching };
      toViewer(Object.assign({ type: FM.CAPTURE_STATUS }, st.capture));
    }

    const onResize = () => apply('resize');
    function start() {
      if (st.started) return api;
      st.started = true;
      // 量測：chat-input 的 create（不隱藏頂部列；CHAT_INPUT_STATE 直接回到本控制器）
      st.ci = CI.create({ doc, win, S, C, hideSelectors: [S.chat.itemList, S.chat.bannerContainer],
        post: (type, m) => { if (type === FM.CHAT_INPUT_STATE) { st.m = m; apply('chat-input'); } },
        onLog: opts.onZoneLog, accept: () => false });
      win.addEventListener('message', onMessage);
      win.addEventListener('hashchange', onHash); // v65
      win.addEventListener('resize', onResize);
      st.themeMo = new win.MutationObserver(() => sendTheme(false));
      st.themeMo.observe(doc.documentElement, { attributes: true, attributeFilter: ['dark'] });
      st.watchdog = win.setInterval(() => apply('watchdog'), 1000); // 頂部列高度、renderer 位置的保底
      st.ci.start();
      apply('start');
      return api;
    }
    function destroy() {
      if (st.destroyed) return;
      st.destroyed = true;
      win.removeEventListener('message', onMessage);
      win.removeEventListener('hashchange', onHash);
      win.removeEventListener('resize', onResize);
      if (st.themeMo) st.themeMo.disconnect();
      if (st.watchdog) win.clearInterval(st.watchdog);
      if (st.ci) st.ci.stop(); // 還原原生列表
      unmount('destroy');
    }
    const api = { start, destroy, open, close, toggle, capture, apply, openPageDiag,
      state: () => ({ on: st.on, paused: st.paused, reason: st.reason, mode: st.mode, ready: st.ready, mounted: !!st.panel,
        hidden: st.panel ? st.panel.hidden : null, box: st.box, capture: st.capture, guard: guard ? guard.state() : null }),
      _onMessage: onMessage };
    return api;
  }

  root.YTCAS_POPOUT_PANEL = { create, layout, PANEL_ID };
})(typeof globalThis !== 'undefined' ? globalThis : self);
