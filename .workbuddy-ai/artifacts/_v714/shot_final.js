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
    d.className = 'message assistant'; d.id = 'shot-msg'; d.dataset.msgId = String(Date.now());
    const lab = document.createElement('div'); lab.className='msg-label'; lab.textContent='▸ THEOLOGICUS';
    const c = document.createElement('div'); c.className='message-content'; c.id='mc-'+d.dataset.msgId;
    const p = document.createElement('p');
    p.textContent = "L'abaissement volontaire du Christ structure toute la christologie ancienne, bien avant que le vocabulaire technique n'apparaisse.";
    c.appendChild(p); d.appendChild(lab); d.appendChild(c); wrap.appendChild(d);
    try { state.keys = state.keys || {}; state.keys.mistral = 'sk-test'; state.apiKey = 'sk-test';
      state.model = (typeof MODELS !== 'undefined' && MODELS[0]) ? MODELS[0].id : 'mistral-small-latest'; } catch (e) {}
    window.callLLM = async function () {
      await new Promise(r => setTimeout(r, 40));
      return JSON.stringify({ langue: 'français', forme: 'abaissement',
        translitteration: '', definition: "Action de s'abaisser ; en théologie, mouvement par lequel le Christ renonce volontairement à la gloire due à sa nature divine (Ph 2,7).",
        etymologie: "De « abaisser », bas latin bassus, « bas » ; calque du grec tapeinôsis.",
        racine: 'bas (latin bassus)', usage: 'Christologie, spiritualité ; opposé à « élévation ».',
        references: 'Philippiens 2,7-8 ; Irénée, Contre les hérésies III, 19.' });
    };
  });
  await page.waitForTimeout(1100);
  const c = await page.evaluate(() => {
    const p = document.querySelector('#shot-msg .message-content p');
    const n = p.firstChild, i = p.textContent.indexOf('abaissement');
    const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 11);
    const rb = r.getBoundingClientRect();
    return { x: rb.left + rb.width/2, y: rb.top + rb.height/2,
      rect: { l: rb.left, t: rb.top, r: rb.right, b: rb.bottom } };
  });
  await page.mouse.dblclick(c.x, c.y);
  await page.waitForTimeout(900);
  const etat = await page.evaluate((c) => {
    const card = document.getElementById('v714-card');
    const rb = card.getBoundingClientRect();
    const b = document.getElementById('atc-bubble');
    return { on: card.classList.contains('on'), mot: card.dataset.mot,
      recouvre: !(rb.right < c.rect.l || rb.left > c.rect.r || rb.bottom < c.rect.t || rb.top > c.rect.b),
      carte: { l: Math.round(rb.left), t: Math.round(rb.top), b: Math.round(rb.bottom), h: Math.round(rb.height) },
      bulle: b ? getComputedStyle(b).display : 'absente',
      texte: card.textContent.replace(/\s+/g, ' ').slice(0, 260) };
  }, c);
  console.log(JSON.stringify(etat, null, 2));
  await page.screenshot({ path: path.join(__dirname, 'shot_final.png') });

  /* Pastille du glossaire : que se passe-t-il au double-clic ? */
  await page.evaluate(() => { window.__v714Dict.close(); const m = document.getElementById('shot-msg'); if (m) m.remove(); });
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    const wrap = document.getElementById('chat-container');
    const d = document.createElement('div');
    d.className = 'message assistant'; d.id = 'shot-msg2'; d.dataset.msgId = String(Date.now());
    const c = document.createElement('div'); c.className='message-content'; c.id='mc-'+d.dataset.msgId;
    const p = document.createElement('p');
    p.textContent = "Le mot grec kenosis vient de Philippiens 2,7 et désigne l'anéantissement.";
    c.appendChild(p); d.appendChild(c); wrap.appendChild(d);
  });
  await page.waitForTimeout(1300);
  const chip = await page.evaluate(() => {
    const el = document.querySelector('#shot-msg2 .theo-lex-chip');
    if (!el) return null;
    const rb = el.getBoundingClientRect();
    return { x: rb.left + rb.width/2, y: rb.top + rb.height/2, terme: el.dataset.term };
  });
  console.log('pastille :', JSON.stringify(chip));
  if (chip) {
    await page.mouse.dblclick(chip.x, chip.y);
    await page.waitForTimeout(900);
    console.log('après double-clic pastille :', JSON.stringify(await page.evaluate(() => {
      const card = document.getElementById('v714-card');
      const modal = document.getElementById('theo-lex-modal');
      return { carte: card ? { on: card.classList.contains('on'), mot: card.dataset.mot } : null,
        modaleLexique: modal ? modal.classList.contains('open') : 'absente' };
    })));
  }
  await browser.close();
})();
