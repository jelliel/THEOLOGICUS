const path = require('path');
const { chromium } = require('playwright');
const RACINE = path.resolve(process.env.BENCH_ROOT || path.resolve(__dirname, '../../..'));
const H = require(path.join(RACINE, 'tools', 'bench_common.js'));
const HTML = 'file:///' + path.join(RACINE, 'THEOLOGICUS.html').replace(/\\/g, '/');
const SEMER = (args) => {
  const wrap = document.getElementById('chat-container');
  const d = document.createElement('div');
  d.className = 'message assistant'; d.id = 'shot-msg'; d.dataset.msgId = String(Date.now());
  const lab = document.createElement('div'); lab.className='msg-label'; lab.textContent='▸ THEOLOGICUS';
  const c = document.createElement('div'); c.className='message-content'; c.id='mc-'+d.dataset.msgId;
  const p = document.createElement('p'); p.textContent = args.texte;
  c.appendChild(p); d.appendChild(lab); d.appendChild(c); wrap.appendChild(d);
  return true;
};
const COORD = (mot) => {
  const p = document.querySelector('#shot-msg .message-content p');
  const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = w.nextNode())) {
    const i = n.textContent.indexOf(mot);
    if (i >= 0) {
      const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + mot.length);
      const rb = r.getBoundingClientRect();
      return { x: rb.left + rb.width/2, y: rb.top + rb.height/2,
        rect: { l: rb.left, t: rb.top, r: rb.right, b: rb.bottom } };
    }
  }
  return null;
};
(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.addInitScript(() => { try { localStorage.setItem('theologicus_wizard_skipped','1'); localStorage.setItem('theo_sync_on_v1','0'); } catch(e){} });
  await page.goto(HTML, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await H.adminLogin(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__v714Dict, null, { timeout: 60000 });
  await page.waitForTimeout(1500);

  /* Cas 1 — mot ORDINAIRE (pas au glossaire) */
  await page.evaluate(SEMER, { texte: "L'abaissement volontaire du Christ est un motif ancien, repris par plusieurs épîtres." });
  await page.waitForTimeout(1100);
  let c = await page.evaluate(COORD, 'abaissement');
  console.log('cible mot ordinaire :', JSON.stringify(c));
  await page.mouse.dblclick(c.x, c.y);
  await page.waitForTimeout(1000);
  const cas1 = await page.evaluate((c) => {
    const card = document.getElementById('v714-card');
    if (!card) return { carte: 'absente' };
    const rb = card.getBoundingClientRect();
    return { on: card.classList.contains('on'), mot: card.dataset.mot,
      recouvre: !(rb.right < c.rect.l || rb.left > c.rect.r || rb.bottom < c.rect.t || rb.top > c.rect.b),
      carte: { l: Math.round(rb.left), t: Math.round(rb.top), b: Math.round(rb.bottom) },
      motRect: { t: Math.round(c.rect.t), b: Math.round(c.rect.b) },
      texte: card.textContent.slice(0, 110) };
  }, c);
  console.log('CAS 1 (mot ordinaire) :', JSON.stringify(cas1, null, 2));
  await page.screenshot({ path: path.join(__dirname, 'shot_v718_mot.png') });

  /* Cas 2 — mot du GLOSSAIRE (remplacé par une pastille bouton) */
  await page.evaluate(() => { window.__v714Dict.close(); const m = document.getElementById('shot-msg'); if (m) m.remove(); });
  await page.waitForTimeout(300);
  await page.evaluate(SEMER, { texte: "La kénose désigne l'abaissement volontaire du Christ selon Philippiens." });
  await page.waitForTimeout(1200);
  const c2 = await page.evaluate(() => {
    const chip = document.querySelector('#shot-msg .theo-lex-chip');
    if (!chip) return null;
    const rb = chip.getBoundingClientRect();
    return { x: rb.left + rb.width/2, y: rb.top + rb.height/2, terme: chip.dataset.term, html: chip.outerHTML.slice(0, 90) };
  });
  console.log('cible pastille lexique :', JSON.stringify(c2));
  if (c2) {
    await page.mouse.dblclick(c2.x, c2.y);
    await page.waitForTimeout(1000);
    const cas2 = await page.evaluate(() => {
      const card = document.getElementById('v714-card');
      const modal = document.getElementById('theo-lex-modal');
      return { carte: card ? { on: card.classList.contains('on'), mot: card.dataset.mot } : null,
        modaleLexique: modal ? modal.classList.contains('open') : 'absente' };
    });
    console.log('CAS 2 (pastille glossaire) :', JSON.stringify(cas2, null, 2));
    await page.screenshot({ path: path.join(__dirname, 'shot_v718_pastille.png') });
  }
  await browser.close();
})();
