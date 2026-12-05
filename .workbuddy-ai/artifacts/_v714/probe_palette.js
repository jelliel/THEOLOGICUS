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
  await page.evaluate(() => {
    const wrap = document.getElementById('chat-container');
    const d = document.createElement('div');
    d.className='message assistant'; d.dataset.msgId=String(Date.now());
    const c = document.createElement('div'); c.className='message-content'; c.id='mc-'+d.dataset.msgId;
    const p = document.createElement('p'); p.textContent = "Le mot abaissement apparaît ici dans une phrase.";
    c.appendChild(p); d.appendChild(c); wrap.appendChild(d);
  });
  await page.waitForTimeout(600);

  const r = await page.evaluate(() => {
    if (window.__v535Palette) window.__v535Palette.ouvrir();
    const SEL = 'a,button,input,textarea,select,[contenteditable="true"],[role],#atc-bubble,#v714-card,#theo-lex-modal,.v713-modal,.v711-modal,#archives-panel,#v159-media-panel,[class*="menu"],[class*="nav"],[class*="tab"],[data-tab],[data-no-dict],.theo-lex-t';
    const p = document.getElementById('v535-panel');
    const pieces = ['a','button','input','textarea','select','[contenteditable="true"]','[role]','[class*="menu"]','[class*="nav"]','[class*="tab"]','[data-tab]','[data-no-dict]'];
    const causes = pieces.filter(function (s) { try { return p.matches(s); } catch (e) { return false; } });
    const p2 = document.querySelector('#chat-container .message-content p');
    const rb = p2.getBoundingClientRect();
    const el = document.elementFromPoint(rb.left + 30, rb.top + 8);
    return { open: p.classList.contains('open'), display: getComputedStyle(p).display,
      zIndex: getComputedStyle(p).zIndex, role: p.getAttribute('role'),
      classes: p.className, causes: causes,
      auPointSurLeMessage: el ? el.tagName + '#' + el.id + '.' + (typeof el.className === 'string' ? el.className : '') : null,
      messageVisible: rb.width > 0 };
  });
  console.log(JSON.stringify(r, null, 2));
  await browser.close();
})();
