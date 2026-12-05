const path = require('path');
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.addInitScript(() => { try { localStorage.setItem('theologicus_wizard_skipped','1'); } catch(e){} });
  await page.goto('file:///' + path.resolve('THEOLOGICUS.html').replace(/\\/g,'/'), { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__v714Dict, null, { timeout: 60000 });
  await page.waitForTimeout(700);
  const r = await page.evaluate(async () => {
    await window.__v714Dict.open('Tawhid', { left: 120, top: 120 });
    const c = document.getElementById('v714-card');
    const btn = c.querySelector('[data-act="close"]');
    const before = c.classList.contains('on');
    btn.click();
    const after = c.classList.contains('on');
    const cs = getComputedStyle(c);
    const txt = getComputedStyle(c.querySelector('h4'));
    return { before, after, bg: cs.backgroundColor, color: cs.color, txtColor: txt.color,
      rect: c.getBoundingClientRect().toJSON() };
  });
  console.log(JSON.stringify(r, null, 2));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
