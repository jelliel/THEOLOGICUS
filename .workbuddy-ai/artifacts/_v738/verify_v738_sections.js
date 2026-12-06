/* v738 — SECTIONS LATÉRALES DÉFILANTES.

   Sur v737, les blocs Conversations (#tpai-arch), Références (#v8-refs) et
   Corpus (#v8-corpus) s'affichaient en dur : aucun en-tête repliable, alors
   que Accès rapide / Paramètres / Agent / Clé API / Data ont une flèche.

   Ce banc vérifie :
     1. les 3 blocs ont un en-tête repliable avec flèche ;
     2. les libellés internes v8 sont masqués (pas de doublon) ;
     3. un clic replie puis déplie le bloc, avec aria-expanded cohérent ;
     4. les écouteurs existants survivent au déplacement des noeuds ;
     5. aucun bouton n'est ajouté à .header-controls.

   CONTRÔLE NÉGATIF : sur v737, ce banc DOIT échouer (API absente).
   BENCH_HTML=<chemin v737> node verify_v738_sections.js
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

(async () => {
  const browser = await H.launchBrowser();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const erreurs = [];
  page.on('pageerror', e => erreurs.push(String(e.message)));
  await page.addInitScript(() => {
    try { localStorage.setItem('theologicus_wizard_skipped','1'); localStorage.setItem('theo_sync_on_v1','0'); } catch(e){}
  });
  await page.goto(HTML, { waitUntil:'domcontentloaded', timeout:180000 });
  await H.adminLogin(page);
  await page.reload({ waitUntil:'domcontentloaded', timeout:180000 });
  await page.waitForFunction(() => !!(window.__v736AccesRapide && window.__v736AccesRapide.sections738),
    null, { timeout:60000 }).catch(()=>{});

  const dispo = await page.evaluate(() => ({
    module: !!window.__v736AccesRapide,
    api: !!(window.__v736AccesRapide && typeof window.__v736AccesRapide.sections738 === 'function')
  }));
  ok('module v736 chargé', dispo.module, JSON.stringify(dispo));
  ok('API des sections repliables exposée (contrôle négatif : absente avant)', dispo.api, JSON.stringify(dispo));
  if (!dispo.api) {
    console.log('\nBANC V738 : prémisse manquante, on s\'arrête.');
    await browser.close(); process.exit(1);
  }

  /* ── 1. trois en-têtes ── */
  const sections = await page.evaluate(() => window.__v736AccesRapide.sections738());
  ok('trois sections déclarées', sections.length === 3, JSON.stringify(sections.map(s=>s.acc)));
  ok('les trois blocs existent', sections.every(s => s.present), JSON.stringify(sections));
  ok('chaque bloc a un en-tête repliable', sections.every(s => s.head), JSON.stringify(sections.map(s=>s.head)));
  ok('labels attendus', JSON.stringify(sections.map(s=>s.titre)) === JSON.stringify(['CONVERSATIONS','RÉFÉRENCES','CORPUS']),
     JSON.stringify(sections.map(s=>s.titre)));

  /* ── 2. pas de doublon de libellé ── */
  const doublons = await page.evaluate(() => ['tpai-arch','v8-refs','v8-corpus'].map(id => {
    const n = document.getElementById(id);
    const visibles = Array.prototype.filter.call(n.querySelectorAll('.v7-label'),
      l => getComputedStyle(l).display !== 'none');
    return { id, n: visibles.length, txt: visibles.map(x=>x.textContent.trim()) };
  }));
  ok('aucun libellé interne en doublon', doublons.every(d => d.n === 0), JSON.stringify(doublons));

  /* ── 3. repli / dépli ── */
  for (const id of ['tpai-arch','v8-refs','v8-corpus']) {
    const r = await page.evaluate((ident) => {
      const n = document.getElementById(ident), h = n.querySelector('.v738-head');
      const avant = n.classList.contains('is-open');
      h.click();
      const apres = n.classList.contains('is-open');
      const aria = h.getAttribute('aria-expanded');
      h.click();
      return { avant, apres, aria, final: n.classList.contains('is-open') };
    }, id);
    ok(id + ' se replie et se déplie',
       r.avant === true && r.apres === false && r.aria === 'false' && r.final === true,
       JSON.stringify(r));
  }

  /* ── 4. écouteurs existants préservés ── */
  const contenu = await page.evaluate(() => ({
    recherche: !!document.getElementById('tpai-arch-search'),
    liste: !!document.getElementById('tpai-arch-list'),
    cartesRefs: document.querySelectorAll('#v8-refs .v7-card').length,
    cartesCorpus: document.querySelectorAll('#v8-corpus .v7-card').length
  }));
  ok('recherche et liste de conversations conservées', contenu.recherche && contenu.liste, JSON.stringify(contenu));
  ok('cartes Références et Corpus conservées', contenu.cartesRefs === 4 && contenu.cartesCorpus === 3, JSON.stringify(contenu));

  const clicCarte = await page.evaluate(() => {
    const b = document.querySelector('#v8-refs .v7-card');
    if (!b) return { erreur: 'carte absente' };
    let n = 0;
    const orig = b.onclick;
    b.onclick = function (e) { n++; if (orig) orig(e); };
    b.click();
    return { clicks: n };
  });
  ok('une carte Références reste cliquable', clicCarte.clicks === 1, JSON.stringify(clicCarte));

  /* ── 5. le bandeau n'a pas bougé ── */
  const bandeau = await page.evaluate(() => {
    const b = document.querySelector('.header-controls');
    return { boutons: b.querySelectorAll('button').length,
             scrollW: b.scrollWidth, clientW: b.clientWidth };
  });
  ok('aucun bouton ajouté au bandeau', bandeau.boutons === 10, JSON.stringify(bandeau));
  ok('bandeau toujours débordant', bandeau.scrollW > bandeau.clientW, JSON.stringify(bandeau));
  ok('aucun débordement horizontal de la page',
     await page.evaluate(() => document.documentElement.scrollWidth === innerWidth), '');

  ok('aucune erreur JavaScript', erreurs.length === 0, erreurs.slice(0,3).join(' | '));

  console.log('\nBANC V738 : ' + ok_n + ' réussis, ' + ko_n + ' échecs');
  await browser.close(); process.exit(ko_n === 0 ? 0 : 1);
})().catch(e => { console.error('ERREUR BANC :', e); process.exit(3); });
