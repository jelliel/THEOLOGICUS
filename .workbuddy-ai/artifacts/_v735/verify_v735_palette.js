/* v735 — PALETTE 2.0 : GROUPES D'INTENTION + RÉCENTS.

   Sur v734, la palette indexait 64 commandes mais les affichait en une liste
   plate, sans groupement et sans mémoire de l'usage. Le bandeau, lui, déborde
   de 515 px à 1280 (1049 px de contenu pour 534 px visibles).

   Ce banc vérifie :
     1. les 4 groupes existent et COUVRENT toutes les entrées indexées ;
     2. la vue vide affiche les groupes dans l'ordre, sans doublon ni perte ;
     3. un clic mémorise un récent, qui survit au rechargement et remonte en
        tête de liste ;
     4. la recherche et le clavier gardent exactement le même contrat ;
     5. AUCUN bouton n'a été ajouté à .header-controls (garde v597/v598).

   CONTRÔLE NÉGATIF : sur v734, ce banc DOIT échouer (API absente).
   BENCH_HTML=<chemin v734> node verify_v735_palette.js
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
  await page.waitForFunction(() => !!window.__v535Palette, null, { timeout:60000 }).catch(()=>{});

  const dispo = await page.evaluate(() => {
    const P = window.__v535Palette;
    return { module: !!P, groupes: !!(P && typeof P.groupes === 'function'),
             recents: !!(P && typeof P.recents === 'function') };
  });
  ok('module palette chargé', dispo.module, JSON.stringify(dispo));
  ok('API des groupes exposée (contrôle négatif : absente avant)', dispo.groupes && dispo.recents, JSON.stringify(dispo));
  if (!dispo.groupes || !dispo.recents) {
    console.log('\nBANC V735 : prémisse manquante, on s\'arrête.');
    await browser.close(); process.exit(1);
  }

  /* ── 1. couverture des groupes ── */
  const couv = await page.evaluate(() => {
    const P = window.__v535Palette;
    P.recharge();
    const entrees = P.entrees().map(e => e.id);
    const groupes = P.groupes();
    const classés = [];
    groupes.forEach(g => classés.push(...g.ids));
    const doublons = classés.filter((id,i) => classés.indexOf(id) !== i);
    return { n: entrees.length, groupes: groupes.map(g=>g.nom),
             classes: classés.length, doublons,
             manquants: entrees.filter(id => classés.indexOf(id) < 0) };
  });
  ok('quatre intentions déclarées', couv.groupes.length === 4, JSON.stringify(couv.groupes));
  ok('toutes les entrées sont classées', couv.manquants.length === 0,
     'entrées=' + couv.n + ' manquantes=' + JSON.stringify(couv.manquants));
  ok('aucune entrée classée deux fois', couv.doublons.length === 0, JSON.stringify(couv.doublons));

  /* ── 2. rendu groupé, sans perte ni doublon ── */
  const rendu = await page.evaluate(() => {
    const P = window.__v535Palette;
    P.nettoieRecents();
    P.ouvrir();
    const list = document.getElementById('v535-l');
    const titres = Array.from(list.querySelectorAll('.grp')).map(x=>x.textContent.trim());
    const items = Array.from(list.querySelectorAll('.it')).map(x=>x.getAttribute('data-i'));
    return { titres, nbItems: items.length, resultats: P.resultats().length,
             uniques: new Set(items).size, page: !!document.getElementById('v535-panel').classList.contains('open') };
  });
  ok('la palette s’ouvre', rendu.page, '');
  ok('les quatre groupes sont rendus', rendu.titres.length === 4, JSON.stringify(rendu.titres));
  ok('aucune commande perdue dans le rendu', rendu.nbItems === rendu.resultats && rendu.uniques === rendu.nbItems,
     'items=' + rendu.nbItems + ' résultats=' + rendu.resultats + ' uniques=' + rendu.uniques);

  /* ── 3. recherche inchangée ── */
  const recherche = await page.evaluate(() => {
    const P = window.__v535Palette;
    const a = P.cherche('corbeille', 10).map(e=>e.id);
    const b = P.cherche('concordance', 10).map(e=>e.id);
    const c = P.cherche('restaurer une conversation', 10).map(e=>e.id);
    return { a, b, c };
  });
  ok('recherche simple : corbeille', recherche.a.includes('open-corbeille'), JSON.stringify(recherche.a));
  ok('recherche simple : concordance', recherche.b.includes('open-concordance'), JSON.stringify(recherche.b));
  ok('recherche par infobulle', recherche.c.includes('open-corbeille'), JSON.stringify(recherche.c));

  /* ── 4. clavier inchangé ── */
  const clavier = await page.evaluate(() => {
    const P = window.__v535Palette;
    P.ouvrir();
    P.lancer('');
    const avant = P.selection();
    P.bouge(1);
    const apres = P.selection();
    P.bouge(-1);
    return { avant, apres, retour: P.selection() };
  });
  ok('flèche bas déplace la sélection', clavier.avant === 0 && clavier.apres === 1, JSON.stringify(clavier));
  ok('flèche haut la ramène', clavier.retour === 0, JSON.stringify(clavier));

  /* ── 5. récents persistés ── */
  const recent = await page.evaluate(() => {
    const P = window.__v535Palette;
    P.nettoieRecents();
    const e = P.entrees().find(x => x.id === 'open-corbeille');
    P.execute(e);
    return JSON.parse(localStorage.getItem('theologicus_palette_recents_v1') || '[]');
  });
  ok('exécuter une commande écrit un récent', recent[0] === 'open-corbeille', JSON.stringify(recent));

  await page.reload({ waitUntil:'domcontentloaded', timeout:180000 });
  await page.waitForFunction(() => !!window.__v535Palette, null, { timeout:60000 }).catch(()=>{});
  const apres = await page.evaluate(() => {
    const P = window.__v535Palette;
    P.ouvrir();
    const list = document.getElementById('v535-l');
    const titres = Array.from(list.querySelectorAll('.grp')).map(x=>x.textContent.trim());
    const premier = list.querySelector('.it .lb');
    return { recents: P.recents(), titres, premier: premier ? premier.textContent : '' };
  });
  ok('le récent survit au rechargement', apres.recents[0] === 'open-corbeille', JSON.stringify(apres.recents));
  ok('la ligne Récents apparaît en tête', apres.titres[0] === 'Récents', JSON.stringify(apres.titres));
  ok('le récent est affiché en premier', /CORBEILLE/.test(apres.premier), 'premier=' + apres.premier);

  /* ── 6. le bandeau n'a pas bougé ── */
  const bandeau = await page.evaluate(() => {
    const b = document.querySelector('.header-controls');
    return {
      enfants: Array.from(b.children).map(c => c.id || c.tagName),
      boutons: b.querySelectorAll('button').length,
      scrollW: b.scrollWidth, clientW: b.clientWidth
    };
  });
  ok('aucun bouton ajouté au bandeau', bandeau.boutons === 10, 'boutons=' + bandeau.boutons + ' (mesure de référence : 10)');
  ok('le bandeau déborde toujours (largeur dépend des polices du runner)',
     bandeau.scrollW > bandeau.clientW,
     'scrollW=' + bandeau.scrollW + ' clientW=' + bandeau.clientW);

  ok('aucune erreur JavaScript', erreurs.length === 0, erreurs.slice(0,3).join(' | '));

  console.log('\nBANC V735 : ' + ok_n + ' réussis, ' + ko_n + ' échecs');
  await browser.close(); process.exit(ko_n === 0 ? 0 : 1);
})().catch(e => { console.error('ERREUR BANC :', e); process.exit(3); });
