const path = require('path');
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.addInitScript(() => { try { localStorage.setItem('theologicus_wizard_skipped','1'); } catch(e){} });
  await page.goto('file:///' + path.resolve('THEOLOGICUS.html').replace(/\\/g,'/'), { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__v714Dict, null, { timeout: 60000 });
  await page.waitForTimeout(800);
  const r = await page.evaluate(() => {
    const p = document.createElement('div');
    p.id = 'probe'; p.textContent = 'Kenosis';
    p.style.cssText = 'position:fixed;left:100px;top:200px;padding:6px;z-index:1';
    document.body.appendChild(p);
    const before = {
      fromEl: window.__v714Dict.motDepuisElement(p),
      fromPoint: window.__v714Dict.motAuPoint(108,208),
      sel: String(window.getSelection() || ''),
      collapsed: window.getSelection() ? window.getSelection().isCollapsed : null,
      interdit: !!(p.closest && p.closest('a,button,input,textarea,select,[contenteditable="true"],#atc-bubble,#v714-card,#theo-lex-modal,.v713-modal,.v711-modal,[data-no-dict]'))
    };
    p.dispatchEvent(new MouseEvent('click', { bubbles:true, button:0, clientX:108, clientY:208 }));
    return { before: before, mot: (document.getElementById('v714-card')||{}).dataset };
  });
  console.log(JSON.stringify(r, null, 2));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
