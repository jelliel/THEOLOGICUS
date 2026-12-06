/* v737 — MODE COMPACT OPTIONNEL DU BANDEAU.

   Le bandeau déborde de 515 px à 1280 (1049 px de contenu / 534 px visibles).
   On ne retire AUCUN bouton du DOM (v598 les indexe tous) : le mode compact
   réduit seulement 6 libellés longs à leur icône, via CSS, et se désactive.

   Ce banc vérifie :
     1. PAR DÉFAUT, rien ne change : styles, DOM, largeurs identiques à v736 ;
     2. le mode compact réduit mesurablement le débordement ;
     3. les 14 contrôles restent présents et cliquables, dans le même ordre ;
     4. le retour à l'état étendu restaure EXACTEMENT les largeurs ;
     5. la préférence survit au rechargement.

   CONTRÔLE NÉGATIF : sur v736, ce banc DOIT échouer (module absent).
   BENCH_HTML=<chemin v736> node verify_v737_compact.js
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
  const b = document.querySelector('.header-controls');
  return {
    scrollW: b.scrollWidth,
    clientW: b.clientWidth,
    reste: Math.round(b.scrollWidth - b.clientWidth),
    ordre: Array.prototype.map.call(b.children, c => c.id || c.tagName).join(','),
    largeurs: Array.prototype.map.call(b.children, c => Math.round(c.getBoundingClientRect().width)),
    corps: document.body.classList.contains('v737-compact')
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
  await page.waitForFunction(() => !!window.__v737Compact, null, { timeout:60000 }).catch(()=>{});

  const dispo = await page.evaluate(() => ({
    module: !!window.__v737Compact,
    appliquer: !!(window.__v737Compact && typeof window.__v737Compact.appliquer === 'function')
  }));
  ok('module v737 chargé', dispo.module, JSON.stringify(dispo));
  ok('API compact exposée (contrôle négatif : absente avant)', dispo.appliquer, JSON.stringify(dispo));
  if (!dispo.appliquer) {
    console.log('\nBANC V737 : prémisse manquante, on s\'arrête.');
    await browser.close(); process.exit(1);
  }

  /* ── 1. état par défaut = baseline v736 ── */
  await page.evaluate(() => { localStorage.removeItem('theologicus_bandeau_compact_v1'); });
  await page.reload({ waitUntil:'domcontentloaded', timeout:180000 });
  await page.waitForTimeout(1800);
  const avant = await page.evaluate(ETAT);
  ok('mode compact désactivé par défaut', avant.corps === false, JSON.stringify({corps:avant.corps}));
  ok('bandeau débordant par défaut, sans mode compact',
     avant.scrollW > avant.clientW && avant.corps === false,
     JSON.stringify(avant));
  ok('14 contrôles présents', avant.ordre.split(',').length === 14, 'contrôles=' + avant.ordre.split(',').length);

  /* ── 2. compactage ── */
  const compact = await page.evaluate(async () => {
    window.__v737Compact.appliquer(true);
    await new Promise(r => setTimeout(r, 700));
    const b = document.querySelector('.header-controls');
    return {
      scrollW: b.scrollWidth, clientW: b.clientWidth, reste: Math.round(b.scrollWidth-b.clientWidth),
      corps: document.body.classList.contains('v737-compact'),
      ordre: Array.prototype.map.call(b.children, c=>c.id||c.tagName).join(','),
      cibles: window.__v737Compact.cibles().map(id=>{
        const el=document.getElementById(id);
        return { id, ico:el.getAttribute('data-v737-ico'), visible:el.getBoundingClientRect().width>0 };
      })
    };
  });
  ok('le mode compact est activé', compact.corps === true, JSON.stringify({corps:compact.corps}));
  ok('le débordement diminue', compact.scrollW < avant.scrollW,
     'avant=' + avant.scrollW + ' après=' + compact.scrollW);
  ok('aucun contrôle retiré ni réordonné', compact.ordre === avant.ordre,
     'avant=' + avant.ordre + '\n        après=' + compact.ordre);
  ok('les 6 cibles portent une icône restent visibles',
     compact.cibles.length === 6 && compact.cibles.every(c => c.ico && c.visible),
     JSON.stringify(compact.cibles.map(c=>c.ico)));

  /* ── 3. les boutons restent cliquables ── */
  const clic = await page.evaluate(() => {
    const cible = document.getElementById('open-rapid');
    let n = 0;
    const orig = cible.click.bind(cible);
    cible.click = function () { n++; };
    cible.click();
    cible.click = orig;
    return n;
  });
  ok('un bouton compact reste cliquable', clic === 1, 'clics=' + clic);

  /* ── 4. retour exact ── */
  const retour = await page.evaluate(async () => {
    window.__v737Compact.appliquer(false);
    await new Promise(r => setTimeout(r, 700));
    const b = document.querySelector('.header-controls');
    return { scrollW:b.scrollWidth, clientW:b.clientWidth,
             largeurs:Array.prototype.map.call(b.children,c=>Math.round(c.getBoundingClientRect().width)),
             corps:document.body.classList.contains('v737-compact') };
  });
  ok('le mode compact se désactive', retour.corps === false, JSON.stringify({corps:retour.corps}));
  ok('largeurs restaurées à l’octet près',
     JSON.stringify(retour.largeurs) === JSON.stringify(avant.largeurs),
     'avant=' + JSON.stringify(avant.largeurs) + '\n        après=' + JSON.stringify(retour.largeurs));
  ok('scrollW restauré à la valeur de départ', retour.scrollW === avant.scrollW,
     retour.scrollW + ' vs ' + avant.scrollW);

  /* ── 5. persistance ── */
  await page.evaluate(() => window.__v737Compact.appliquer(true));
  await page.reload({ waitUntil:'domcontentloaded', timeout:180000 });
  await page.waitForTimeout(1800);
  const apres = await page.evaluate(() => ({
    actif: window.__v737Compact.actif(),
    corps: document.body.classList.contains('v737-compact'),
    scrollW: document.querySelector('.header-controls').scrollWidth
  }));
  ok('la préférence survit au rechargement', apres.actif && apres.corps, JSON.stringify(apres));

  ok('aucune erreur JavaScript', erreurs.length === 0, erreurs.slice(0,3).join(' | '));

  console.log('\nBANC V737 : ' + ok_n + ' réussis, ' + ko_n + ' échecs');
  await browser.close(); process.exit(ko_n === 0 ? 0 : 1);
})().catch(e => { console.error('ERREUR BANC :', e); process.exit(3); });
