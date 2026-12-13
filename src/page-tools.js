// v64（T6-e）面板的頁面層工具（YouTube 頁面本身的 DOM，內容腳本建立；不用 position: fixed，10.1 原則 6）：
// - loadGuard：面板 iframe 載入中的狀態、逾時重新載入、各階段時間（找面板空白的原因：iframe 沒載入／載入了但沒送 PANEL_READY）
// - diagBox：診斷統計畫在頁面上（按一下才出現），讓外部工具（Claude in Chrome）讀得到；只有筆數、網域、比例、videoId 4 碼
// 兩者都掛在本套件自己的面板容器（#ytcas-panel、#ytcas-popout-panel）裡，position: absolute。
(function (root) {
  'use strict';

  const STYLE_ID = 'ytcas-page-tools-style';
  const LOADING_CLASS = 'ytcas-loading';
  const DIAG_ID = 'ytcas-page-diag';
  const css = () => `
    .${LOADING_CLASS} { position: absolute; inset: 0; z-index: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
      gap: 10px; padding: 16px; box-sizing: border-box; text-align: center; color: #606060;
      font: 400 13px/1.5 "Roboto","Noto Sans TC","Microsoft JhengHei",system-ui,sans-serif; }
    html[dark] .${LOADING_CLASS} { color: #aaa; }
    .${LOADING_CLASS}[hidden] { display: none !important; }
    .${LOADING_CLASS} .ytcas-lbtns { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; }
    .ytcas-pt-btn { height: 30px; padding: 0 12px; border-radius: 15px; border: 1px solid rgba(0,0,0,.16); background: rgba(0,0,0,.05);
      color: inherit; cursor: pointer; font: 500 13px/1 "Roboto","Noto Sans TC","Microsoft JhengHei",system-ui,sans-serif; }
    html[dark] .ytcas-pt-btn { border-color: rgba(255,255,255,.2); background: rgba(255,255,255,.1); color: #f1f1f1; }
    .ytcas-pt-btn:focus-visible { outline: 2px solid #3ea6ff; outline-offset: 2px; }
    .ytcas-pt-btn:disabled { opacity: .5; cursor: default; }
    .ytcas-has-guard > iframe { position: relative; z-index: 1; }
    #${DIAG_ID} { position: absolute; top: 8px; left: 8px; right: 8px; z-index: 3; max-height: calc(100% - 16px); overflow: auto; box-sizing: border-box;
      padding: 8px 10px; border-radius: 8px; border: 1px solid rgba(0,0,0,.16); background: #fff; color: #0f0f0f;
      box-shadow: 0 2px 8px rgba(0,0,0,.18); font: 400 12px/1.45 "Roboto","Noto Sans TC","Microsoft JhengHei",system-ui,sans-serif; }
    html[dark] #${DIAG_ID} { background: #212121; color: #f1f1f1; border-color: rgba(255,255,255,.2); }
    #${DIAG_ID}[hidden] { display: none !important; }
    #${DIAG_ID} .ytcas-pd-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    #${DIAG_ID} .ytcas-pd-title { flex: 1; font-weight: 700; min-width: 8em; }
    #${DIAG_ID} .ytcas-pd-x { border: 0; background: transparent; color: inherit; cursor: pointer; font-size: 16px; line-height: 1; padding: 0 4px; }
    #${DIAG_ID} .ytcas-pd-status { margin: 4px 0; color: #606060; }
    html[dark] #${DIAG_ID} .ytcas-pd-status { color: #aaa; }
    #${DIAG_ID} .ytcas-pd-status[data-state="error"] { color: #cc0000; }
    #${DIAG_ID} pre { margin: 0; white-space: pre; overflow-x: auto; font: 11px/1.45 ui-monospace,Consolas,monospace; }`;
  function ensureStyle(doc) {
    if (doc.getElementById(STYLE_ID)) return;
    const s = doc.createElement('style');
    s.id = STYLE_ID;
    s.textContent = css();
    (doc.head || doc.documentElement).appendChild(s);
  }
  function btn(doc, text, id) {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'ytcas-pt-btn';
    b.textContent = text;
    if (id) b.id = id;
    return b;
  }

  // 複製：navigator.clipboard（需要使用者點擊）→ 失敗時用 textarea＋execCommand('copy') 後備。回傳 Promise<boolean>
  async function copyText(doc, win, text) {
    try {
      if (win.navigator && win.navigator.clipboard && win.navigator.clipboard.writeText) { await win.navigator.clipboard.writeText(text); return true; }
    } catch (_) { /* 後備 */ }
    try {
      const ta = doc.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'absolute'; ta.style.left = '-9999px'; ta.style.top = '0';
      (doc.body || doc.documentElement).appendChild(ta);
      ta.select();
      const ok = doc.execCommand && doc.execCommand('copy');
      ta.remove();
      return !!ok;
    } catch (_) { return false; }
  }

  // ---------------------------------------------------------------- loadGuard
  // opts: { doc, win, container, iframe, makeSrc() → string, timeoutMs, maxRetries, log(reason, data), onGiveUp() }
  // 呼叫端：設定 iframe.src 後 begin()；收到 PANEL_READY 時 ready()；移除面板時 destroy()
  function loadGuard(opts) {
    const doc = opts.doc, win = opts.win;
    const log = (r, d) => { try { if (opts.log) opts.log(r, d || {}); } catch (_) { /* ignore */ } };
    const timeoutMs = opts.timeoutMs || 10000, maxRetries = opts.maxRetries == null ? 2 : opts.maxRetries;
    ensureStyle(doc);
    opts.container.classList.add('ytcas-has-guard');
    const box = doc.createElement('div');
    box.className = LOADING_CLASS;
    box.setAttribute('role', 'status');
    const text = doc.createElement('div');
    const btns = doc.createElement('div'); btns.className = 'ytcas-lbtns'; btns.hidden = true;
    const retry = btn(doc, '重新載入面板');
    const giveUp = btn(doc, '關閉優化面板');
    btns.append(retry, giveUp);
    box.append(text, btns);
    opts.container.insertBefore(box, opts.container.firstChild);
    const st = { t0: 0, loadAt: 0, attempt: 0, timer: 0, ready: false, done: false };
    const onLoad = () => { if (!st.loadAt) st.loadAt = Date.now(); };
    opts.iframe.addEventListener('load', onLoad);
    function show(msg, failed) { text.textContent = msg; btns.hidden = !failed; box.hidden = false; }
    function arm() {
      if (st.timer) win.clearTimeout(st.timer);
      st.timer = win.setTimeout(onTimeout, timeoutMs);
    }
    function begin() {
      st.t0 = Date.now(); st.loadAt = 0; st.ready = false; st.attempt = 0;
      show('正在載入優化面板…', false);
      arm();
    }
    function onTimeout() {
      st.timer = 0;
      if (st.ready || st.done) return;
      const data = { attempt: st.attempt, ms: Date.now() - st.t0, iframeLoaded: !!st.loadAt, loadMs: st.loadAt ? st.loadAt - st.t0 : null,
        hidden: !!doc.hidden };
      log('load-timeout', data);
      if (st.attempt < maxRetries) {
        st.attempt++;
        st.loadAt = 0;
        show('優化面板載入逾時，重新載入中（第 ' + st.attempt + ' 次）…', false);
        try { opts.iframe.src = opts.makeSrc(); } catch (_) { /* ignore */ }
        arm();
      } else {
        show('優化面板沒有回應。可以重新載入面板，或關閉優化面板改用原生聊天室。', true);
      }
    }
    retry.addEventListener('click', () => {
      try { opts.iframe.src = opts.makeSrc(); } catch (_) { /* ignore */ }
      log('load-retry', {});
      begin();
    });
    giveUp.addEventListener('click', () => { try { if (opts.onGiveUp) opts.onGiveUp(); } catch (_) { /* ignore */ } });
    function ready() {
      if (st.ready) return;
      st.ready = true;
      if (st.timer) { win.clearTimeout(st.timer); st.timer = 0; }
      box.hidden = true;
      log('ready', { ms: st.t0 ? Date.now() - st.t0 : null, loadMs: st.loadAt && st.t0 ? st.loadAt - st.t0 : null, attempt: st.attempt });
    }
    function destroy() {
      st.done = true;
      if (st.timer) win.clearTimeout(st.timer);
      opts.iframe.removeEventListener('load', onLoad);
      box.remove();
      opts.container.classList.remove('ytcas-has-guard');
    }
    return { begin, ready, destroy, el: box, state: () => Object.assign({}, st, { visible: !box.hidden, text: text.textContent, failed: !btns.hidden }) };
  }

  // ---------------------------------------------------------------- diagBox
  // opts: { doc, win, C, send(msg) → Promise<回應> }。open(container)：掛到面板容器並計算；toggle(container)；close()
  function diagBox(opts) {
    const doc = opts.doc, win = opts.win, C = opts.C;
    let el = null, out = null, status = null, runBtn = null, copyBtn = null, last = null;
    function build() {
      ensureStyle(doc);
      el = doc.createElement('section');
      el.id = DIAG_ID;
      el.setAttribute('aria-label', '診斷統計');
      const head = doc.createElement('div'); head.className = 'ytcas-pd-head';
      const title = doc.createElement('span'); title.className = 'ytcas-pd-title'; title.textContent = '診斷統計（YT 加強版聊天室）';
      runBtn = btn(doc, '重新計算', DIAG_ID + '-run');
      copyBtn = btn(doc, '複製診斷結果', DIAG_ID + '-copy');
      const x = doc.createElement('button'); x.type = 'button'; x.className = 'ytcas-pd-x'; x.textContent = '×'; x.setAttribute('aria-label', '關閉診斷統計');
      head.append(title, runBtn, copyBtn, x);
      status = doc.createElement('div'); status.className = 'ytcas-pd-status'; status.id = DIAG_ID + '-status'; status.setAttribute('role', 'status');
      out = doc.createElement('pre'); out.id = DIAG_ID + '-text';
      el.append(head, status, out);
      runBtn.addEventListener('click', run);
      copyBtn.addEventListener('click', copy);
      x.addEventListener('click', close);
    }
    function setStatus(state, msg) { status.dataset.state = state; status.textContent = msg; }
    async function run() {
      if (!el) return;
      setStatus('running', '計算中…');
      runBtn.disabled = true; copyBtn.disabled = true;
      try {
        const r = await opts.send({ type: C.RT.DIAG_STATS, which: (C.DIAG_WHICH || ['imageHosts']).slice() });
        if (!r || r.error) throw new Error('no-data');
        last = r;
        out.textContent = C.diagStatsText(r);
        setStatus('done', '完成：' + new Date(r.at).toLocaleString('zh-TW', { hour12: false }));
      } catch (_) {
        last = null;
        out.textContent = '';
        setStatus('error', '無法取得（擴充功能可能剛重新載入，請重新整理頁面）');
      } finally { runBtn.disabled = false; copyBtn.disabled = !last; }
    }
    async function copy() {
      if (!last) return;
      const ok = await copyText(doc, win, C.diagStatsCopyText(last));
      setStatus(ok ? 'done' : 'error', ok ? '已複製診斷結果，可以直接貼上' : '無法複製，請手動選取下方文字');
    }
    function open(container) {
      if (!container) return false;
      if (!el) build();
      if (el.parentElement !== container) container.appendChild(el);
      el.hidden = false;
      run();
      return true;
    }
    function close() { if (el) el.hidden = true; }
    function toggle(container) { if (el && !el.hidden && el.parentElement === container) { close(); return false; } return open(container); }
    function destroy() { if (el) el.remove(); el = null; }
    return { open, close, toggle, destroy, run, copy, isOpen: () => !!el && !el.hidden && !!el.parentElement, el: () => el };
  }

  // v65（T6-f）網址的 hash 帶 ytcas-diag → 自動打開頁面上的診斷框（Claude in Chrome 不必點擊）
  function wantsDiag(win, C) {
    try { const h = String((win && win.location && win.location.hash) || ''); return !!(C && C.DIAG_HASH_RE && C.DIAG_HASH_RE.test(h)); } catch (_) { return false; }
  }
  // 面板掛上後、hash 改變時呼叫：同一個 videoId＋hash 只自動打開一次（使用者按 × 收起後不再自己打開）
  function autoDiag(opts) {
    let lastKey = '';
    return {
      check(videoId) {
        if (!wantsDiag(opts.win, opts.C)) { lastKey = ''; return false; }
        const key = String(videoId || '') + '|' + opts.win.location.hash;
        if (key === lastKey) return false;
        const ok = opts.open();
        if (ok) lastKey = key;
        return ok;
      },
      reset() { lastKey = ''; },
    };
  }

  root.YTCAS_PAGE_TOOLS = { loadGuard, diagBox, copyText, wantsDiag, autoDiag, DIAG_ID, LOADING_CLASS };
})(typeof globalThis !== 'undefined' ? globalThis : self);
