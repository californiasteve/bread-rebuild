// Usage: (serve the repo root on http://127.0.0.1:8765) node test/run-engine.js <config.json> <out.pdf> [overridesJSON]
const puppeteer = require('puppeteer-core');
const fs = require('fs');
(async () => {
  const [cfgPath, out, ov] = process.argv.slice(2);
  const config = Object.assign(JSON.parse(fs.readFileSync(cfgPath, 'utf8')), ov ? JSON.parse(ov) : {});
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const page = await browser.newPage();
  page.on('console', m => { if (!/^progress/.test(m.text())) console.log('[page]', m.text()); });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto('http://127.0.0.1:8765/test/test.html');
  const t = Date.now();
  try {
    const r = await page.evaluate(c => window.runTest(c), config);
    fs.writeFileSync(out, Buffer.from(r.b64, 'base64'));
    console.log(JSON.stringify({ pages: r.pages, sheets: r.sheets, count: r.count, ms: r.ms, warnings: r.warnings, bytes: fs.statSync(out).size }));
  } catch (e) { console.log('ERROR', e.message); }
  await browser.close();
})();
