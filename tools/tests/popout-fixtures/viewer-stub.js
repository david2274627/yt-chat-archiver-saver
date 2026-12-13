// 模擬面板 iframe：載入後送 PANEL_READY；記錄父頁送來的訊息（只有類型與數值）；__close() 送 PANEL_CLOSE
(function () {
  'use strict';
  window.__got = [];
  window.addEventListener('message', (e) => {
    if (e.source !== window.parent || !e.data || e.data.__ytcas !== true) return;
    window.__got.push(e.data);
  });
  const up = (type) => window.parent.postMessage({ __ytcas: true, type }, location.origin);
  window.__close = () => up('PANEL_CLOSE');
  window.__pageDiag = () => up('PAGE_DIAG'); // v64（T6-e）
  window.__loaded = () => window.parent.postMessage({ __ytcas: true, type: 'PANEL_LOADED', queryMs: 12.4, indexMs: 3, firstScreenMs: 20, sinceStartMs: 88, n: 5, extra: 'x' }, location.origin);
  // v64：?noready=1 → 不送 PANEL_READY（模擬面板沒有回應）；重新載入第 n 次（?readyAfter=n，以 sessionStorage 計數）才送
  const q = new URLSearchParams(location.search);
  const k = 'stubLoads:' + (q.get('tag') || '');
  const loads = Number(sessionStorage.getItem(k) || 0) + 1;
  sessionStorage.setItem(k, String(loads));
  window.__loads = loads;
  if (q.get('noready') === '1' && !(q.get('readyAfter') && loads >= Number(q.get('readyAfter')))) return;
  up('PANEL_READY');
})();
