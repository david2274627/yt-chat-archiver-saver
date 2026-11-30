// T7-a 後台場次管理（src/sessions.js）測試。結果顯示在頁面並存於 window.__results。
// AC（SPEC 第 8 節 T7-a）：刪 1 場、批次刪 3 場後 DB 與清單一致；匯出 → 刪除 → 匯入後筆數與內容一致；
// 同一檔案匯入兩次不重複；0 則篩選正確；videoId 前 4 碼搜尋得到
(function () {
  'use strict';
  const DB = self.YTCAS_DB;
  const SS = self.YTCAS_SESSIONS;
  const M = self.__mock;
  const BG = self.YTCAS_BG;
  BG._setWakeChecked(true);
  const RT = self.YTCAS_CONST.RT;
  const tests = [];
  const test = (name, fn) => tests.push({ name, fn });
  function assert(c, m) { if (!c) throw new Error(m || 'assertion failed'); }
  function eq(a, b, m) { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error((m || 'not equal') + '：實際 ' + x + '，預期 ' + y); }
  const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(fn, ms, msg) { const t0 = performance.now(); while (!(await fn())) { if (performance.now() - t0 > (ms || 3000)) throw new Error('逾時：' + (msg || '')); await sleep(20); } }
  const PAGE = { id: 'testextid', url: 'chrome-extension://testextid/src/backend.html' };
  // 後台頁面 → background（與 chrome.runtime.sendMessage 相同的處理函式，sender 是擴充功能頁面）
  const send = (msg) => new Promise((resolve) => {
    let done = false;
    const ret = M.listeners.message[0](JSON.parse(JSON.stringify(msg)), PAGE, (r) => { done = true; resolve(r); });
    if (ret !== true && !done) resolve(undefined);
  });
  async function resetAll() {
    await DB.close();
    await req(indexedDB.deleteDatabase(M.TEST_DB));
    for (const a of ['sync', 'local', 'session']) chrome.storage[a]._reset();
    M.broadcasts.length = 0;
    chrome.tabs._tabs = [];
    chrome.downloads._list.length = 0; chrome.downloads._items.length = 0; chrome.downloads._override = null; chrome.downloads._cancel = false;
  }
  const host = document.getElementById('host');
  const T0 = 1_764_000_000_000;
  let seq = 0;
  const msg = (o) => Object.assign({ id: 'ChwK' + 'm' + (++seq), type: 'text', authorHandle: '@u' + (seq % 7), runs: [{ text: '內容 ' + seq }], timestampAbs: T0 + seq * 1000, videoOffsetSec: seq, phase: 'live' }, o || {});
  // 測試資料：6 場（含 0 則 1 場、斷線重接 2 段）
  async function seed() {
    const mk = async (v, stream, n, t) => {
      const ms = []; for (let i = 0; i < n; i++) ms.push(msg({ timestampAbs: t + i * 1000 }));
      await DB.saveMessages({ videoId: v, source: 'live', stream: Object.assign({ isLive: true }, stream), messages: ms });
    };
    await mk('G1Ov3wFEL5c', { title: '晚安雜談', channelHandle: '@chanA', startedAt: T0, startedAtSource: 'meta-actual', endedAt: T0 + 7200e3, endedAtSource: 'meta-actual' }, 30, T0);
    await mk('Ramen000001', { title: 'Japanese Ramen Simulator', channelHandle: '@chanB', startedAt: T0 + 86400e3, startedAtSource: 'meta-actual' }, 20, T0 + 86400e3);
    await mk('Ramen000002', { title: 'Japanese Ramen Simulator', channelHandle: '@chanB', startedAt: T0 + 86400e3 + 3600e3, startedAtSource: 'meta-actual' }, 8, T0 + 86400e3 + 3600e3);
    await mk('Empty000001', { title: '藍海嘯', channelHandle: '@chanC', scheduledStartAt: T0 - 86400e3 }, 0, 0);
    await mk('Other000001', { title: '另一場', channelHandle: '@chanD', startedAt: T0 + 2 * 86400e3, startedAtSource: 'meta-actual' }, 50, T0 + 2 * 86400e3);
    await mk('Other000002', { title: '第三場', channelHandle: '@chanD', startedAt: T0 + 3 * 86400e3, startedAtSource: 'meta-actual' }, 5, T0 + 3 * 86400e3);
  }
  const opened = [];
  async function mountS() {
    opened.length = 0;
    const s = SS.mount(host, { send, open: (v) => opened.push(v), now: () => T0 + 4 * 86400e3, noEndRefresh: true });
    await s.ready;
    return s;
  }
  const vids = (s) => Array.from(s.els.list.querySelectorAll('.sm-item')).map((n) => n.dataset.vid);
  const dlg = (s) => s.els.dialog;
  async function clickDialog(s, act) {
    await until(() => dlg(s).open, 3000, '對話框');
    const b = dlg(s).querySelector('[data-act="' + act + '"]');
    assert(b, '對話框按鈕 ' + act);
    b.click();
  }
  // 匯出的檔案內容：攔截 URL.createObjectURL 取得 Blob
  const blobs = [];
  const realCreate = URL.createObjectURL.bind(URL);
  URL.createObjectURL = (b) => { blobs.push(b); return realCreate(b); };
  const canon = (list) => list.map((m) => [m.id, m.videoId, m.type, m.authorHandle, JSON.stringify(m.runs), m.timestampAbs, m.phase]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));

  // ---------------------------------------------------------------- 純函式
  test('純函式：匯出檔名、狀態、搜尋（含 videoId 前 4 碼）、排序、斷線重接分組（只分組）', () => {
    const now = new Date(2026, 10, 30, 9, 5).getTime();
    eq([SS.exportName(now, ['G1Ov3wFEL5c'], false), SS.exportName(now, ['a', 'b', 'c'], true), SS.exportName(now, ['a', 'b'], false)],
      ['ytcas-20261130-G1Ov-1場.json', 'ytcas-20261130-all-3場.json', 'ytcas-20261130-multi-2場.json']);
    eq([SS.status({ endedAt: 1 }, now).t, SS.status({ scheduledStartAt: now + 3600e3, scheduledFuture: true }, now).t, SS.status({ startPending: true, scheduledStartAt: now - 60e3 }, now).t,
      SS.status({ isLive: true, startedAt: now - 3600e3, startedAtSource: 'meta-actual', lastMessageAt: now - 60e3 }, now).t], ['已結束', '待機室', '等待開播', '直播中']);
    const s = { videoId: 'G1Ov3wFEL5c', title: '晚安雜談', channelName: '小明', channelHandle: '@chanA' };
    eq(['g1ov', 'G1Ov', '雜談', '@chana', '小明', 'zzz'].map((q) => SS.matches(s, q)), [true, true, true, true, true, false]);
    const l = [{ videoId: 'a', startedAt: 1, messageCount: 5, approxBytes: 9 }, { videoId: 'b', startedAt: 3, messageCount: 1, approxBytes: 50 }, { videoId: 'c', startedAt: 2, messageCount: 9, approxBytes: 1 }];
    eq([SS.sortStreams(l, 'date'), SS.sortStreams(l, 'count'), SS.sortStreams(l, 'size')].map((x) => x.map((y) => y.videoId).join('')), ['bca', 'cab', 'bac']);
    const H = 3600e3;
    const g = SS.groupStreams([
      { videoId: 'r1', title: 'R', channelHandle: '@b', startedAt: 0, lastMessageAt: H },
      { videoId: 'r2', title: 'R', channelHandle: '@B', startedAt: 2 * H, lastMessageAt: 3 * H },
      { videoId: 'r3', title: 'R', channelHandle: '@b', startedAt: 20 * H },
      { videoId: 'x1', title: 'R', channelHandle: '@other', startedAt: H }]);
    eq([g.has('r1'), g.get('r1') === g.get('r2'), g.get('r1').members.length, g.has('r3'), g.has('x1')], [true, true, 2, false, false], '6 小時內同頻道同標題才分組');
  });

  test('清單：每項顯示標題、日期時:分、狀態、則數、大小、videoId 前 4 碼；搜尋 videoId 前 4 碼找得到；排序；0 則篩選；斷線重接分組', async () => {
    await resetAll(); await seed();
    const s = await mountS();
    eq(vids(s).length, 6);
    const it = s.els.list.querySelector('[data-vid="G1Ov3wFEL5c"]');
    const txt = it.textContent;
    assert(txt.includes('晚安雜談') && txt.includes('已結束') && txt.includes('30 則') && /\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}/.test(txt) && it.querySelector('.sm-vid').textContent === 'G1Ov' && /[KB]/.test(txt), txt);
    for (const b of ['YouTube ↗', '複製 ID', '匯出', '刪除']) assert(Array.from(it.querySelectorAll('button')).some((x) => x.textContent === b), '操作 ' + b);
    s.els.search.value = 'G1Ov'; s.els.search.dispatchEvent(new Event('input'));
    eq(vids(s), ['G1Ov3wFEL5c'], 'videoId 前 4 碼');
    s.els.search.value = 'ramen'; s.els.search.dispatchEvent(new Event('input'));
    eq(vids(s).sort(), ['Ramen000001', 'Ramen000002'], '標題（不分大小寫）');
    assert(/同一場（斷線重接 2 段）/.test(s.els.list.textContent), '分組標題');
    s.els.search.value = ''; s.els.search.dispatchEvent(new Event('input'));
    s.els.zero.click();
    eq(vids(s), ['Empty000001'], '0 則篩選');
    s.els.zero.click();
    s.els.sorts.find((b) => b.dataset.k === 'count').click();
    eq(vids(s)[0], 'Other000001', '依則數');
    s.els.sorts.find((b) => b.dataset.k === 'date').click();
    eq(vids(s)[0], 'Other000002', '依日期（新到舊）');
    // 開啟 → 最近開啟置頂；在 YouTube 開啟（新分頁）
    s.els.list.querySelector('[data-vid="Ramen000002"]').click();
    eq(opened, ['Ramen000002']);
    assert(s.els.list.querySelector('.sm-sec') && s.els.list.querySelector('.sm-sec').textContent === '最近開啟' && vids(s)[0] === 'Ramen000002', '最近開啟');
    eq((await chrome.storage.local.get('backendRecent')).backendRecent, ['Ramen000002']);
    const realOpen = window.open; const wo = []; window.open = (u, t, f) => { wo.push([u, t, f]); return null; };
    try { s.els.list.querySelector('[data-vid="G1Ov3wFEL5c"] button').click(); } finally { window.open = realOpen; }
    eq(wo, [['https://www.youtube.com/watch?v=G1Ov3wFEL5c', '_blank', 'noopener']]);
  });

  test('AC：刪 1 場（二次確認、收錄中警告、無法復原）→ DB 與清單一致、推播 STREAMS_CHANGED；取消不刪', async () => {
    await resetAll(); await seed();
    chrome.tabs._tabs = [{ id: 5, url: 'https://www.youtube.com/watch?v=Other000001' }];
    const s = await mountS();
    let p = s.confirmDelete(['Other000001']);
    await until(() => dlg(s).open);
    const t = dlg(s).textContent;
    assert(t.includes('1 場') && t.includes('50 則') && t.includes('另一場') && t.includes('收錄中') && t.includes('無法復原'), t);
    assert(dlg(s).querySelector('[data-act="export-delete"]'), '先匯出再刪除');
    await clickDialog(s, 'cancel');
    eq((await p).canceled, true);
    assert(await DB.getStream('Other000001'), '取消不刪');
    p = s.confirmDelete(['Other000001']);
    await clickDialog(s, 'delete');
    eq((await p).deleted, 1);
    eq([await DB.getStream('Other000001'), (await DB.queryMessages('Other000001')).length], [undefined, 0]);
    const db = (await DB.listStreams()).map((x) => x.videoId).sort();
    eq(vids(s).sort(), db, 'DB 與清單一致');
    assert(M.broadcasts.some((b) => b.type === RT.STREAMS_CHANGED && b.deleted && b.deleted.includes('Other000001')), '推播');
    assert(/已刪除 1 場/.test(s.els.statusText.textContent), s.els.statusText.textContent);
  });

  test('AC：批次刪 3 場（勾選）→ DB 與清單一致；其他分頁收到 STREAMS_CHANGED 也更新', async () => {
    await resetAll(); await seed();
    const s = await mountS();
    for (const v of ['Ramen000001', 'Ramen000002', 'Empty000001']) s.els.list.querySelector('[data-vid="' + v + '"] .sm-chk').click();
    assert(!s.els.batch.hidden && /已選 3 場/.test(s.els.batch.textContent), '批次列');
    const s2host = document.createElement('aside'); document.body.append(s2host);
    const s2 = SS.mount(s2host, { send, open: () => {} }); await s2.ready; // 另一個後台分頁
    try {
      s.els.delSel.click();
      await until(() => dlg(s).open);
      assert(/刪除 3 場/.test(dlg(s).textContent) && /共 3 場、28 則/.test(dlg(s).textContent), dlg(s).textContent);
      await clickDialog(s, 'delete');
      await until(() => vids(s).length === 3, 3000, '清單更新');
      const db = (await DB.listStreams()).map((x) => x.videoId).sort();
      eq([vids(s).sort(), db.length], [db, 3]);
      // 另一個分頁：background 的推播（實機由 chrome.runtime 送達）
      s2._onMessage(M.broadcasts.filter((b) => b.type === RT.STREAMS_CHANGED).pop());
      await until(() => vids(s2).length === 3, 3000, '其他分頁更新');
      assert(s.els.batch.hidden, '刪除後選取清空');
    } finally { s2host.remove(); }
  });

  test('AC：匯出 → 刪除 → 匯入後筆數與內容一致；同一檔案匯入兩次不重複；檔名 ytcas-日期-前4碼-1場.json', async () => {
    await resetAll(); await seed();
    const s = await mountS();
    const before = canon(await DB.queryMessages('G1Ov3wFEL5c'));
    blobs.length = 0;
    eq((await s.exportIds(['G1Ov3wFEL5c'], false)).ok, true);
    const want = SS.exportName(T0 + 4 * 86400e3, ['G1Ov3wFEL5c'], false);
    eq(chrome.downloads._list[0].filename, want, '下載檔名');
    await until(() => /已匯出 1 場、30 則/.test(s.els.statusText.textContent), 3000, s.els.statusText.textContent);
    const text = await blobs[blobs.length - 1].text();
    const p = s.confirmDelete(['G1Ov3wFEL5c']); await clickDialog(s, 'delete'); await p;
    eq((await DB.queryMessages('G1Ov3wFEL5c')).length, 0);
    let ip = s.importText(text);
    await until(() => dlg(s).open);
    const pv = dlg(s).textContent;
    assert(pv.includes('formatVersion 2') && pv.includes('1 場（新的 1 場）') && pv.includes('30 則（預計新增 30 則、已存在 0 則'), pv);
    await clickDialog(s, 'import');
    const r1 = await ip;
    eq([r1.ok, r1.result.added], [true, 30]);
    eq(canon(await DB.queryMessages('G1Ov3wFEL5c')), before, '內容一致');
    assert(vids(s).includes('G1Ov3wFEL5c'), '清單出現');
    ip = s.importText(text);
    await until(() => dlg(s).open);
    assert(dlg(s).textContent.includes('預計新增 0 則、已存在 30 則'), dlg(s).textContent);
    await clickDialog(s, 'import');
    const r2 = await ip;
    eq([r2.result.added, (await DB.queryMessages('G1Ov3wFEL5c')).length], [0, 30], '匯入兩次不重複');
    assert(M.broadcasts.some((b) => b.type === RT.STREAMS_CHANGED && b.imported), '匯入推播');
  });

  test('先匯出再刪除；全部匯出（all）與多場合併一檔（multi）；下載檔名被改寫時顯示實際檔名並提供後備下載', async () => {
    await resetAll(); await seed();
    const s = await mountS();
    blobs.length = 0;
    const p = s.confirmDelete(['Ramen000002']);
    await clickDialog(s, 'export-delete');
    eq((await p).deleted, 1);
    const data = JSON.parse(await blobs[0].text());
    eq([data.streams.map((x) => x.videoId), data.messages.length], [['Ramen000002'], 8], '刪除前匯出了那一場');
    await s.exportIds([], true);
    eq(chrome.downloads._list.pop().filename, SS.exportName(T0 + 4 * 86400e3, ['a', 'b', 'c', 'd', 'e'], true), '全部 5 場');
    await s.exportIds(['G1Ov3wFEL5c', 'Other000001'], false);
    const d2 = JSON.parse(await blobs[blobs.length - 1].text());
    eq([chrome.downloads._list.pop().filename.includes('-multi-2場'), d2.streams.length, d2.messages.length], [true, 2, 80], '多場合併一檔');
    chrome.downloads._override = (o, kind) => (kind === 'api' ? '7f3e-uuid.json' : null);
    await s.exportIds(['G1Ov3wFEL5c'], false);
    assert(!s.els.fallback.hidden && /不同/.test(s.els.statusText.textContent), s.els.statusText.textContent);
  });

  test('T7-a.1（39 漏掉第 1 點）先匯出再刪除：下載被取消 → 不刪除、顯示「匯出沒有完成，所以沒有刪除」；檔名被改寫但已完成 → 照常刪除', async () => {
    await resetAll(); await seed();
    const s = await mountS();
    chrome.downloads._cancel = true;
    let p = s.confirmDelete(['Ramen000002']);
    await clickDialog(s, 'export-delete');
    const r = await p;
    eq([r.canceled, r.exportFailed], [true, true]);
    assert(await DB.getStream('Ramen000002'), '沒有刪除');
    assert(/匯出沒有完成，所以沒有刪除/.test(s.els.statusText.textContent), s.els.statusText.textContent);
    chrome.downloads._cancel = false;
    chrome.downloads._override = (o, kind) => (kind === 'api' ? '7f3e-uuid.json' : null);
    p = s.confirmDelete(['Ramen000002']);
    await clickDialog(s, 'export-delete');
    eq((await p).deleted, 1, '檔名不同但已完成：照常刪除');
    assert(!(await DB.getStream('Ramen000002')));
    assert(/已刪除 1 場.*匯出檔：7f3e-uuid\.json/.test(s.els.statusText.textContent), '顯示實際檔名：' + s.els.statusText.textContent);
  });

  test('T7-a.1（39.1.3）沒有結束時間、最後一則超過 12 小時 → 「狀態不明」；開後台時批次補抓結束時間，有 endDate → 「已結束」', async () => {
    await resetAll(); await seed();
    const real = Date.now();
    self.fetch = async (u) => (String(u).includes('Other000001')
      ? new Response('<meta itemprop="startDate" content="' + new Date(T0 + 2 * 86400e3).toISOString() + '"><meta itemprop="endDate" content="' + new Date(T0 + 2 * 86400e3 + 3600e3).toISOString() + '">', { status: 200 })
      : new Response('', { status: 404 }));
    const s2host = document.createElement('aside'); document.body.append(s2host);
    try {
      const s = SS.mount(s2host, { send, open: () => {}, now: () => real });
      await s.ready;
      const tag = (v) => (s2host.querySelector('[data-vid="' + v + '"] .tagx') || {}).textContent || '';
      eq(tag('Other000001'), '狀態不明', '補抓前');
      await until(async () => (await DB.getStream('Other000001')).endedAt != null, 8000, '補抓結束時間');
      await s.refresh();
      eq([tag('Other000001'), tag('Ramen000001')], ['已結束', '狀態不明'], '抓到 → 已結束；抓不到 → 狀態不明');
      eq(tag('G1Ov3wFEL5c'), '已結束');
    } finally { self.fetch = self.__blockedFetch; s2host.remove(); }
  });

  test('T7-a.1（39 漏掉第 2 點）匯入分批：每批最多 N 則（場次、置頂、收錄紀錄在第一批）→ 結果與內容一致；預覽在本頁計算（不經 SW 訊息）', async () => {
    await resetAll(); await seed();
    const h2 = document.createElement('aside'); document.body.append(h2);
    try {
      const s = SS.mount(h2, { send, open: () => {}, now: () => T0 + 4 * 86400e3, noEndRefresh: true, importChunk: 7 });
      await s.ready;
      const before = canon(await DB.queryMessages('G1Ov3wFEL5c'));
      blobs.length = 0;
      await s.exportIds(['G1Ov3wFEL5c'], false);
      const text = await blobs[blobs.length - 1].text();
      const p = s.confirmDelete(['G1Ov3wFEL5c']); await clickDialog(s, 'delete'); await p;
      const sent0 = [];
      const ip = s.importText(text);
      await until(() => dlg(s).open);
      await clickDialog(s, 'import');
      const r = await ip;
      eq([r.ok, r.result.chunks, r.result.added, r.result.streams], [true, 5, 30, 1], '30 則 ÷ 7 → 5 批');
      eq(canon(await DB.queryMessages('G1Ov3wFEL5c')), before, '內容一致');
      assert(typeof r.preview.previewMs === 'number', '預覽耗時');
    } finally { h2.remove(); }
  });

  test('T7-a.1（39 漏掉第 2 點）大檔案（合成資料 20,000 則、3 場）：預覽與分批匯入的大小與耗時（記錄用）', async () => {
    await resetAll();
    const streams = [], messages = [];
    for (let k = 0; k < 3; k++) {
      const v = 'BigFile00' + k + 'x';
      streams.push({ videoId: v, title: '大檔 ' + k, channelHandle: '@big', startedAt: T0, isLive: false });
      for (let i = 0; i < (k === 0 ? 12000 : 4000); i++) messages.push({ id: 'ChwKbig' + k + '_' + i, videoId: v, type: 'text', authorHandle: '@u' + (i % 300), runs: [{ text: '大量訊息測試 ' + i + ' 這是一段稍長的內容，用來估計實際的檔案大小' }], timestampAbs: T0 + i * 1000, videoOffsetSec: i, phase: 'live', sources: ['live'] });
    }
    const text = JSON.stringify({ formatVersion: 2, app: self.YTCAS_CONST.EXPORT_APP, exportedAt: Date.now(), streams, messages, pinnedMessages: [], captureSessions: [] });
    const h2 = document.createElement('aside'); document.body.append(h2);
    try {
      const s = SS.mount(h2, { send, open: () => {}, now: () => T0, noEndRefresh: true });
      await s.ready;
      const t0 = performance.now();
      const ip = s.importText(text);
      await until(() => dlg(s).open, 60000, '預覽');
      const tPre = performance.now() - t0;
      assert(/20,000 則（預計新增 20,000 則/.test(dlg(s).textContent), dlg(s).textContent);
      const t1 = performance.now();
      await clickDialog(s, 'import');
      const r = await ip;
      const tImp = performance.now() - t1;
      eq([r.ok, r.result.chunks, r.result.added, r.result.streams], [true, 10, 20000, 3], '12000/2000 + 4000/2000 × 2 = 6 + 2 + 2 = 10 批');
      self.__bigImport = { bytes: text.length, previewMs: Math.round(tPre), importMs: Math.round(tImp), chunks: r.result.chunks };
      document.getElementById('summary').dataset.big = JSON.stringify(self.__bigImport);
    } finally { h2.remove(); }
  });

  test('匯入：格式不符、不是 JSON → 顯示原因、不寫入', async () => {
    await resetAll(); await seed();
    const s = await mountS();
    const n0 = (await DB.listStreams()).length;
    const ip = s.importText('{"foo":1}');
    await until(() => dlg(s).open);
    assert(/無法匯入/.test(dlg(s).textContent), dlg(s).textContent);
    await clickDialog(s, 'cancel');
    eq([(await ip).ok, (await DB.listStreams()).length], [false, n0]);
    const ip2 = s.importText('not json');
    await clickDialog(s, 'cancel');
    eq((await ip2).error, 'json');
  });

  // ---------------------------------------------------------------- 執行
  (async () => {
    const results = [];
    const list = document.getElementById('list');
    for (const t of tests) {
      const li = document.createElement('li');
      const t0 = performance.now();
      try {
        await t.fn();
        results.push({ name: t.name, ok: true });
        li.className = 'ok';
        li.textContent = '✅ ' + t.name + '（' + Math.round(performance.now() - t0) + ' ms）';
      } catch (e) {
        results.push({ name: t.name, ok: false, error: String(e && e.stack || e) });
        li.className = 'ng';
        li.textContent = '❌ ' + t.name + ' — ' + (e && e.message);
      }
      list.appendChild(li);
    }
    await resetAll();
    const pass = results.filter((r) => r.ok).length;
    document.getElementById('summary').textContent = `通過 ${pass} / ${results.length}`;
    self.__results = { pass, total: results.length, results };
  })();
})();
