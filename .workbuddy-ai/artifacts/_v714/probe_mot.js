const path = require('path');
const { chromium } = require('playwright');
const RACINE = path.resolve(process.env.BENCH_ROOT || path.resolve(__dirname, '../../..'));
const H = require(path.join(RACINE, 'tools', 'bench_common.js'));
const HTML = 'file:///' + path.join(RACINE, 'THEOLOGICUS.html').replace(/\\/g, '/');
(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.addInitScript(() => { try { localStorage.setItem('theologicus_wizard_skipped','1'); localStorage.setItem('theo_sync_on_v1','0'); } catch(e){} });
  await page.goto(HTML, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await H.adminLogin(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__v714Dict, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  const c = await page.evaluate(() => {
    const wrap = document.getElementById('chat-container');
    const d = document.createElement('div');
    d.className = 'message assistant'; d.dataset.msgId = String(Date.now());
    const c = document.createElement('div'); c.className='message-content'; c.id='mc-'+d.dataset.msgId;
    const p = document.createElement('p');
    p.textContent = "La kénose désigne l'abaissement volontaire du Christ : le terme grec kenosis vient de Philippiens.";
    c.appendChild(p); d.appendChild(c); wrap.appendChild(d);
    const i = p.textContent.indexOf('kenosis');
    const r = document.createRange(); r.setStart(p.firstChild, i); r.setEnd(p.firstChild, i + 7);
    const rb = r.getBoundingClientRect();
    return { x: rb.left + rb.width/2, y: rb.top + rb.height/2 };
  });
  await page.waitForTimeout(800);
  const m = await page.evaluate((c) => {
    const D = window.__v714Dict;
    const el = document.elementFromPoint(c.x, c.y);
    const r = document.caretRangeFromPoint ? document.caretRangeFromPoint(c.x, c.y) : null;
    let noeud = null, texte = null, offset = null, parent = null;
    if (r && r.startContainer) {
      noeud = r.startContainer.nodeType;
      texte = String(r.startContainer.textContent || '').slice(0, 80);
      offset = r.startOffset;
      parent = r.startContainer.parentElement ? r.startContainer.parentElement.tagName + '.' + (typeof r.startContainer.parentElement.className === 'string' ? r.startContainer.parentElement.className : '') : null;
    }
    return { cible: el ? el.tagName + '.' + (typeof el.className === 'string' ? el.className : '') : null,
      motAuPoint: D.motAuPoint(c.x, c.y), motElement: D.motDepuisElement(el),
      caret: { nodeType: noeud, parent: parent, offset: offset, texte: texte },
      html: el ? el.outerHTML.slice(0, 300) : null };
  }, c);
  console.log(JSON.stringify(m, null, 2));
  await browser.close();
})();
