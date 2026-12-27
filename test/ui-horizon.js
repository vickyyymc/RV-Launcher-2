/* Tangkapan layar katalog Horizon. Jalankan: node test/ui-horizon.js <folder> */
const { chromium } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');
const out = process.argv[2] || path.join(__dirname, 'shots');
fs.mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript({ path: path.join(__dirname, 'mock-bridge.js') });
  await page.goto('file://' + path.join(__dirname, '..', 'ui', 'index.html'));
  await page.waitForSelector('.irow');
  await page.click('#nav [data-page="inst"]'); await page.waitForTimeout(200);
  await page.click('[data-act="pick"][data-id="a4"]'); await page.waitForTimeout(200);
  await page.click('#nav [data-page="shader"]'); await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(out, 'h1-terpasang.png') });
  await page.click('[data-act="pktab"][data-v="browse"]'); await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(out, 'h2-jelajah.png') });
  await page.fill('#pk-q', 'gold'); await page.waitForTimeout(700);
  await page.click('[data-act="pk-install"]'); await page.waitForTimeout(400);
  console.log(errors.length ? 'ERROR ' + errors.join('|') : 'tanpa error JS');
  await browser.close();
})();
