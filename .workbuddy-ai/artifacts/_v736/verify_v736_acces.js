/* v736 — ACCÈS RAPIDE DANS LA BARRE LATÉRALE.

   Sur v735, la palette mémorisait 6 commandes récentes mais la sidebar
   n'en montrait aucune : il fallait ouvrir la palette pour les retrouver.

   Ce banc vérifie :
     1. la section ACCÈS RAPIDE est insérée dans la sidebar, juste après Chat ;
     2. elle montre 5 tuiles maximum, alimentées par les récents de la palette ;
     3. chaque tuile appelle le VRAI bouton existant (pas une doublure) ;
     4. un changement de récents rafraîchit la sidebar SANS rechargement ;
     5. aucun bouton n'est ajouté à .header-controls (garde v597/v598).

   CONTRÔLE NÉGATIF : sur v735, ce banc DOIT échouer (module absent).
   BENCH_HTML=<chemin v735> node verify_v736_acces.js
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
  await page.waitForFunction(() => !!document.getElementById('tpai-sidebar'), null, { timeout:60000 }).catch(()=>{});

  const dispo = await page.evaluate(() => ({
    module: !!window.__v736AccesRapide,
    section: !!document.getElementById('v736-rapide'),
    rendu: !!(window.__v736AccesRapide && typeof window.__v736AccesRapide.rendu === 'function')
  }));
  ok('module v736 chargé', dispo.module, JSON.stringify(dispo));
  ok('section ACCÈS RAPIDE présentée (contrôle négatif : absente avant)', dispo.section && dispo.rendu, JSON.stringify(dispo));
  if (!dispo.section || !dispo.rendu) {
    console.log('\nBANC V736 : prémisse manquante, on s\'arrête.');
    await browser.close(); process.exit(1);
  }

  /* ── 1. position dans la sidebar ── */
  const pos = await page.evaluate(() => {
    const side = document.getElementById('tpai-sidebar');
    const ids = Array.prototype.map.call(side.querySelectorAll(':scope > .tpai-accordion'), x => x.dataset.acc);
    return { ids, label: (document.querySelector('#v736-rapide-head .tpai-acc-label')||{}).textContent };
  });
  /* v738 - les grandes sections portent désormais data-acc (conversations,
     refs-cards, corpus) et peuvent précéder Chat dans le DOM. L'invariant
     utile reste : ACCÈS RAPIDE est immédiatement après Chat. */
  const iChat = pos.ids.indexOf('chat'), iRapide = pos.ids.indexOf('rapide');
  ok('section juste après Chat', iChat >= 0 && iRapide === iChat + 1, JSON.stringify(pos.ids));
  ok('libellé correct', /ACCÈS RAPIDE/.test(pos.label || ''), 'libellé=' + pos.label);

  /* ── 2. 5 tuiles max, depuis les récents ── */
  const semes = await page.evaluate(() => {
    localStorage.setItem('theologicus_palette_recents_v1', JSON.stringify([
      'open-corbeille','open-diag','open-stats-modal','open-rapid','open-conseil','open-palette'
    ]));
    window.__v736AccesRapide.rendu();
    const s = document.getElementById('v736-rapide-body');
    return {
      n: s.querySelectorAll('.v736-item').length,
      ids: window.__v736AccesRapide.ids(),
      libelles: Array.prototype.map.call(s.querySelectorAll('.v736-item'), b => b.textContent.trim())
    };
  });
  ok('exactement 5 tuiles affichées', semes.n === 5, 'tuiles=' + semes.n);
  ok('ordre = ordre des récents', JSON.stringify(semes.ids.slice(0,5)) === JSON.stringify(['open-corbeille','open-diag','open-stats-modal','open-rapid','open-conseil']),
     JSON.stringify(semes.ids));
  ok('libellés non vides', semes.libelles.every(x => x.length > 2), JSON.stringify(semes.libelles.slice(0,3)));

  /* ── 3. chaque tuile appelle le vrai bouton ── */
  const clic = await page.evaluate(() => {
    const cible = document.getElementById('open-diag');
    let clicks = 0;
    const orig = cible.click.bind(cible);
    cible.click = function () { clicks++; };
    const tuile = document.querySelector('.v736-item[data-v736="open-diag"]');
    if (tuile) tuile.click();
    cible.click = orig;
    return { clicks, existe: !!cible };
  });
  ok('la tuile appelle le bouton réel', clic.existe && clic.clicks === 1, JSON.stringify(clic));

  /* ── 4. rafraîchissement sans rechargement ── */
  const even = await page.evaluate(() => {
    const P = window.__v535Palette;
    P.recharge();
    const e = P.entrees().find(x => x.id === 'open-concordance');
    P.execute(e);
    return new Promise(r => setTimeout(() => r({
      recents: JSON.parse(localStorage.getItem('theologicus_palette_recents_v1') || '[]'),
      ids: window.__v736AccesRapide.ids()
    }), 180));
  });
  ok('exécuter une commande met la sidebar à jour', even.ids[0] === 'open-concordance',
     'premier=' + even.ids[0] + ' récents=' + JSON.stringify(even.recents.slice(0,3)));

  /* ── 5. repli sans casser ── */
  const repli = await page.evaluate(() => {
    const sec = document.getElementById('v736-rapide');
    const h = document.getElementById('v736-rapide-head');
    const avant = sec.classList.contains('is-open');
    h.click();
    const apres = sec.classList.contains('is-open');
    h.click();
    return { avant, apres, final: sec.classList.contains('is-open'), aria: h.getAttribute('aria-expanded') };
  });
  ok('l’en-tête replie et déplie la section', repli.avant === true && repli.apres === false && repli.final === true,
     JSON.stringify(repli));

  /* ── 6. le bandeau n'a pas bougé ── */
  const bandeau = await page.evaluate(() => {
    const b = document.querySelector('.header-controls');
    return { boutons: b.querySelectorAll('button').length, scrollW: b.scrollWidth, clientW: b.clientWidth };
  });
  ok('aucun bouton ajouté au bandeau', bandeau.boutons === 10, JSON.stringify(bandeau));
  ok('le bandeau déborde toujours (largeur dépend des polices du runner)',
     bandeau.scrollW > bandeau.clientW, JSON.stringify(bandeau));

  ok('aucune erreur JavaScript', erreurs.length === 0, erreurs.slice(0,3).join(' | '));

  console.log('\nBANC V736 : ' + ok_n + ' réussis, ' + ko_n + ' échecs');
  await browser.close(); process.exit(ko_n === 0 ? 0 : 1);
})().catch(e => { console.error('ERREUR BANC :', e); process.exit(3); });
