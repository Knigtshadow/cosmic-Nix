// Inspect Antigravity conversation DOM via CDP to locate its message composer.
const WS = 'ws://127.0.0.1:54064/devtools/page/F93FD7818FFEC1DDE57AC56C3288EC5F';
const expr = `JSON.stringify([...document.querySelectorAll('textarea,[contenteditable=true],input[type=text]')].map(e => ({
  tag: e.tagName,
  ce: e.getAttribute('contenteditable'),
  ph: e.getAttribute('placeholder') || e.getAttribute('aria-label') || e.getAttribute('data-placeholder') || '',
  cls: String(e.className || '').slice(0,100)
})))`;
const ws = new WebSocket(WS);
let id = 0;
ws.onopen = () => ws.send(JSON.stringify({ id: ++id, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true } }));
ws.onmessage = e => {
  try {
    const m = JSON.parse(e.data);
    if (m.id === 1) { console.log(m.result && m.result.result && m.result.result.value || 'none'); ws.close(); process.exit(0); }
  } catch (_) {}
};
ws.onerror = e => { console.log('WSERR', e.message || e); process.exit(1); };
setTimeout(() => { console.log('TIMEOUT'); process.exit(2); }, 8000);
