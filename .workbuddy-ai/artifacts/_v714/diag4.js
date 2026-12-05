/* DIAGNOSTIC 4 — deux mesures décisives :
   A. la bulle de sélection recouvre-t-elle le mot après le 1er double-clic ?
   B. si l'environnement n'ÉMET PAS `dblclick` (WebView), que se passe-t-il ? */
const path = require('path');
const { chromium } = require('playwright');
const H = require(path.join(process.env.BENCH_ROOT || path.resolve(__dirname, '../../..'), 'tools/bench_common.js'));
const RACINE = path.resolve(process.env.BENCH_ROOT || path.resolve(__dirname, '../../..'));
const HTML = 'file:///' + path.join(RACINE, 'THEOLOGICUS.html').replace(/\\/g, '/');

const SEMER = () => {
  const wrap = document.getElementById('chat-container');
  let d = document.getElementById('diag-msg');
  if (d) d.remove();
  d = document.createElement('div');
  d.className = 'message assistant'; d.id = 'diag-msg';
  d.dataset.msgId = String(Date.now());
  const lab = document.createElement('div'); lab.className = 'msg-label'; lab.textContent = '▸ THEOLOGICUS';
  const c = document.createElement('div'); c.className = 'message-content'; c.id = 'mc-' + d.dataset.msgId;
  c.innerHTML = '<p>Le mot grec kenosis vient de Philippiens 2:7 et désigne un abaissement.</p>';
  d.appendChild(lab); d.appendChild(c); wrap.appendChild(d);
  const noeud = c.querySelector('p').firstChild;
  const r = document.createRange(); r.setStart(noeud, 12); r.setEnd(noeud, 19);  /* kenosis */
  const rb = r.getBoundingClientRect();
  return { x: rb.left + rb.width / 2, y: rb.top + rb.height / 2, mot: r.toString(),
    rect: { l: Math.round(rb.left), t: Math.round(rb.top), w: Math.round(rb.width), h: Math.round(rb.height) } };
};

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.addInitScript(() => { try { localStorage.setItem('theologicus_wizard_skipped', '1'); localStorage.setItem('theo_sync_on_v1', '0'); } catch (e) {} });
  await page.goto(HTML, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await H.adminLogin(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__v714Dict, null, { timeout: 60000 });
  await page.waitForTimeout(1800);

  /* ── A ── */
  let cible = await page.evaluate(SEMER);
  console.log('cible A :', JSON.stringify(cible));
  await page.mouse.dblclick(cible.x, cible.y);
  await page.waitForTimeout(800);
  const A = await page.evaluate((c) => {
    const b = document.getElementById('atc-bubble');
    const card = document.getElementById('v714-card');
    const rb = b && getComputedStyle(b).display !== 'none' ? b.getBoundingClientRect() : null;
    const el = document.elementFromPoint(c.x, c.y);
    const recouvre = rb ? !(rb.right < c.rect.l || rb.left > c.rect.l + c.rect.w || rb.bottom < c.rect.t || rb.top > c.rect.t + c.rect.h) : false;
    return { bulle: rb ? { l: Math.round(rb.left), t: Math.round(rb.top), w: Math.round(rb.width), h: Math.round(rb.height) } : 'fermée',
      recouvreLeMot: recouvre,
      elementAuPointDuMot: el ? el.tagName + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '') : null,
      fiche: card ? { on: card.classList.contains('on'), mot: card.dataset.mot } : null };
  }, cible);
  console.log('A — après 1er double-clic :', JSON.stringify(A, null, 2));

  /* ── B : environnement SANS dblclick (WebView Android / certains hôtes) ── */
  await page.evaluate(() => {
    document.getElementById('v714-card').classList.remove('on');
    /* On coupe la livraison de `dblclick` : capture au plus haut et stop. */
    window.__sansDblclick = function (e) { e.stopImmediatePropagation(); };
    window.addEventListener('dblclick', window.__sansDblclick, true);
  });
  cible = await page.evaluate(SEMER);
  /* Vrai double-clic souris : mousedown/up/click ×2 + dblclick (bloqué). */
  await page.mouse.dblclick(cible.x, cible.y);
  await page.waitForTimeout(800);
  const B = await page.evaluate(() => {
    const card = document.getElementById('v714-card');
    return { fiche: card ? { on: card.classList.contains('on'), mot: card.dataset.mot } : null,
      sel: String(window.getSelection()).trim() };
  });
  console.log('\nB — sans `dblclick` (simulation WebView) :', JSON.stringify(B, null, 2));

  /* ── B2 : le cas APK — pas de dblclick, sélection par appui long ── */
  await page.evaluate(() => { document.getElementById('v714-card').classList.remove('on'); });
  cible = await page.evaluate(SEMER);
  await page.evaluate((c) => {
    const el = document.elementFromPoint(c.x, c.y);
    const r = document.createRange();
    /* l'appui long sélectionne le mot sans émettre dblclick */
    const p = document.querySelector('#diag-msg .message-content p');
    r.setStart(p.firstChild, 12); r.setEnd(p.firstChild, 19);
    const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: c.x, clientY: c.y }));
  }, cible);
  await page.waitForTimeout(600);
  const B2 = await page.evaluate(() => {
    const card = document.getElementById('v714-card');
    return { fiche: card ? { on: card.classList.contains('on'), mot: card.dataset.mot } : null };
  });
  console.log('\nB2 — sélection seule, sans dblclick :', JSON.stringify(B2, null, 2));

  /* ── C : motDepuisElement sur un paragraphe (le vrai bug mesuré) ── */
  const C = await page.evaluate(() => {
    const p = document.querySelector('#diag-msg .message-content p');
    const D = window.__v714Dict;
    return { premierMotDuParagraphe: D.motDepuisElement(p),
      texte: p.textContent.slice(0, 60),
      noeudsTexte: p.childNodes.length };
  });
  console.log('\nC — motDepuisElement sur un <p> réel :', JSON.stringify(C, null, 2));

  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
