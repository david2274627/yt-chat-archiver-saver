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
  up('PANEL_READY');
})();
