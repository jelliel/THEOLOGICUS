// Sonde du clignotement de la bulle « Add to chat ».
// On ouvre la bulle par une VRAIE sélection, puis on survole un de ses boutons
// à la souris réelle et on compte : ré-affichages, mutations de style, redémarrages
// d'animation, et variation de géométrie. Aucune hypothèse : on mesure.
'use strict';
const path = require('path');
const { chromium } = require('playwright');
const H = require(path.resolve('tools/bench_common.js'));

const ROOT = process.env.BENCH_ROOT || 'C:\\tmp\\theo_repo';
const HTML = path.join(ROOT, 'THEOLOGICUS.html');

const SEMER = (args) => {
  const wrap = document.getElementById('chat-container');
  const d = document.createElement('div');
  d.className = 'message assistant'; d.id = 'flk-msg';
  d.dataset.msgId = String(Date.now());
  const lab = document.createElement('div'); lab.className = 'msg-label'; lab.textContent = '▸ THEOLOGICUS';
  const c = document.createElement('div'); c.className = 'message-content'; c.id = 'mc-' + d.dataset.msgId;
  const p = document.createElement('p'); p.textContent = args.texte;
  c.appendChild(p); d.appendChild(lab); d.appendChild(c); wrap.appendChild(d);
  try { d.scrollIntoView({ block: 'center' }); } catch (e) {}
  const noeud = p.firstChild;
  const i = args.texte.indexOf(args.mot);
  const r = document.createRange(); r.setStart(noeud, i); r.setEnd(noeud, i + args.mot.length);
  const rb = r.getBoundingClientRect();
  return { x: rb.left + rb.width / 2, y: rb.top + rb.height / 2 };
};

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const erreurs = [];
  page.on('pageerror', e => erreurs.push(String(e.message)));
  await page.addInitScript(() => {
    try {
      localStorage.setItem('theologicus_wizard_skipped', '1');
      localStorage.setItem('theo_sync_on_v1', '0');
    } catch (e) {}
  });
  await page.goto(HTML, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await H.adminLogin(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);

  // Sélection réelle d'une expression, puis relevé de la bulle.
  const c = await page.evaluate(SEMER, { texte: 'La grâce sola gratia éclaire tout ce passage.', mot: 'sola gratia' });
  await page.mouse.move(c.x - 40, c.y);
  await page.mouse.down();
  await page.mouse.move(c.x + 40, c.y, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(900);

  // Instrumentation AVANT le survol.
  await page.evaluate(() => {
    const b = document.getElementById('atc-bubble');
    window.__flk = { show: 0, hide: 0, anim: 0, mutStyle: 0, mutChild: 0, positions: [] };
    const vraiShow = window.__atcBubble.show, vraiHide = window.__atcBubble.hide;
    window.__atcBubble.show = function () { window.__flk.show++; return vraiShow.apply(this, arguments); };
    window.__atcBubble.hide = function () { window.__flk.hide++; return vraiHide.apply(this, arguments); };
    if (b) {
      b.addEventListener('animationstart', () => { window.__flk.anim++; });
      new MutationObserver(ms => {
        ms.forEach(m => { if (m.type === 'attributes') window.__flk.mutStyle++; else window.__flk.mutChild++; });
      }).observe(b, { attributes: true, attributeFilter: ['style', 'class'], childList: true, subtree: true });
    }
  });

  const etat = await page.evaluate(() => {
    const b = document.getElementById('atc-bubble');
    if (!b) return { bulle: false };
    const r = b.getBoundingClientRect();
    return { bulle: true, display: getComputedStyle(b).display, w: Math.round(r.width), h: Math.round(r.height),
      x: Math.round(r.left), y: Math.round(r.top), z: getComputedStyle(b).zIndex,
      backdrop: getComputedStyle(b).backdropFilter || getComputedStyle(b).webkitBackdropFilter,
      anime: getComputedStyle(b).animationName };
  });
  console.log('BULLE OUVERTE :', JSON.stringify(etat));
  if (!etat.bulle) { console.log('ECHEC : la bulle ne s\'est pas ouverte — sonde invalide'); await browser.close(); process.exit(2); }

  // Coordonnées du bouton 🧠 (et du premier bouton d'action) DANS la bulle.
  const cibles = await page.evaluate(() => {
    const out = [];
    const noeuds = document.querySelectorAll('#atc-bubble .atc-act, #atc-bubble .atc-share, #atc-bubble .atc-main');
    noeuds.forEach((n, i) => { n.setAttribute('data-flk', String(i)); });
    window.__flkN = noeuds.length;
    noeuds.forEach((n, i) => {
      if (i > 2) return;
      const r = n.getBoundingClientRect();
      if (r.width < 4) return;
      out.push({ sel: String(i), nom: n.getAttribute('data-act') || n.className,
        x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2),
        w: Math.round(r.width), h: Math.round(r.height) });
    });
    return out;
  });
  console.log('CIBLES :', JSON.stringify(cibles));

  for (const t of cibles) {
    await page.evaluate(() => { window.__flk.show = 0; window.__flk.hide = 0; window.__flk.anim = 0;
      window.__flk.mutStyle = 0; window.__flk.mutChild = 0; });
    const avant = await page.evaluate((s) => {
      const n = document.querySelector('#atc-bubble [data-flk="' + s + '"]');
      const b = document.getElementById('atc-bubble');
      const rn = n ? n.getBoundingClientRect() : null;
      const rb = b.getBoundingClientRect();
      return { btn: rn ? { w: Math.round(rn.width), h: Math.round(rn.height), l: Math.round(rn.left), t: Math.round(rn.top) } : null,
        bulle: { w: Math.round(rb.width), h: Math.round(rb.height), l: Math.round(rb.left), t: Math.round(rb.top) },
        auPoint: (() => { const e = document.elementFromPoint(rn ? rn.left + rn.width / 2 : 0, rn ? rn.top + rn.height / 2 : 0);
          return e ? (e.className || e.tagName) : null; })() };
    }, t.sel);

    // survol : on entre, on bouge un peu DANS le bouton (comme une main qui vise)
    await page.mouse.move(t.x - 30, t.y - 30, { steps: 5 });
    await page.waitForTimeout(120);
    await page.mouse.move(t.x, t.y, { steps: 8 });
    await page.waitForTimeout(260);
    await page.mouse.move(t.x + 1, t.y + 1, { steps: 3 });
    await page.waitForTimeout(260);

    const apres = await page.evaluate((s) => {
      const n = document.querySelector('#atc-bubble [data-flk="' + s + '"]');
      const b = document.getElementById('atc-bubble');
      const rn = n ? n.getBoundingClientRect() : null;
      const rb = b.getBoundingClientRect();
      return { flk: window.__flk,
        btn: rn ? { w: Math.round(rn.width), h: Math.round(rn.height), l: Math.round(rn.left), t: Math.round(rn.top) } : null,
        bulle: { w: Math.round(rb.width), h: Math.round(rb.height), l: Math.round(rb.left), t: Math.round(rb.top) },
        display: getComputedStyle(b).display,
        anime: getComputedStyle(b).animationName,
        auPoint: (() => { const e = document.elementFromPoint(rn ? rn.left + rn.width / 2 : 0, rn ? rn.top + rn.height / 2 : 0);
          return e ? (e.className || e.tagName) : null; })() };
    }, t.sel);

    const geo = JSON.stringify(avant.btn) === JSON.stringify(apres.btn);
    const bulle = JSON.stringify(avant.bulle) === JSON.stringify(apres.bulle);
    console.log('\n── survol #' + t.sel + ' [' + t.nom + ']');
    console.log('   avant :', JSON.stringify(avant.btn), '| bulle', JSON.stringify(avant.bulle), '| auPoint', avant.auPoint);
    console.log('   apres :', JSON.stringify(apres.btn), '| bulle', JSON.stringify(apres.bulle), '| auPoint', apres.auPoint);
    console.log('   show=' + apres.flk.show + ' hide=' + apres.flk.hide + ' anim=' + apres.flk.anim
      + ' mutStyle=' + apres.flk.mutStyle + ' mutChild=' + apres.flk.mutChild
      + ' display=' + apres.display + ' animName=' + apres.anime);
    console.log('   GEOMETRIE BOUTON ' + (geo ? 'STABLE' : 'CHANGE') + ' · BULLE ' + (bulle ? 'STABLE' : 'CHANGE'));
  }

  console.log('\nERREURS JS :', erreurs.length ? erreurs.slice(0, 3).join(' | ') : 'aucune');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
