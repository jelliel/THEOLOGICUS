/* v739 — BANDEAU SUPERIEUR : essentielles en tete, sans deplacer ni supprimer.
   Verifie :
     1. les 4 essentielles (PALETTE, BIBLIOTHEQUES, RAPIDE, AGENTS) sont les
        premieres VISUELLEMENT, dans l'ordre, et non rognees ni recouvertes
        par le bouton #v598-plus (sticky) ;
     2. l'ordre DOM et la liste des controles sont identiques a l'etat sans
        la feuille v739 (controle negatif A/B : on retire #v739-css) ;
     3. le menu ≫ liste toujours TOUS les controles (banc v598) ;
     4. la bande deborde encore a 1280 px et ne deborde pas a 1920 px
        (invariants v598), sans perte de controle.
   SUR UN BUILD SANS v739 : API absente -> arret (controle negatif).
   BENCH_HTML=<chemin> node verify_v739_topbar.js
*/
const path = require('path');
const { chromium } = require('playwright');
const RACINE = path.resolve(process.env.BENCH_ROOT || path.resolve(__dirname, '../../..'));
const H = require(path.join(RACINE, 'tools', 'bench_common.js'));
const HTML = 'file:///' + (process.env.BENCH_HTML || path.join(RACINE, 'THEOLOGICUS.html')).replace(/\\/g, '/');

let ok_n = 0, ko_n = 0;
function ok(nom, cond, detail) {
  if (cond) { ok_n++; console.log('[OK]    ' + nom + (detail ? '  -- ' + detail : '')); }
  else { ko_n++; console.log('[ECHEC] ' + nom + (detail ? '  -- ' + detail : '')); }
}

const ETAT = () => {
  const b = document.querySelector('#v6-topbar .header-controls');
  if (!b) return { absent: true };
  const rc = b.getBoundingClientRect();
  const plus = b.querySelector('#v598-plus');
  const pr = plus ? plus.getBoundingClientRect() : null;
  const kids = Array.from(b.children);
  const vis = kids.map((e, i) => {
    const r = e.getBoundingClientRect();
    return { id: e.id || e.tagName + ':' + i, tag: e.tagName, i,
      x: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width),
      dedans: r.left >= rc.left - 1 && r.right <= rc.right + 1,
      sousPlus: !!pr && r.right > pr.left + 1 && r.left < pr.right - 1 };
  });
  return {
    stripLeft: Math.round(rc.left), stripRight: Math.round(rc.right),
    plusLeft: pr ? Math.round(pr.left) : null,
    plusOrder: plus ? getComputedStyle(plus).order : null,
    client: b.clientWidth, scroll: b.scrollWidth,
    ordreDom: kids.map(e => e.id || e.tagName).join(','),
    vis: vis,
    css: !!document.getElementById('v739-css'),
    ids: kids.map(e => e.id || e.tagName).sort().join(',')
  };
};

(async () => {
  const browser = await H.launchBrowser();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const erreurs = [];
  page.on('pageerror', e => erreurs.push(String(e.message)));
  await page.addInitScript(() => {
    try { localStorage.setItem('theologicus_wizard_skipped','1'); localStorage.setItem('theo_sync_on_v1','0'); } catch(e){}
  });
  await page.goto(HTML, { waitUntil:'domcontentloaded', timeout:180000 });
  await H.adminLogin(page);
  await page.reload({ waitUntil:'domcontentloaded', timeout:180000 });
  await page.waitForFunction(() => !!document.querySelector('#v6-topbar .header-controls'),
    null, { timeout:60000 }).catch(()=>{});

  const dispo = await page.evaluate(() => ({ api: !!window.__v739Topbar,
    ess: window.__v739Topbar ? window.__v739Topbar.ESS.slice() : [],
    css: !!document.getElementById('v739-css') }));
  ok('module v739 chargé', dispo.api, JSON.stringify(dispo));
  if (!dispo.api) { console.log('\nBANC V739 : API absente, contrôle négatif atteint, on s\'arrête.');
    await browser.close(); process.exit(1); }

  const ESS = ['open-palette','open-gsearch','open-rapid','open-presets'];
  ok('les 4 essentielles déclarées', JSON.stringify(dispo.ess) === JSON.stringify(ESS), JSON.stringify(dispo.ess));
  ok('feuille v739 présente', dispo.css === true);

  /* ── 1280 : toile de fond (invariant v598 : débordement réel) ── */
  let a = await page.evaluate(ETAT);
  ok('aucun contrôle perdu', a.ids.split(',').length === 14, 'nb=' + a.ids.split(',').length);
  ok('bande déborde encore à 1280 (banc v598)', a.scroll - a.client > 100,
     'reste=' + (a.scroll - a.client) + ' px');

  /* context-meter a une largeur 0 : il ne peut pas etre « visiblement en tete ». */
  const visTrie = a.vis.filter(v => v.w > 0).sort((x,y) => x.x - y.x);
  const tete = visTrie.slice(0,4).map(v => v.id).join(',');
  ok('4 essentielles en tête VISUELLEMENT à 1280', tete === ESS.join(','), tete);
  const essVis = a.vis.filter(v => ESS.indexOf(v.id) >= 0);
  ok('essentielles non rognées', essVis.every(v => v.dedans),
     essVis.map(v => v.id + ':' + v.x + '..' + v.right).join(' '));
  ok('essentielles non recouvertes par ≫', essVis.every(v => !v.sousPlus),
     'plusLeft=' + a.plusLeft + ' ' + essVis.map(v => v.id + ':' + v.right).join(' '));
  ok('≫ reste sans ordre flex (garde-fou reflow v649)', a.plusOrder === '0',
     'order=' + a.plusOrder);

  /* ── menu ≫ : tous les contrôles restent accessibles ── */
  const menu = await page.evaluate(() => {
    const plus = document.getElementById('v598-plus');
    plus.click();
    const m = document.getElementById('v598-menu');
    const n = m ? m.querySelectorAll('[role="menuitem"]').length : 0;
    const b = document.querySelector('#v6-topbar .header-controls');
    const attendu = Array.from(b.children).filter(e => e.id !== 'v598-plus' &&
      (e.tagName === 'BUTTON' || e.tagName === 'SELECT')).length;
    if (m) m.remove();
    return { n, attendu };
  });
  ok('menu ≫ liste tous les contrôles', menu.n === menu.attendu && menu.n >= 9,
     JSON.stringify(menu));

  /* ── A/B : sans la feuille v739, l'ordre VISUEL revient à l'ordre DOM ── */
  const avant = a.ordreDom;
  await page.evaluate(() => { const s = document.getElementById('v739-css'); if (s) s.remove(); });
  await page.waitForTimeout(400);
  const sans = await page.evaluate(ETAT);
  ok('contrôle A/B : feuille v739 bien retirée', sans.css === false, JSON.stringify({css:sans.css}));
  ok('ordre DOM inchangé par la feuille', sans.ordreDom === avant);
  ok('contrôle négatif A/B : ordre visuel rétabli sans la feuille',
     sans.vis.filter(v=>v.w>0).sort((x,y)=>x.x-y.x).slice(0,4).map(v=>v.id).join(',') !== ESS.join(','),
     sans.vis.filter(v=>v.w>0).sort((x,y)=>x.x-y.x).slice(0,4).map(v=>v.id).join(','));
  ok('aucun contrôle apparu/disparu A/B', sans.ids === a.ids);

  /* ── 1440 et 1920 : non-régression ── */
  await page.reload({ waitUntil:'domcontentloaded', timeout:180000 });
  await page.waitForTimeout(900);
  await page.setViewportSize({ width:1440, height:900 });
  await page.waitForTimeout(400);
  a = await page.evaluate(ETAT);
  let tri = a.vis.filter(v=>v.w>0).sort((x,y)=>x.x-y.x).slice(0,4).map(v=>v.id).join(',');
  ok('4 essentielles en tête à 1440', tri === ESS.join(','), tri);
  ok('essentielles visibles à 1440', a.vis.filter(v=>ESS.indexOf(v.id)>=0).every(v=>v.dedans && !v.sousPlus));

  await page.setViewportSize({ width:1920, height:900 });
  await page.waitForTimeout(400);
  a = await page.evaluate(ETAT);
  ok('aucun débordement à 1920 (banc v598)', a.scroll - a.client <= 1,
     'reste=' + (a.scroll - a.client) + ' px');

  ok('aucune erreur JavaScript', erreurs.length === 0, erreurs.slice(0,3).join(' | '));

  console.log('\nBANC V739 : ' + ok_n + '/' + (ok_n + ko_n) + (ko_n ? ' — ECHEC' : ' — OK'));
  await browser.close();
  process.exit(ko_n ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
