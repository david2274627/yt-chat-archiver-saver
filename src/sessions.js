// v57（T7-a，審查十一 37.7，SPEC 第 8 節 T7-a）後台場次管理：側欄場次清單（取代長下拉選單）。
// - 每項：標題、開播日期與時:分、狀態、則數、約略大小、videoId 前 4 碼；開啟、在 YouTube 開啟、複製 videoId、匯出 JSON、刪除。
// - 搜尋（標題／頻道／videoId，含前 4 碼）、排序（日期新到舊／則數／大小）、「0 則」篩選、最近開啟 5 筆、
//   同頻道同標題時間相近的分組「同一場（斷線重接 N 段）」（只分組，不合併資料）。
// - 批次：勾選多場匯出（合併一檔）／刪除；全部匯出。刪除前二次確認（場次數、訊息總數、前幾個標題、收錄中警告、
//   「先匯出再刪除」、無法復原）；匯入 JSON 先預覽。
// 讀取直接用 YTCAS_DB（與檢視器相同）；刪除與匯入經 background（序列化寫入、推播 STREAMS_CHANGED 給其他頁面）。
// 不輸出任何標題到 Console。
(function (root) {
  'use strict';
  const C = root.YTCAS_CONST;
  const RT = C.RT;
  const RECENT_KEY = 'backendRecent';
  const RECENT_MAX = 5;
  const DL_MODE_KEY = 'backendDownloadMode'; // 'api'（預設）／'anchor'（20.6／24.5 的後備方式）
  const GROUP_GAP_MS = 6 * 3600 * 1000; // 斷線重接：同頻道同標題、前一段的最後訊息到下一段開始 ≤ 6 小時
  const LIVE_RECENT_MS = 2 * 3600 * 1000;

  // ---------------------------------------------------------------- 純函式（測試頁直接呼叫）
  const pad = (n) => String(n).padStart(2, '0');
  // 匯出檔名：ytcas-{yyyy}{MM}{dd}-{videoId 前 4 碼／all／multi}-{N}場.json（日期＝匯出當天，本機時區）
  // 單場 → 前 4 碼；全部匯出 → all；勾選多場（不是全部）→ multi
  function exportName(now, ids, all) {
    const d = new Date(now);
    const tag = all ? 'all' : ids.length === 1 ? String(ids[0]).slice(0, 4) : 'multi';
    return 'ytcas-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + tag + '-' + ids.length + '場.json';
  }
  const startOf = (s) => s.startedAt ?? s.scheduledStartAt ?? s.createdAt ?? s.lastMessageAt ?? 0;
  function fmtDateTime(ms) {
    if (!ms) return '';
    const d = new Date(ms);
    return d.getFullYear() + '/' + pad(d.getMonth() + 1) + '/' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function fmtSize(b) {
    const n = Number(b) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return Math.round(n / 1024) + ' KB';
    return (Math.round(n / 104857.6) / 10) + ' MB';
  }
  const fmtN = (n) => (Number(n) || 0).toLocaleString('en-US');
  // 狀態：已結束／待機室／等待開播／直播中（最近 2 小時內有訊息）；其他不標
  function status(s, now) {
    if (s.endedAt != null) return { k: 'ended', t: '已結束' };
    // v57.1（39.1.3）沒有結束時間、最後一則超過 12 小時：補抓前或抓不到 → 狀態不明（不標直播中）
    if (root.YTCAS_VIEWER_CORE && root.YTCAS_VIEWER_CORE.staleLive(s, now)) return { k: 'unknown', t: '狀態不明' };
    if (C.isFutureScheduled(s, now)) return { k: 'waiting', t: '待機室' };
    if (s.startPending) return { k: 'waiting', t: '等待開播' };
    if (s.isLive && C.effectiveStart(s, now) != null && now - (s.lastMessageAt || 0) < LIVE_RECENT_MS) return { k: 'live', t: '直播中' };
    return { k: '', t: '' }; // 預定時間已過、一直沒開播（或結束時間沒取得）：不標，避免誤稱「待機室」
  }
  // 搜尋：標題、頻道名稱、@handle、videoId（不分大小寫；videoId 以前綴或包含比對）
  function matches(s, q) {
    const k = String(q || '').trim().toLowerCase();
    if (!k) return true;
    return [s.title, s.channelName, s.channelHandle, s.videoId].some((x) => typeof x === 'string' && x.toLowerCase().includes(k));
  }
  function sortStreams(list, key) {
    const out = list.slice();
    if (key === 'count') out.sort((a, b) => (b.messageCount || 0) - (a.messageCount || 0) || startOf(b) - startOf(a));
    else if (key === 'size') out.sort((a, b) => (b.approxBytes || 0) - (a.approxBytes || 0) || startOf(b) - startOf(a));
    else out.sort((a, b) => startOf(b) - startOf(a));
    return out;
  }
  // 斷線重接的分組（32.4）：同頻道（handle 或名稱）＋同標題，依開始時間排序，前一段的最後訊息到下一段開始 ≤ 6 小時 → 同一組。
  // 回傳 Map<videoId, { key, members: stream[]（依開始時間） }>，只列 2 段以上的組
  function groupStreams(list) {
    const byKey = new Map();
    for (const s of list) {
      const ch = s.channelHandle || s.channelName || '';
      if (!ch || !s.title) continue;
      const k = ch.toLowerCase() + '\u0001' + s.title;
      if (!byKey.has(k)) byKey.set(k, []);
      byKey.get(k).push(s);
    }
    const out = new Map();
    let gi = 0;
    for (const arr of byKey.values()) {
      if (arr.length < 2) continue;
      arr.sort((a, b) => startOf(a) - startOf(b));
      let cur = [arr[0]];
      const flush = () => { if (cur.length > 1) { const g = { key: 'g' + (gi++), members: cur }; for (const m of cur) out.set(m.videoId, g); } };
      for (let i = 1; i < arr.length; i++) {
        const prev = cur[cur.length - 1];
        const prevEnd = Math.max(prev.lastMessageAt || 0, startOf(prev));
        if (startOf(arr[i]) - prevEnd <= GROUP_GAP_MS) cur.push(arr[i]);
        else { flush(); cur = [arr[i]]; }
      }
      flush();
    }
    return out;
  }

  // ---------------------------------------------------------------- 掛載
  // opts: { db, send(msg) → Promise, open(videoId), now?, win? }
  function mount(host, opts) {
    opts = opts || {};
    const DB = opts.db || root.YTCAS_DB;
    const win = opts.win || root;
    const doc = host.ownerDocument;
    const now = () => (opts.now ? opts.now() : Date.now());
    const send = opts.send || ((m) => chrome.runtime.sendMessage(m));
    const st = { streams: [], q: '', sort: 'date', zero: false, checked: new Set(), current: '', recent: [], busy: false, dlMode: 'api', lastExport: null };
    const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const btn = (text, cls, title) => { const b = el('button', 'btn ' + (cls || 'sm-op'), text); b.type = 'button'; if (title) { b.title = title; b.setAttribute('aria-label', title); } return b; };

    host.textContent = '';
    host.classList.add('side', 'sm');
    const top = el('div', 'sm-top');
    const ttl = el('span', 'sm-ttl', '場次');
    const total = el('span', 'sm-total');
    const bImport = btn('匯入', 'sm-op', '匯入 JSON（本套件的匯出檔或 v2.6.0 的匯出檔）');
    const bAll = btn('全部匯出', 'sm-op', '把所有場次匯出成一個 JSON 檔');
    const file = el('input'); file.type = 'file'; file.accept = '.json,application/json'; file.hidden = true;
    top.append(ttl, total, bImport, bAll, file);
    const search = el('label', 'field sm-search');
    const sInput = el('input'); sInput.type = 'search'; sInput.placeholder = '搜尋標題、頻道、videoId'; sInput.setAttribute('aria-label', '搜尋場次（標題、頻道、videoId，含前 4 碼）');
    search.append(sInput);
    const tools = el('div', 'sm-tools');
    const seg = el('div', 'seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', '排序');
    const sorts = [['date', '日期'], ['count', '則數'], ['size', '大小']].map(([k, t]) => { const b = el('button', null, t); b.type = 'button'; b.dataset.k = k; b.setAttribute('aria-pressed', String(k === st.sort)); seg.append(b); return b; });
    const bZero = el('button', 'btn sm-op sm-zero', '0 則'); bZero.type = 'button'; bZero.setAttribute('aria-pressed', 'false'); bZero.title = '只看 0 則的場次（方便清理）';
    tools.append(seg, bZero);
    const batch = el('div', 'sm-batch'); batch.hidden = true;
    const bCount = el('span', 'sm-bcount');
    const bExpSel = btn('匯出所選'), bDelSel = btn('刪除所選', 'sm-op ghost-danger'), bClr = btn('取消選取');
    batch.append(bCount, bExpSel, bDelSel, bClr);
    const list = el('div', 'sess-list sm-list'); list.setAttribute('role', 'list');
    const stat = el('div', 'sm-status'); stat.setAttribute('role', 'status'); stat.hidden = true;
    const statText = el('span');
    const bFallback = btn('以另一種方式重新下載'); bFallback.hidden = true;
    stat.append(statText, bFallback);
    const help = el('details', 'sm-help');
    help.append(el('summary', null, '關於 0 則的場次與 unknown_stream'));
    const helpBody = el('div', 'sm-help-body');
    helpBody.append(
      el('p', null, '0 則的場次：開過那部影片的頁面，本套件就會建立場次紀錄（標題、開播時間等），之後一則訊息都沒收到時就停在 0 則。例如在影片頁停留很短、聊天室沒有載入、或 v2.6.0 時期留下的場次。空的收錄紀錄會自動刪除，場次本身不會。'),
      el('p', null, 'unknown_stream：舊版（v2.6.0）抓不到影片 ID 時用的代號，遷移時原樣保留（推測）。裡面的訊息不知道屬於哪一場。'),
      el('p', null, '清理建議：按「0 則」只看空的場次，勾選後刪除。unknown_stream 確定不需要時可以刪除（建議先匯出）。本套件不會自動刪除。'));
    help.append(helpBody);
    const dlg = el('dialog', 'dialog sm-dialog');
    host.append(top, search, tools, batch, list, stat, help, dlg);

    // ---------------- 狀態列
    function say(text, opts2) {
      stat.hidden = !text;
      statText.textContent = text || '';
      bFallback.hidden = !(opts2 && opts2.fallback);
    }

    // ---------------- 最近開啟（storage.local；每個瀏覽器自己的方便功能）
    async function loadRecent() {
      try { const o = await chrome.storage.local.get(RECENT_KEY); st.recent = Array.isArray(o[RECENT_KEY]) ? o[RECENT_KEY].filter((x) => typeof x === 'string').slice(0, RECENT_MAX) : []; } catch (_) { st.recent = []; }
      try { const o = await chrome.storage.local.get(DL_MODE_KEY); st.dlMode = o[DL_MODE_KEY] === 'anchor' ? 'anchor' : 'api'; } catch (_) { /* ignore */ }
    }
    function pushRecent(v) {
      if (!v) return;
      st.recent = [v].concat(st.recent.filter((x) => x !== v)).slice(0, RECENT_MAX);
      try { const p = chrome.storage.local.set({ [RECENT_KEY]: st.recent }); if (p && p.catch) p.catch(() => {}); } catch (_) { /* ignore */ }
    }

    // ---------------- 清單
    async function refresh() {
      try { st.streams = await DB.listStreams(); } catch (_) { st.streams = []; }
      const ids = new Set(st.streams.map((s) => s.videoId));
      for (const v of Array.from(st.checked)) if (!ids.has(v)) st.checked.delete(v);
      render();
      refreshEnded();
      return st.streams;
    }
    // v57.1（T7-a.1，審查十一 39.1.3）沒有結束時間的舊場次：背景補抓結束時間（每批 3 場，background 每秒 1 場；
    // 同一場 6 小時內只抓一次，本頁也只送一次）。完成後 background 推播 STREAMS_CHANGED → 清單重讀
    const endTried = new Set();
    let endBusy = null;
    function refreshEnded() {
      if (endBusy || opts.noEndRefresh) return endBusy;
      const CORE = root.YTCAS_VIEWER_CORE;
      if (!CORE) return null;
      const t = now();
      const want = st.streams.filter((s) => CORE.staleLive(s, t) && !endTried.has(s.videoId) && !(typeof s.endCheckAt === 'number' && t - s.endCheckAt < 6 * 3600e3)).map((s) => s.videoId);
      if (!want.length) return null;
      endBusy = (async () => {
        for (let i = 0; i < want.length; i += 3) {
          const batch = want.slice(i, i + 3);
          for (const v of batch) endTried.add(v);
          try { await send({ type: RT.REFRESH_ENDED, videoIds: batch }); } catch (_) { /* 下次開後台再試 */ }
        }
      })().finally(() => { endBusy = null; refresh(); });
      return endBusy;
    }
    function visible() {
      let arr = st.streams.filter((s) => matches(s, st.q));
      if (st.zero) arr = arr.filter((s) => !(s.messageCount > 0));
      return sortStreams(arr, st.sort);
    }
    function item(s, groupKey) {
      const n = el('div', 'sess sm-item'); n.setAttribute('role', 'listitem'); n.dataset.vid = s.videoId;
      if (groupKey) n.classList.add('in-group');
      if (s.videoId === st.current) n.setAttribute('aria-current', 'true');
      const chk = el('input'); chk.type = 'checkbox'; chk.className = 'sm-chk'; chk.checked = st.checked.has(s.videoId);
      chk.setAttribute('aria-label', '選取');
      chk.addEventListener('click', (e) => { e.stopPropagation(); if (chk.checked) st.checked.add(s.videoId); else st.checked.delete(s.videoId); renderBatch(); });
      const body = el('div', 'sm-body');
      const t = el('div', 't', s.title || s.videoId);
      const m = el('div', 'm');
      const sta = status(s, now());
      const dt = fmtDateTime(startOf(s));
      if (dt) m.append(el('span', null, dt));
      if (sta.t) { const tg = el('span', 'tagx' + (sta.k === 'live' ? ' live' : ''), sta.t); if (sta.k === 'unknown') tg.title = '沒有結束時間、最後一則超過 12 小時：結束時沒有分頁開著，補抓不到結束時間'; m.append(tg); }
      m.append(el('span', null, fmtN(s.messageCount) + ' 則'), el('span', null, fmtSize(s.approxBytes)), el('code', 'sm-vid', String(s.videoId).slice(0, 4)));
      const ops = el('div', 'sm-ops');
      const oYt = btn('YouTube ↗', 'sm-op', '在 YouTube 開啟（新分頁）');
      const oCopy = btn('複製 ID', 'sm-op', '複製 videoId');
      const oExp = btn('匯出', 'sm-op', '匯出這一場（JSON）');
      const oDel = btn('刪除', 'sm-op ghost-danger', '刪除這一場');
      oYt.addEventListener('click', (e) => { e.stopPropagation(); openYouTube(s.videoId); });
      oCopy.addEventListener('click', (e) => { e.stopPropagation(); copyId(s.videoId); });
      oExp.addEventListener('click', (e) => { e.stopPropagation(); exportIds([s.videoId], false); });
      oDel.addEventListener('click', (e) => { e.stopPropagation(); confirmDelete([s.videoId]); });
      ops.append(oYt, oCopy, oExp, oDel);
      body.append(t, m, ops);
      n.append(chk, body);
      n.tabIndex = 0;
      n.addEventListener('click', () => openStream(s.videoId));
      n.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === n) openStream(s.videoId); });
      return n;
    }
    function render() {
      list.textContent = '';
      const arr = visible();
      total.textContent = st.q || st.zero ? arr.length + '／' + st.streams.length : String(st.streams.length);
      // 最近開啟（沒有搜尋與篩選時，最多 5 筆，置頂）
      if (!st.q && !st.zero && st.recent.length) {
        const rec = st.recent.map((v) => st.streams.find((s) => s.videoId === v)).filter(Boolean);
        if (rec.length) {
          list.append(el('div', 'sm-sec', '最近開啟'));
          for (const s of rec) list.append(item(s));
          list.append(el('div', 'sm-sec', '全部'));
        }
      }
      const groups = groupStreams(st.streams);
      const done = new Set();
      for (const s of arr) {
        if (done.has(s.videoId)) continue;
        const g = groups.get(s.videoId);
        if (g) {
          const mem = g.members.filter((x) => arr.includes(x));
          if (mem.length > 1) {
            const h = el('div', 'sm-group', '同一場（斷線重接 ' + g.members.length + ' 段）');
            h.title = '同頻道、同標題、時間相近的場次。只分組顯示，資料沒有合併';
            list.append(h);
            for (const x of mem.slice().reverse()) { done.add(x.videoId); list.append(item(x, g.key)); }
            continue;
          }
        }
        done.add(s.videoId);
        list.append(item(s));
      }
      if (!arr.length) list.append(el('div', 'empty sm-empty', st.streams.length ? '沒有符合的場次' : '還沒有任何場次'));
      renderBatch();
    }
    function renderBatch() {
      batch.hidden = !st.checked.size;
      bCount.textContent = '已選 ' + st.checked.size + ' 場';
      for (const c of list.querySelectorAll('.sm-chk')) c.checked = st.checked.has(c.closest('[data-vid]').dataset.vid);
    }
    function setCurrent(v) {
      st.current = v || '';
      if (v) pushRecent(v);
      for (const n of list.querySelectorAll('[data-vid]')) { if (n.dataset.vid === st.current) n.setAttribute('aria-current', 'true'); else n.removeAttribute('aria-current'); }
    }
    function openStream(v) {
      if (typeof opts.open === 'function') opts.open(v);
      setCurrent(v);
      render();
    }
    function openYouTube(v) {
      const u = 'https://www.youtube.com/watch?v=' + encodeURIComponent(v);
      try { win.open(u, '_blank', 'noopener'); } catch (_) { /* ignore */ }
    }
    async function copyId(v) {
      try { await win.navigator.clipboard.writeText(v); say('已複製 videoId：' + v); } catch (_) { say('無法複製，請手動複製：' + v); }
    }

    // ---------------- 對話框（後台是獨立分頁，可以用 modal；10.1 原則 7 只限 YouTube 頁面上的面板）
    function dialog(title, lines, buttons) {
      return new Promise((resolve) => {
        dlg.textContent = '';
        dlg.append(el('h2', 'sm-dtitle', title));
        for (const ln of lines) dlg.append(typeof ln === 'string' ? el('p', null, ln) : ln);
        const acts = el('div', 'acts');
        for (const b of buttons) {
          const x = btn(b.text, b.cls || 'sm-op'); x.dataset.act = b.act;
          x.addEventListener('click', () => { close(b.act); });
          acts.append(x);
        }
        dlg.append(acts);
        const close = (act) => { dlg.removeEventListener('cancel', onCancel); try { dlg.close(); } catch (_) { dlg.removeAttribute('open'); } resolve(act); };
        const onCancel = (e) => { e.preventDefault(); close('cancel'); };
        dlg.addEventListener('cancel', onCancel);
        try { dlg.showModal(); } catch (_) { dlg.setAttribute('open', ''); }
        const def = acts.querySelector('[data-act="cancel"]');
        if (def) def.focus();
      });
    }

    // ---------------- 刪除
    async function confirmDelete(ids) {
      if (!ids.length || st.busy) return null;
      const ss = ids.map((v) => st.streams.find((s) => s.videoId === v)).filter(Boolean);
      const msgs = ss.reduce((a, s) => a + (s.messageCount || 0), 0);
      let open = [];
      try { const r = await send({ type: RT.OPEN_STREAMS }); open = (r && r.videoIds) || []; } catch (_) { /* 查不到：不警告 */ }
      const live = ss.filter((s) => open.includes(s.videoId));
      const names = ss.slice(0, 3).map((s) => '・' + (s.title || s.videoId));
      const ul = el('div', 'sm-names', names.join('\n') + (ss.length > 3 ? '\n…還有 ' + (ss.length - 3) + ' 場' : ''));
      const lines = ['共 ' + ss.length + ' 場、' + fmtN(msgs) + ' 則訊息（含置頂與收錄紀錄）。', ul];
      if (live.length) { const w = el('p', 'sm-warn', '其中 ' + live.length + ' 場目前有分頁開著（收錄中）：刪除後，之後收到的訊息會重新建立這一場。'); lines.push(w); }
      lines.push(el('p', 'sm-warn', '刪除後無法復原。需要保留的話，請先匯出。'));
      const act = await dialog('刪除 ' + ss.length + ' 場？', lines, [
        { act: 'export-delete', text: '先匯出再刪除' }, { act: 'cancel', text: '取消' }, { act: 'delete', text: '刪除', cls: 'danger' }]);
      if (act === 'cancel' || !act) return { canceled: true };
      let note = '';
      if (act === 'export-delete') {
        const ex = await exportIds(ids, false);
        if (!ex.ok) { say('匯出沒有完成，所以沒有刪除（' + (ex.state === 'interrupted' ? '下載被取消或失敗' : '等不到下載結果') + '）', { fallback: ex.state !== 'error' }); return { canceled: true, exportFailed: true }; }
        note = '；匯出檔：' + baseOf(ex.actual);
      }
      return doDelete(ids, msgs, note);
    }
    async function doDelete(ids, msgs, note) {
      st.busy = true;
      try {
        const r = await send({ type: RT.DELETE_STREAMS, videoIds: ids });
        if (!r || r.ok === false) { say('刪除失敗：' + ((r && r.error) || '沒有回應')); return { ok: false }; }
        for (const v of ids) st.checked.delete(v);
        st.recent = st.recent.filter((v) => !ids.includes(v));
        try { const p = chrome.storage.local.set({ [RECENT_KEY]: st.recent }); if (p && p.catch) p.catch(() => {}); } catch (_) { /* ignore */ }
        await refresh();
        say('已刪除 ' + ids.length + ' 場（' + fmtN(msgs) + ' 則）' + (note || ''));
        if (ids.includes(st.current)) { const next = visible()[0]; openStream(next ? next.videoId : ''); }
        return { ok: true, deleted: ids.length };
      } finally { st.busy = false; }
    }

    // ---------------- 匯出（20.6／24.5：downloads 的實際檔名與後備下載）
    const baseOf = (p) => String(p || '').split(/[\\/]/).pop();
    const sameName = (actual, want) => { const a = baseOf(actual); return a === want || a.replace(/ \(\d+\)(?=\.[^.]+$)/, '') === want; };
    // v57.1（T7-a.1，審查十一 39 漏掉第 1 點）下載的結束狀態：complete＝完成、interrupted＝取消／中斷／失敗、unknown＝等不到結果。
    // 「先匯出再刪除」只有 complete 才刪（檔名被改寫但已完成 → 照常刪除並顯示實際檔名）。v57 只要 Blob 建好就刪 → 使用者以為有備份
    const DL_WAIT_MS = opts.dlWaitMs || 120000;
    async function waitDownload(find) {
      const t0 = Date.now();
      while (Date.now() - t0 < DL_WAIT_MS) {
        let it = null;
        try { it = (await chrome.downloads.search(find))[0] || null; } catch (_) { return { state: 'unknown', filename: '' }; }
        if (it && (it.state === 'complete' || it.state === 'interrupted')) return { state: it.state, filename: it.filename || '' };
        await new Promise((r) => setTimeout(r, 100));
      }
      return { state: 'unknown', filename: '' };
    }
    async function downloadAnchor(blob, want) {
      const url = URL.createObjectURL(blob);
      const since = new Date(Date.now() - 1000).toISOString();
      const a = el('a'); a.href = url; a.download = want; a.hidden = true;
      doc.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      const w = await waitDownload({ startedAfter: since, orderBy: ['-startTime'], limit: 1 });
      const ok = w.state === 'complete' && sameName(w.filename, want);
      if (ok && st.dlMode !== 'anchor') { st.dlMode = 'anchor'; try { chrome.storage.local.set({ [DL_MODE_KEY]: 'anchor' }); } catch (_) { /* ignore */ } }
      return { actual: w.filename, ok, state: w.state, how: 'anchor' };
    }
    async function download(blob, want) {
      st.lastExport = { blob, want };
      if (st.dlMode === 'anchor') return downloadAnchor(blob, want);
      const url = URL.createObjectURL(blob);
      try {
        let id;
        try { id = await chrome.downloads.download({ url, filename: want, saveAs: false, conflictAction: 'uniquify' }); } catch (_) { return { actual: '', ok: false, state: 'interrupted', how: 'api' }; }
        const w = typeof id === 'number' ? await waitDownload({ id }) : { state: 'unknown', filename: '' };
        return { actual: w.filename, ok: w.state === 'complete' && sameName(w.filename, want), state: w.state, how: 'api' };
      } finally { setTimeout(() => URL.revokeObjectURL(url), 60000); }
    }
    bFallback.addEventListener('click', async () => {
      if (!st.lastExport) return;
      const r = await downloadAnchor(st.lastExport.blob, st.lastExport.want);
      say(r.state === 'complete' ? '實際檔名：' + baseOf(r.actual) + '（後備方式，存在「下載」資料夾）' : '後備方式也沒有完成下載', { fallback: !r.ok });
    });
    // 回傳 { ok: 下載完成, state, actual }；ok 才算「有備份」
    async function exportIds(ids, all) {
      try {
        const data = await DB.exportData(all ? {} : { videoIds: ids });
        const n = all ? data.streams.length : ids.length;
        const want = exportName(now(), all ? data.streams.map((s) => s.videoId) : ids, all);
        const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
        const r = await download(blob, want);
        const head = '已匯出 ' + n + ' 場、' + fmtN(data.messages.length) + ' 則（' + fmtSize(blob.size) + '）';
        if (r.state !== 'complete') {
          say('匯出沒有完成（' + (r.state === 'interrupted' ? '下載被取消或失敗' : '等不到下載結果') + '）', { fallback: true });
          return { ok: false, state: r.state };
        }
        if (r.ok) say(head + '：' + baseOf(r.actual));
        else say(head + '。實際檔名「' + baseOf(r.actual) + '」與「' + want + '」不同，通常是其他擴充功能改寫了下載檔名', { fallback: true });
        return { ok: true, state: r.state, actual: r.actual };
      } catch (e) { say('匯出失敗：' + C.asciiOnly(String(e && e.message)).slice(0, 80)); return { ok: false, state: 'error' }; }
    }

    // ---------------- 匯入（先預覽；重複匯入不會重複）
    // v57.1（T7-a.1，審查十一 39 漏掉第 2 點）大檔案：預覽在本頁直接讀 IndexedDB（唯讀，不經 SW 訊息）；
    // 寫入分批送給 background（每批最多 IMPORT_CHUNK 則訊息；場次、置頂、收錄紀錄放在該場的第一批），不受訊息大小限制
    const IMPORT_CHUNK = opts.importChunk || 2000;
    async function importText(text) {
      let data;
      try { data = JSON.parse(text); } catch (_) { await dialog('無法匯入', ['檔案不是 JSON。'], [{ act: 'cancel', text: '關閉' }]); return { ok: false, error: 'json' }; }
      let pre;
      const t0 = Date.now();
      try { pre = await DB.importData(data, { dryRun: true }); } catch (e) { pre = { ok: false, error: String(e && e.message).slice(0, 120) }; }
      if (pre && pre.ok !== false) pre.previewMs = Date.now() - t0;
      if (!pre || pre.ok === false || pre.streams == null) {
        await dialog('無法匯入', ['格式不符：' + ((pre && pre.error) || '沒有回應')], [{ act: 'cancel', text: '關閉' }]);
        return { ok: false, error: 'format' };
      }
      const fmt = pre.format === 'v2.6.0' ? 'v2.6.0 的匯出檔' : '本套件的匯出檔（formatVersion ' + (pre.formatVersion ?? '?') + '）';
      const act = await dialog('匯入預覽', [
        '格式：' + fmt,
        '場次：' + pre.streams + ' 場（新的 ' + pre.newStreams + ' 場）',
        '訊息：' + fmtN(pre.messages) + ' 則（預計新增 ' + fmtN(pre.newMessages) + ' 則、已存在 ' + fmtN(pre.duplicates) + ' 則會合併）',
        el('p', 'sm-note', '已存在的訊息以 id 合併，不會重複；同一個檔案匯入兩次也不會重複。')],
      [{ act: 'cancel', text: '取消' }, { act: 'import', text: '匯入', cls: 'primary' }]);
      if (act !== 'import') return { ok: false, canceled: true, preview: pre };
      st.busy = true;
      try {
        const chunks = importChunks(data, IMPORT_CHUNK);
        const r = { streams: 0, messages: 0, added: 0, merged: 0, unchanged: 0, fpMerged: 0, pinnedAdded: 0, sessionsAdded: 0, chunks: chunks.length };
        const vids = new Set();
        for (let i = 0; i < chunks.length; i++) {
          if (chunks.length > 1) say('匯入中…（' + (i + 1) + '／' + chunks.length + ' 批）');
          const x = await send({ type: RT.IMPORT_DATA, data: chunks[i] });
          if (!x || x.ok === false) { say('匯入失敗（第 ' + (i + 1) + '／' + chunks.length + ' 批）：' + ((x && x.error) || '沒有回應') + '。已寫入的批次不會重複，可以重新匯入同一個檔案'); await refresh(); return { ok: false, chunk: i }; }
          for (const k of ['messages', 'added', 'merged', 'unchanged', 'fpMerged', 'pinnedAdded', 'sessionsAdded']) r[k] += x[k] || 0;
          for (const v of x.videoIds || []) vids.add(v);
        }
        r.streams = vids.size;
        await refresh();
        say('已匯入 ' + r.streams + ' 場：新增 ' + fmtN(r.added) + ' 則、合併 ' + fmtN(r.merged + r.fpMerged) + ' 則、未變 ' + fmtN(r.unchanged) + ' 則');
        return { ok: true, result: r, preview: pre };
      } finally { st.busy = false; }
    }
    // 匯入檔切成多批（每批仍是合法的匯入格式；同一場的場次、置頂、收錄紀錄只在第一批）
    function importChunks(data, size) {
      if (data && data.app === C.EXPORT_APP && Array.isArray(data.streams) && Array.isArray(data.messages)) {
        const base = { formatVersion: data.formatVersion, app: data.app, exportedAt: data.exportedAt };
        const by = (arr) => { const m = new Map(); for (const x of arr || []) { const v = x && x.videoId; if (!m.has(v)) m.set(v, []); m.get(v).push(x); } return m; };
        const msgs = by(data.messages), pins = by(data.pinnedMessages), sess = by(data.captureSessions);
        const ids = new Set(data.streams.map((s) => s && s.videoId));
        for (const v of msgs.keys()) ids.add(v); // 沒有場次紀錄的訊息（理論上不會有）
        const out = [];
        for (const v of ids) {
          const stream = data.streams.filter((s) => s && s.videoId === v);
          const ms = msgs.get(v) || [];
          for (let i = 0; i === 0 || i < ms.length; i += size) {
            out.push(Object.assign({}, base, { streams: i ? [] : stream, messages: ms.slice(i, i + size), pinnedMessages: i ? [] : pins.get(v) || [], captureSessions: i ? [] : sess.get(v) || [] }));
          }
        }
        return out.length ? out : [data];
      }
      if (data && typeof data.videoId === 'string' && Array.isArray(data.messages) && data.formatVersion === undefined) { // v2.6.0
        const out = [];
        for (let i = 0; i === 0 || i < data.messages.length; i += size) {
          out.push(Object.assign({}, data, { messages: data.messages.slice(i, i + size), pinnedMessages: i ? [] : data.pinnedMessages || [] }));
        }
        return out;
      }
      return [data];
    }

    // ---------------- 事件
    sInput.addEventListener('input', () => { st.q = sInput.value; render(); });
    for (const b of sorts) b.addEventListener('click', () => { st.sort = b.dataset.k; for (const x of sorts) x.setAttribute('aria-pressed', String(x === b)); render(); });
    bZero.addEventListener('click', () => { st.zero = !st.zero; bZero.setAttribute('aria-pressed', String(st.zero)); render(); });
    bClr.addEventListener('click', () => { st.checked.clear(); renderBatch(); });
    bExpSel.addEventListener('click', () => exportIds(Array.from(st.checked), false));
    bDelSel.addEventListener('click', () => confirmDelete(Array.from(st.checked)));
    bAll.addEventListener('click', () => exportIds([], true));
    bImport.addEventListener('click', () => file.click());
    file.addEventListener('change', async () => {
      const f = file.files && file.files[0];
      file.value = '';
      if (f) await importText(await f.text());
    });
    // 其他分頁的刪除、匯入，以及新訊息（筆數）：重新整理清單（新訊息最多每 3 秒一次）
    let pendingCounts = 0;
    const onMsg = (m) => {
      if (!m || typeof m !== 'object') return;
      if (m.type === RT.STREAMS_CHANGED) refresh();
      else if (m.type === RT.NEW_MESSAGES && !pendingCounts) pendingCounts = setTimeout(() => { pendingCounts = 0; refresh(); }, 3000);
    };
    try { chrome.runtime.onMessage.addListener(onMsg); } catch (_) { /* ignore */ }

    const ready = (async () => { await loadRecent(); await refresh(); })();
    return { ready, refresh, render, refreshEnded, setCurrent, openStream, confirmDelete, doDelete, exportIds, importText, state: st,
      els: { list, search: sInput, sorts, zero: bZero, batch, expSel: bExpSel, delSel: bDelSel, all: bAll, importBtn: bImport, status: stat, statusText: statText, fallback: bFallback, dialog: dlg, help },
      _onMessage: onMsg };
  }

  root.YTCAS_SESSIONS = { mount, exportName, status, matches, sortStreams, groupStreams, fmtSize, fmtDateTime };

  // backend.html：<aside id="sessions" data-autostart>，檢視器（#app[data-sessions]）先掛上
  try {
    const side = document.getElementById('sessions');
    if (side && side.hasAttribute('data-autostart')) {
      const viewer = () => root.YTCAS_VIEWER && root.YTCAS_VIEWER.current;
      root.YTCAS_SESSIONS.current = mount(side, { open: (v) => { const c = viewer(); if (c) c.load(v); } });
      const c = viewer();
      if (c) c.ready.then(() => root.YTCAS_SESSIONS.current.setCurrent(c.state.videoId)).catch(() => {});
    }
  } catch (e) { console.warn('[ytcas] 場次清單啟動失敗', C.asciiOnly(e && e.message)); }
})(typeof globalThis !== 'undefined' ? globalThis : self);
