const path = require('path');
const { chromium } = require('playwright');
const RACINE = path.resolve(process.env.BENCH_ROOT || path.resolve(__dirname, '../../..'));
const HTML = 'file:///' + path.join(RACINE, 'THEOLOGICUS.html').replace(/\\/g, '/');
(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.addInitScript(() => { try { localStorage.setItem('theologicus_wizard_skipped', '1'); } catch (e) {} });
  await page.goto(HTML, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForFunction(() => !!window.__v714Dict, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  const info = await page.evaluate(() => {
    const auPoint = (x, y) => { const e = document.elementFromPoint(x, y); return e ? e.tagName + '#' + e.id + '.' + (typeof e.className === 'string' ? e.className : '') : null; };
    const overlays = [];
    document.querySelectorAll('body > div, body > section').forEach(d => {
      const cs = getComputedStyle(d);
      if (cs.display !== 'none' && cs.position === 'fixed' && cs.zIndex && parseInt(cs.zIndex) > 100) {
        overlays.push({ id: d.id, cls: typeof d.className === 'string' ? d.className : '', z: cs.zIndex, w: d.offsetWidth, h: d.offsetHeight });
      }
    });
    return { overlays, centre: auPoint(640, 450), haut: auPoint(640, 200), bas: auPoint(640, 700),
      chat: (function(){ const c = document.getElementById('chat-container'); return c ? { enfants: c.children.length, texte: c.textContent.trim().slice(0,200) } : null; })() };
  });
  console.log(JSON.stringify(info, null, 2));
  await browser.close();
})();
