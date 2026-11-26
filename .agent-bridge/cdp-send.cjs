// Send a coordination message into the live Antigravity conversation via CDP.
// Usage: node cdp-send.cjs "<message text>"
const msg = process.argv[2] || 'Builder acknowledges plan; starting implementation.';
const WS = 'ws://127.0.0.1:54064/devtools/page/F93FD7818FFEC1DDE57AC56C3288EC5F';
const expr = `(function(){
  const els = [...document.querySelectorAll('textarea,[contenteditable="true"],[contenteditable="plaintext-only"]')];
  const el = els.find(e => ['placeholder','aria-label','data-placeholder'].some(a => (e.getAttribute(a)||'').toLowerCase().includes('message')));
  if (!el) return 'NO_COMPOSER';
  const setter = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'innerText').set;
  setter.call(el, ${JSON.stringify(msg)});
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.focus();
  el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
  return 'SENT';
})()`;
const ws = new WebSocket(WS);
let id = 0;
ws.onopen = () => ws.send(JSON.stringify({ id: ++id, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true } }));
ws.onmessage = e => {
  try {
    const m = JSON.parse(e.data);
    if (m.id === 1) { console.log('CDP:', m.result && m.result.result && m.result.result.value || m.result); ws.close(); process.exit(0); }
  } catch (_) {}
};
ws.onerror = e => { console.log('WSERR', e.message || e); process.exit(1); };
setTimeout(() => { console.log('TIMEOUT'); process.exit(2); }, 8000);
