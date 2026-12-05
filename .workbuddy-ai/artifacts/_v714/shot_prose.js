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
    const p = document.createElement('p');
    p.textContent = "La dimension spirituelle du mariage relève du droit canonique et de la théologie.";
    c.appendChild(p); d.appendChild(c); wrap.appendChild(d);
    try { state.keys = state.keys || {}; state.keys.mistral='sk-test'; state.apiKey='sk-test';
      state.model = (typeof MODELS !== 'undefined' && MODELS[0]) ? MODELS[0].id : 'mistral-small-latest'; } catch(e){}
    window.callLLM = async function () {
      await new Promise(r => setTimeout(r, 60));
      return "Voici la définition :\n\n**Spirituelle** (adjectif) — qui se rapporte à l'Esprit, par opposition à ce qui est matériel.\n- En théologie : ce qui procède de l'Esprit Saint.\n- En droit canonique : le lien sacramental lui-même.";
    };
  });
  await page.waitForTimeout(900);
  const c = await page.evaluate(() => {
    const p = document.querySelector('#chat-container .message-content p');
    const i = p.textContent.indexOf('spirituelle');
    const r = document.createRange(); r.setStart(p.firstChild, i); r.setEnd(p.firstChild, i + 11);
    const rb = r.getBoundingClientRect();
    return { x: rb.left + rb.width/2, y: rb.top + rb.height/2 };
  });
  await page.mouse.dblclick(c.x, c.y);
  await page.waitForTimeout(900);
  const etat = await page.evaluate(() => {
    const card = document.getElementById('v714-card');
    return { on: card.classList.contains('on'), texte: card.textContent.replace(/\s+/g,' ').slice(0, 300) };
  });
  console.log(JSON.stringify(etat, null, 2));
  await page.screenshot({ path: path.join(__dirname, 'shot_prose.png') });
  await browser.close();
})();
