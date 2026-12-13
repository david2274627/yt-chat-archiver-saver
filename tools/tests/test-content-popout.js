// v61（T6-c）彈出視窗環境實際載入 content.js：面板預設開啟、頂部列按鈕在本頁切換面板、面板網址帶 host=popout、沒有未捕捉的例外。
(function () {
  'use strict';
  const tests = [];
  const test = (name, fn) => tests.push({ name, fn });
  function assert(c, m) { if (!c) throw new Error(m || 'assertion failed'); }
  function eq(a, b, m) { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error((m || 'not equal') + '：實際 ' + x + '，預期 ' + y); }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(fn, ms, msg) { const t0 = performance.now(); while (!(await fn())) { if (performance.now() - t0 > (ms || 3000)) throw new Error('逾時：' + (msg || '')); await sleep(20); } }
  const $ = (s) => document.querySelector(s);
  const panel = () => document.getElementById('ytcas-popout-panel');
  const btn = () => document.getElementById('ytcas-header-btn');
  const vis = (s) => getComputedStyle($(s)).visibility;

  test('載入 content.js（彈出視窗環境）沒有錯誤；面板預設開啟：頂部列下緣到輸入列上緣、#item-list 隱藏、頂部列保留', async () => {
    await until(() => window.__loaded, 5000, 'fixture 載入');
    eq(window.__errors, [], '載入時的例外');
    await until(() => panel() && !panel().hidden && panel().offsetHeight === 490, 3000, '面板位置 ' + (panel() && [panel().offsetTop, panel().offsetHeight]));
    eq([panel().offsetTop, panel().offsetLeft, panel().offsetWidth], [48, 0, 360]);
    eq([vis('#item-list'), vis('yt-live-chat-header-renderer')], ['hidden', 'visible']);
    const f = panel().querySelector('iframe');
    assert(/^chrome-extension:\/\/testextid\/src\/viewer\.html\?embed=1&host=popout&v=vidPOPOUT01$/.test(f.src), f.src);
    assert(window.__sent.includes('CAPTURE_START'), '照常收錄：' + window.__sent.join(','));
  });

  test('頂部列按鈕：插在 ⋮ 之前、顯示「關閉優化面板」；點擊在本頁關閉／開啟面板（不送 postMessage 給上層）', async () => {
    await until(() => btn(), 3000, '頂部列按鈕');
    eq(btn().nextElementSibling, $('#live-chat-header-context-menu'), '在 ⋮ 之前');
    await until(() => btn().getAttribute('aria-label') === '關閉優化面板', 2000, '開啟中 ' + btn().getAttribute('aria-label'));
    assert(btn().classList.contains('ytcas-on'));
    btn().click();
    await until(() => !panel(), 2000, '關閉');
    eq([btn().getAttribute('aria-label'), vis('#item-list')], ['開啟優化面板', 'visible']);
    btn().click();
    await until(() => panel() && panel().offsetHeight === 490, 2000, '重新開啟');
    eq(btn().getAttribute('aria-label'), '關閉優化面板');
    eq(window.__errors, []);
  });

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
