// Read the tail of the Antigravity conversation DOM via CDP.
const WS = 'ws://127.0.0.1:54064/devtools/page/F93FD7818FFEC1DDE57AC56C3288EC5F';
const ws = new WebSocket(WS);
let id = 0;
ws.onopen = () => ws.send(JSON.stringify({ id: ++id, method: 'Runtime.evaluate', params: { expression: 'document.body.innerText.slice(-1600)', returnByValue: true } }));
ws.onmessage = e => {
  try {
    const m = JSON.parse(e.data);
    if (m.id === 1) { console.log(m.result && m.result.result && m.result.result.value || ''); ws.close(); process.exit(0); }
  } catch (_) {}
};
ws.onerror = e => { console.log('WSERR', e.message || e); process.exit(1); };
setTimeout(() => process.exit(2), 8000);
