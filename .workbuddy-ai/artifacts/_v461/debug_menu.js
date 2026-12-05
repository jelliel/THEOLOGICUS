const path = require('path');
const { chromium } = require('playwright');
const H = require('../../../tools/bench_common.js');
(async () => {
  const port = 8791;
  const relais = await H.spawnRelay({ port });
  const browser = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server'] });
  const page = await browser.newPage();
  await page.addInitScript(() => {
    localStorage.setItem('agnes_api_key', 'sk-test');
    localStorage.setItem('mistral_api_key_v1', 'sk-test');
    document.cookie = 'key_agnes=sk-test; path=/';
    document.cookie = 'key_mistral=sk-test; path=/';
  });
  await page.goto(`http://127.0.0.1:${port}/THEOLOGICUS.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(5000);
  const r = await page.evaluate(() => ({
    header: !!document.querySelector('.header-controls'),
    studio: !!document.getElementById('open-studio-modal'),
    aivideo: !!document.getElementById('open-aivideo-modal'),
    studioParent: (document.getElementById('open-studio-modal') || {}).parentElement?.className || null,
    panel: !!document.getElementById('v159-media-panel'),
    entree: !!document.getElementById('v461-entree'),
    v159: !!window.__v159Media,
    v461: !!window.__livro
  }));
  console.log(JSON.stringify(r, null, 2));
  await browser.close();
  H.killRelay(relais);
})().catch(e => { console.error(e); process.exit(1); });
