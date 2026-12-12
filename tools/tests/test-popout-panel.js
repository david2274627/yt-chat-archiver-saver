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
  const stub = () => panelEl() && panelEl().firstElementChild.contentWindow;

  let pp = null;
  const logs = [];
  const states = [];
  function make() {
    return W().YTCAS_POPOUT_PANEL.create({ doc: D(), win: W(), C: W().YTCAS_CONST, S: W().YTCAS_SEL, CI: W().YTCAS_CHAT_INPUT, videoId: 'vidPOPOUT01',
      viewerUrl: (v) => '/tools/tests/popout-fixtures/viewer-stub.html?embed=1&host=popout&v=' + encodeURIComponent(v), extOrigin: location.origin,
      onLog: (r, d) => logs.push([r, d]), onState: (s) => states.push(s) });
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
    eq(D().elementFromPoint(100, 200), panelEl().firstElementChild, '訊息列表範圍是面板 iframe');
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
    assert(panelEl().firstElementChild.src.includes('host=popout'), '面板網址帶 host=popout');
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
    assert(reasons.every((r) => ['panel-open', 'panel-close', 'panel-pause', 'panel-resume', 'layout'].includes(r)), reasons.join(','));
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
