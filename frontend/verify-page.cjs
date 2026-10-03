// Blank-page verification: load the served app in a real browser and report
// whether it actually renders, plus any console/page errors.
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();

  const errors = [];
  const consoleMsgs = [];
  page.on('console', (m) => consoleMsgs.push(`${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) =>
    errors.push(`requestfailed: ${r.url()} — ${r.failure()?.errorText}`),
  );

  const resp = await page.goto('http://localhost:5000/', {
    waitUntil: 'networkidle',
    timeout: 45000,
  });

  // give React a moment to mount
  await page.waitForTimeout(2500);

  const info = await page.evaluate(() => {
    const root = document.getElementById('react-root');
    return {
      httpTitle: document.title,
      rootExists: !!root,
      rootChildren: root ? root.children.length : -1,
      rootHtmlLen: root ? root.innerHTML.length : -1,
      bodyTextLen: document.body.innerText.length,
      bodyText: document.body.innerText.slice(0, 400),
      hasHeader: document.body.innerText.includes('CREATIVE STUDIO'),
      canvases: document.querySelectorAll('canvas').length,
    };
  });

  console.log('STATUS:', resp && resp.status());
  console.log(JSON.stringify(info, null, 2));
  console.log('\nPAGE ERRORS:', errors.length);
  errors.forEach((e) => console.log('  ', e));
  console.log('\nCONSOLE (last 25):');
  consoleMsgs.slice(-25).forEach((m) => console.log('  ', m.slice(0, 200)));

  await browser.close();
})().catch((e) => {
  console.error('FATAL:', e.message);
  process.exit(1);
});
