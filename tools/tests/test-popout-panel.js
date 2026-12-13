// v61（T6-c，SPEC F-19 第 6 點）彈出視窗優化面板（src/popout-panel.js）測試。結果顯示在頁面並存於 window.__results。
(function () {
  'use strict';
  const tests = [];
  const test = (name, fn) => tests.push({ name, fn });
  function assert(c, m) { if (!c) throw new Error(m || 'assertion failed'); }
  function eq(a, b, m) { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error((m || 'not equal') + '：實際 ' + x + '，預期 ' + y); }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(fn, ms, msg) { const t0 = performance.now(); while (!(await fn())) { if (performance.now() - t0 > (ms || 3000)) throw new Error('逾時：' + (msg || '')); await sleep(20); } }

  const frame = document.getElementById('chat');
  const W = () => frame.contentWindow;
  const D = () => frame.contentDocument;
  const q = (sel) => D().querySelector(sel);
  // 模擬頁的 #chat 從 40px 開始（頂部列 40px）
  const place = (el, top, h) => { el.hidden = false; el.style.top = (top - 40) + 'px'; el.style.height = h + 'px'; };
  const placeAbs = (el, top, h) => { el.hidden = false; el.style.top = top + 'px'; el.style.height = h + 'px'; };
  function reset() {
    place(q('yt-live-chat-banner-manager'), 485, 53);
    place(q('#panel-pages'), 538, 62);
    q('#input-panel').style.height = '62px';
    q('#action-panel').hidden = true;
    q('#ov-child').hidden = true;
    for (const s of ['yt-emoji-picker-renderer', 'yt-live-chat-message-buy-flow-renderer', '#hdr-dd', '#product-picker', '#purchase-page']) q(s).hidden = true;
    q('#input-panel').hidden = false;
  }
  const P = () => W().YTCAS_CONST.PANEL;
  const L = (m, top) => W().YTCAS_POPOUT_PANEL.layout({ m, top }, P());
  const panelEl = () => D().getElementById('ytcas-popout-panel');
  const box = () => { const p = panelEl(); return p && !p.hidden ? [p.offsetTop, p.offsetHeight] : null; };
  const vis = (sel) => W().getComputedStyle(q(sel)).visibility;
  const stub = () => panelEl() && panelEl().querySelector('iframe').contentWindow;

  let pp = null;
  const logs = [];
  const states = [];
  function make(extra) {
    return W().YTCAS_POPOUT_PANEL.create(Object.assign({ doc: D(), win: W(), C: W().YTCAS_CONST, S: W().YTCAS_SEL, CI: W().YTCAS_CHAT_INPUT, videoId: 'vidPOPOUT01',
      viewerUrl: (v) => '/tools/tests/popout-fixtures/viewer-stub.html?embed=1&host=popout&v=' + encodeURIComponent(v), extOrigin: location.origin,
      onLog: (r, d) => logs.push([r, d]), onState: (s) => states.push(s) }, extra || {}));
  }

  test('layout（純函式）：輸入列上方／彈窗上方／沒有輸入區到底／剩餘高度不足退讓（`$` 流程中不退讓）／視窗太矮', async () => {
    await until(() => W() && W().YTCAS_POPOUT_PANEL && q('#input-panel'), 3000, 'fixture 載入');
    eq(L({ vh: 600, hasInput: true, bottomZoneHeight: 115 }, 40), { mode: 'input', top: 40, height: 445, paused: false }, '輸入列＋置頂列');
    eq(L({ vh: 600, hasInput: true, bottomZoneHeight: 115, popupOpen: true, popupTop: 250 }, 40), { mode: 'popup', top: 40, height: 202, paused: false }, '表符選單：250 − 8 − 40');
    eq(L({ vh: 600, hasInput: true, bottomZoneHeight: 115, popupOpen: true, popupTop: 540 }, 40).height, 437, '彈窗在互動區內：以互動區頂端為準（485 − 8 − 40）');
    eq(L({ vh: 600, hasInput: true, bottomZoneHeight: 115, popupOpen: true, popupTop: 20 }, 40).height, 0, '彈窗高過頂部列：高度 0（不為負）');
    eq(L({ vh: 600, hasInput: false, bottomZoneHeight: 0 }, 40), { mode: 'none', top: 40, height: 560, paused: false }, '沒有輸入區（重播）：到底');
    eq(L({ vh: 600, hasInput: true, bottomZoneHeight: 500 }, 40), { mode: 'small', top: 40, height: 0, paused: true }, '剩 60px < 80：退讓');
    eq(L({ vh: 600, hasInput: true, bottomZoneHeight: 500, purchase: true }, 40).paused, false, '`$` 流程進行中：不退讓');
    eq(L({ vh: 180, hasInput: true, bottomZoneHeight: 60 }, 40).mode, 'small', '視窗高度 < 200');
  });

  test('開啟：面板是 body 的 position: absolute（不是 fixed）、從頂部列下緣到底部互動區上緣（原生置頂列隱藏 → 只算輸入列 62px）；#item-list 與置頂列隱藏、頂部列保留；點底部互動區點到的是原生元素', async () => {
    reset();
    pp = make().start();
    await until(() => box(), 3000, '面板掛上');
    eq(panelEl().parentElement, D().body, '掛在 body');
    eq(W().getComputedStyle(panelEl()).position, 'absolute');
    await until(() => JSON.stringify(box()) === '[40,498]', 3000, '位置 ' + JSON.stringify(box()));
    eq([panelEl().offsetLeft, panelEl().offsetWidth], [0, 360], '左右與 renderer 相同');
    eq([vis('#item-list'), vis('yt-live-chat-header-renderer'), vis('yt-live-chat-banner-manager')], ['hidden', 'visible', 'hidden']);
    eq(pp.state().mode, 'input');
    // AC：可打字、可點 `$`（底部互動區上面沒有面板）；訊息列表範圍點到的是面板
    const atInput = D().elementFromPoint(100, 570);
    assert(atInput && q('#panel-pages').contains(atInput), '底部互動區點到原生元素：' + (atInput && atInput.tagName));
    assert(D().elementFromPoint(100, 200) === panelEl().querySelector('iframe'), '訊息列表範圍是面板 iframe');
    assert(D().elementFromPoint(100, 20).closest('yt-live-chat-header-renderer'), '頂部列可點');
  });

  test('面板訊息：PANEL_READY → THEME、PANEL_STATE { paused: false }、PANEL_INSET { bottom: 0 }；收錄狀態轉給面板；不送 VOD_TIME', async () => {
    await until(() => stub() && stub().__got && stub().__got.some((m) => m.type === 'PANEL_INSET'), 3000, 'PANEL_READY 回應');
    const types = stub().__got.map((m) => m.type);
    assert(types.includes('THEME') && types.includes('PANEL_STATE'), types.join(','));
    eq(stub().__got.find((m) => m.type === 'PANEL_INSET').bottom, 0);
    eq(stub().__got.find((m) => m.type === 'PANEL_STATE').paused, false);
    eq(stub().__got.find((m) => m.type === 'THEME').theme, 'light');
    pp.capture({ videoId: 'vidPOPOUT01', capturing: true, reason: null, f12: 'ok', viewMode: 'live' });
    await until(() => stub().__got.some((m) => m.type === 'CAPTURE_STATUS' && m.capturing === true), 2000, 'CAPTURE_STATUS');
    assert(!stub().__got.some((m) => m.type === 'VOD_TIME'), '沒有 VOD_TIME');
    assert(panelEl().querySelector('iframe').src.includes('host=popout'), '面板網址帶 host=popout');
  });

  test('投票卡（#action-panel）出現 → 面板下緣移到投票卡上方（投票卡完整露出）；收起 → 回到原位', async () => {
    place(q('#action-panel'), 355, 130);
    await until(() => JSON.stringify(box()) === '[40,315]', 3000, '投票卡上方 ' + JSON.stringify(box()));
    eq(vis('#action-panel'), 'visible');
    const atPoll = D().elementFromPoint(100, 400);
    assert(atPoll && q('#action-panel').contains(atPoll), '投票卡可點');
    q('#action-panel').hidden = true;
    await until(() => JSON.stringify(box()) === '[40,498]', 3000, '回到原位');
  });

  test('表符選單 → popup 模式（面板縮到選單上方 8px）；關閉 → input', async () => {
    placeAbs(q('yt-emoji-picker-renderer'), 250, 290);
    await until(() => pp.state().mode === 'popup', 3000, 'popup');
    eq(box(), [40, 202]);
    q('yt-emoji-picker-renderer').hidden = true;
    await until(() => pp.state().mode === 'input' && JSON.stringify(box()) === '[40,498]', 3000, '回到 input');
  });

  test('`$` 流程：#panel-pages 變高 → 面板跟著縮；剩餘高度不足仍不退讓（purchase）', async () => {
    q('#input-panel').hidden = true;
    q('#purchase-page').hidden = false;
    place(q('#panel-pages'), 140, 460);
    await until(() => JSON.stringify(box()) === '[40,100]', 3000, '$ 流程 ' + JSON.stringify(box()));
    eq(pp.state().paused, false);
    place(q('#panel-pages'), 90, 510);
    await until(() => JSON.stringify(box()) === '[40,50]', 3000, '剩 50px 也不退讓 ' + JSON.stringify(box()));
    eq(pp.state().paused, false);
    reset();
    await until(() => JSON.stringify(box()) === '[40,498]', 3000, '回到原位');
  });

  test('視窗太矮（< 200px）→ 退讓：面板隱藏、原生列表還原、onState paused；恢復後重新覆蓋', async () => {
    frame.style.height = '180px';
    await until(() => pp.state().paused, 3000, '退讓');
    eq([panelEl().hidden, vis('#item-list')], [true, 'visible']);
    assert(states.some((s) => s.on && s.paused && s.reason === 'small'), 'onState paused');
    await until(() => stub().__got.some((m) => m.type === 'PANEL_STATE' && m.paused === true), 2000, '面板收到 paused');
    frame.style.height = '600px';
    await until(() => !pp.state().paused && JSON.stringify(box()) === '[40,498]', 3000, '恢復');
    eq(vis('#item-list'), 'hidden');
  });

  test('面板的「關閉」（PANEL_CLOSE）→ 移除面板、原生列表還原、onState on:false；toggle → 重新開啟', async () => {
    stub().__close();
    await until(() => !panelEl(), 2000, '移除');
    eq([vis('#item-list'), vis('yt-live-chat-banner-manager')], ['visible', 'visible']);
    eq(states[states.length - 1], { on: false, paused: false, reason: null });
    assert(!D().getElementById('ytcas-popout-style'), '樣式一併移除');
    pp.toggle('header');
    await until(() => JSON.stringify(box()) === '[40,498]', 3000, '重新開啟');
    eq(states[states.length - 1].on, true);
  });

  test('其他來源的 PANEL_CLOSE 不接受（不是面板 iframe 或 origin 不符）', async () => {
    pp._onMessage({ source: W(), origin: location.origin, data: { __ytcas: true, type: 'PANEL_CLOSE' } });
    pp._onMessage({ source: stub(), origin: 'https://evil.example', data: { __ytcas: true, type: 'PANEL_CLOSE' } });
    await sleep(100);
    assert(panelEl(), '面板仍在');
  });

  test('destroy：面板與樣式移除、原生列表與置頂列還原；紀錄只有原因代碼與數字（不含文字）', async () => {
    pp.destroy();
    eq([!!panelEl(), !!D().getElementById('ytcas-popout-style'), vis('#item-list'), vis('yt-live-chat-banner-manager')], [false, false, 'visible', 'visible']);
    const s = JSON.stringify(logs);
    assert(!s.includes('聊天室') && !s.includes('"$"'), '沒有文字');
    const reasons = Array.from(new Set(logs.map((x) => x[0])));
    assert(reasons.every((r) => ['panel-open', 'panel-close', 'panel-pause', 'panel-resume', 'layout', 'panel-ready-time'].includes(r)), reasons.join(','));
  });

  // ---------------------------------------------------------------- v64（T6-e）載入保護、頁面診斷框
  const stubUrl = (q) => (v) => '/tools/tests/popout-fixtures/viewer-stub.html?embed=1&host=popout&v=' + encodeURIComponent(v) + '&' + q;
  const loading = () => panelEl() && panelEl().querySelector('.ytcas-loading');

  test('v64 載入保護：載入狀態在 iframe 下層；PANEL_READY 後隱藏、記 panel-ready-time（ms、attempt 0）；PANEL_LOADED 只記數字', async () => {
    reset(); logs.length = 0;
    pp = make().start();
    await until(() => loading(), 2000, '載入狀態');
    assert(panelEl().firstElementChild === loading(), '在 iframe 前面（iframe 有 z-index，載入狀態只在 iframe 沒畫東西時看得到）');
    eq(W().getComputedStyle(panelEl().querySelector('iframe')).zIndex, '1');
    await until(() => loading().hidden, 3000, 'READY 後隱藏');
    const r = logs.find((x) => x[0] === 'panel-ready-time');
    assert(r && Number.isFinite(r[1].ms) && r[1].attempt === 0 && r[1].hidden === false, JSON.stringify(r));
    stub().__loaded();
    await until(() => logs.some((x) => x[0] === 'panel-loaded'), 2000, 'PANEL_LOADED');
    eq(logs.find((x) => x[0] === 'panel-loaded')[1], { queryMs: 12, indexMs: 3, firstScreenMs: 20, sinceStartMs: 88, n: 5 }, '只有數字（四捨五入）');
    pp.destroy();
    assert(!D().querySelector('.ytcas-loading'), 'destroy 後移除');
  });

  test('v64 逾時重新載入：沒有 PANEL_READY → 逾時（iframeLoaded）→ 重新載入；第 3 次載入才回應 → 記 attempt 2、狀態隱藏', async () => {
    reset(); logs.length = 0;
    W().sessionStorage.removeItem('stubLoads:r1');
    pp = make({ viewerUrl: stubUrl('noready=1&readyAfter=3&tag=r1'), loadTimeoutMs: 400 }).start();
    await until(() => loading() && /逾時/.test(loading().textContent), 3000, '逾時提示');
    await until(() => logs.some((x) => x[0] === 'panel-ready-time'), 5000, '第 3 次載入回應');
    const to = logs.filter((x) => x[0] === 'panel-load-timeout').map((x) => [x[1].attempt, x[1].iframeLoaded]);
    eq(to, [[0, true], [1, true]], '兩次逾時，iframe 都有載入（＝載入了但沒回應）');
    eq(logs.find((x) => x[0] === 'panel-ready-time')[1].attempt, 2);
    assert(loading().hidden, '隱藏');
    pp.destroy();
  });

  test('v64 一直沒有回應：重試 2 次後顯示「重新載入面板」「關閉優化面板」；按關閉 → 面板移除、onState on:false', async () => {
    reset(); logs.length = 0; states.length = 0;
    W().sessionStorage.removeItem('stubLoads:r2');
    pp = make({ viewerUrl: stubUrl('noready=1&tag=r2'), loadTimeoutMs: 300 }).start();
    await until(() => pp.state().guard && pp.state().guard.failed, 4000, '放棄');
    eq(logs.filter((x) => x[0] === 'panel-load-timeout').length, 3, '3 次逾時（初次＋重試 2 次）');
    const bs = Array.from(loading().querySelectorAll('button')).map((b) => b.textContent);
    eq(bs, ['重新載入面板', '關閉優化面板']);
    assert(!loading().hidden && /沒有回應/.test(loading().textContent));
    // 重新載入：重新計時
    loading().querySelector('button').click();
    await until(() => logs.some((x) => x[0] === 'panel-load-retry'), 1000, 'retry');
    assert(!pp.state().guard.failed, '重新開始');
    await until(() => pp.state().guard && pp.state().guard.failed, 4000, '又放棄');
    Array.from(loading().querySelectorAll('button')).find((b) => b.textContent === '關閉優化面板').click();
    await until(() => !panelEl(), 1000, '面板移除');
    eq(states[states.length - 1].on, false);
    eq(vis('#item-list'), 'visible', '原生列表還原');
    pp.destroy();
  });

  test('v64 頁面診斷框：面板送 PAGE_DIAG → 畫在頁面（面板容器內）；表格、複製（文字＋JSON）、再送一次收起；取不到時顯示錯誤；只有筆數', async () => {
    reset(); logs.length = 0;
    const C = W().YTCAS_CONST;
    const fixture = { at: Date.parse('2026-12-13T12:00:00Z'), imageHosts: { since: '2026-12-12T03:57:48.000Z',
      beforeAfter: { 'gift.giftImage': { before: '222/230', beforePct: 96.5, after: '1/20', afterPct: 5 } },
      emptySticker: { count: 6, withAlt: 0, byStream: { G1Ov: 1 }, before: 6, after: 0 }, emptyGift: { count: 223, withName: 10, before: 222, after: 1, beforeWithName: 9, afterWithName: 1 }, notAllowed: {} } };
    let fail = false;
    const sent = [];
    pp = make({ diagSend: (m) => { sent.push(m); return fail ? Promise.reject(new Error('x')) : Promise.resolve(fixture); } }).start();
    await until(() => loading() && loading().hidden, 3000, 'ready');
    let copied = null;
    Object.defineProperty(W().navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { copied = t; } } });
    stub().__pageDiag();
    const box = () => D().getElementById('ytcas-page-diag');
    await until(() => box() && D().getElementById('ytcas-page-diag-status').dataset.state === 'done', 2000, '完成');
    assert(box().parentElement === panelEl(), '在面板容器內（頁面 DOM）');
    eq(W().getComputedStyle(box()).position, 'absolute', '不是 fixed');
    eq(sent.map((m) => [m.type, m.which]), [['DIAG_STATS', ['imageHosts', 'replayMerge']]]);
    eq(D().getElementById('ytcas-page-diag-text').textContent, C.diagStatsText(fixture));
    assert(box().textContent.includes('gift.giftImage') && box().textContent.includes('emptyGift: count 223'));
    D().getElementById('ytcas-page-diag-copy').click();
    await until(() => copied, 1000, '複製');
    eq(copied, C.diagStatsCopyText(fixture));
    assert(copied.includes('[JSON]') && copied.includes('"emptyGift"'), copied.slice(0, 80));
    await until(() => /已複製/.test(D().getElementById('ytcas-page-diag-status').textContent), 1000, '已複製');
    stub().__pageDiag();
    await until(() => box().hidden, 1000, '再送一次收起');
    fail = true;
    stub().__pageDiag();
    await until(() => D().getElementById('ytcas-page-diag-status').dataset.state === 'error', 2000, '錯誤');
    eq([D().getElementById('ytcas-page-diag-text').textContent, D().getElementById('ytcas-page-diag-copy').disabled], ['', true]);
    assert(!/https?:/.test(box().textContent), '不含網址');
    box().querySelector('.ytcas-pd-x').click();
    assert(box().hidden, '× 關閉');
    eq(logs.filter((x) => x[0] === 'page-diag').length, 3);
    delete W().navigator.clipboard;
    pp.destroy();
    assert(!D().getElementById('ytcas-page-diag'), 'destroy 後移除');
  });

  test('v65 網址帶 #ytcas-diag：面板掛上後自動打開診斷框（42.4 合併筆數一起算）；× 收起後不再自己打開；hash 拿掉再加回 → 再打開', async () => {
    reset(); logs.length = 0;
    const sent = [];
    const res = { at: 1, imageHosts: { since: 'x', beforeAfter: {}, emptySticker: {}, emptyGift: {}, notAllowed: {} },
      replayMerge: { total: { streams: 1, merged: 2, folded: 3, tempLeft: 1 }, streams: [{ v: 'I0m6', merged: 2, folded: 3, tempLeft: 1 }], truncated: 0 } };
    W().history.replaceState(null, '', '#ytcas-diag');
    pp = make({ diagSend: (m) => { sent.push(m); return Promise.resolve(res); } }).start();
    const box = () => D().getElementById('ytcas-page-diag');
    const state = () => D().getElementById('ytcas-page-diag-status') && D().getElementById('ytcas-page-diag-status').dataset.state;
    await until(() => box() && !box().hidden && state() === 'done', 2000, '自動打開');
    eq(sent[0].which, ['imageHosts', 'replayMerge']);
    assert(/\[42\.4 重播合併\] 場次 1 \/ 合併\(v65起\) 2 \/ 已合併紀錄 3 \/ 剩暫時id 1/.test(D().getElementById('ytcas-page-diag-text').textContent));
    assert(/^I0m6 +2 +3 +1$/m.test(D().getElementById('ytcas-page-diag-text').textContent), '每場一列');
    assert(logs.some((x) => x[0] === 'page-diag' && x[1].auto === true), '記 auto');
    box().querySelector('.ytcas-pd-x').click();
    W().dispatchEvent(new (W().HashChangeEvent)('hashchange'));
    await sleep(100);
    assert(box().hidden, '同一個 hash 不再自己打開');
    W().history.replaceState(null, '', '#');
    W().dispatchEvent(new (W().HashChangeEvent)('hashchange'));
    W().location.hash = 'foo&ytcas-diag';
    await until(() => !box().hidden, 2000, 'hash 改變 → 再打開');
    eq(sent.length, 2);
    pp.destroy();
    W().history.replaceState(null, '', W().location.pathname + W().location.search);
    // 沒有 hash：不自動打開
    reset(); sent.length = 0;
    pp = make({ diagSend: (m) => { sent.push(m); return Promise.resolve(res); } }).start();
    await sleep(200);
    eq([!!box(), sent.length], [false, 0]);
    pp.destroy();
  });

  // ---------------------------------------------------------------- 執行
  (async () => {
    const list = document.getElementById('list');
    const results = [];
    for (const t of tests) {
      const li = document.createElement('li');
      const t0 = performance.now();
      try { await t.fn(); li.className = 'ok'; li.textContent = '✅ ' + t.name + '（' + Math.round(performance.now() - t0) + ' ms）'; results.push({ name: t.name, ok: true }); }
      catch (e) { li.className = 'ng'; li.textContent = '❌ ' + t.name + ' — ' + (e && e.message); results.push({ name: t.name, ok: false, error: String(e && e.message) }); console.error(e); }
      list.appendChild(li);
    }
    const ok = results.filter((r) => r.ok).length;
    document.getElementById('summary').textContent = '通過 ' + ok + ' / ' + results.length;
    window.__results = results;
  })();
})();
