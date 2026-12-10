/* v741 — REPETITION ESPACEE : verification sans reseau.
   Semer : 1 surlignage de panneau + 1 note d'etude dans localStorage.
   Verifie : creation de cartes sans doublon, file de cartes dues,
   reveal, notation SM-2 (Bien / A revoir), persistance apres reload,
   et NON-modification des donneesSources.
   Controle negatif : sur le build v740, l'API n'existe pas -> echec final.
   BENCH_HTML=<chemin> node verify_v741_srs.js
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
function fin() {
  console.log('RESULTAT : ' + ok_n + '/' + (ok_n + ko_n));
  process.exit(ko_n ? 1 : 0);
}
const SEMER = () => {
  try {
    localStorage.setItem('theologicus_wizard_skipped', '1');
    localStorage.setItem('theo_sync_on_v1', '0');
    /* Nettoyage UNE SEULE fois : addInitScript rejoue a chaque reload. */
    if (!localStorage.getItem('theo_srs_bench_init')) {
      localStorage.removeItem('theo_srs_v1');
      localStorage.setItem('theo_srs_bench_init', '1');
    }
    localStorage.setItem('theo_panel_marks_v1', JSON.stringify([
      { id: 'mk-v741', key: 'v167#Jn 3:5', text: 'Dieu aime le monde', color: 'yellow' }
    ]));
    localStorage.setItem('theo_panel_notes_v1', JSON.stringify([
      { id: 'pn-v741', key: 'v183#2:255', anchor: 'Coran 2:255', note: 'Le trone de Dieu', ts: 1700000000000 }
    ]));
  } catch (e) {}
};

(async () => {
  const browser = await H.launchBrowser();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const erreurs = [];
  page.on('pageerror', e => erreurs.push(String(e.message)));
  await page.addInitScript(SEMER);
  await page.goto(HTML, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await H.adminLogin(page);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForTimeout(900);

  const dispo = await page.evaluate(() => ({
    api: !!(window.__v741Srs && window.__v741Srs.api),
    bouton: !!document.getElementById('open-srs-modal'),
    dansMenu: !!(document.getElementById('v6-more-menu') && document.getElementById('v6-more-menu').querySelector('#open-srs-modal')),
    dansHeader: !!document.querySelector('#v6-topbar .header-controls #open-srs-modal')
  }));
  ok('module v741 charge', dispo.api, JSON.stringify(dispo));
  if (!dispo.api) { await browser.close(); fin(); return; } /* controle negatif */
  ok('bouton cree', dispo.bouton);
  ok('bouton dans le menu Plus, pas dans la bande', dispo.dansMenu && !dispo.dansHeader, JSON.stringify(dispo));

  const extrait = await page.evaluate(() => window.__v741Srs.extraire());
  ok('2 cartes sources (surlignage + note)', extrait.length === 2, JSON.stringify(extrait.map(x => x.id)));
  ok('reference Bible lisible', extrait.some(x => x.ref === 'Bible · Jn 3:5'),
    JSON.stringify(extrait.map(x => x.ref)));
  ok('reference Coran lisible', extrait.some(x => x.ref === 'Coran · 2:255'),
    JSON.stringify(extrait.map(x => x.ref)));

  const avant = await page.evaluate(() => ({
    marks: localStorage.getItem('theo_panel_marks_v1'),
    notes: localStorage.getItem('theo_panel_notes_v1')
  }));

  /* Ouverture + creation via le vrai bouton du panneau. */
  await page.evaluate(() => document.getElementById('open-srs-modal').click());
  await page.evaluate(() => document.getElementById('v741-seed').click());
  let etat = await page.evaluate(() => ({
    ouvert: !!document.querySelector('#v741-pan.open'),
    cartes: window.__v741Srs.lire(window.__v741Srs.CLE).length,
    dues: window.__v741Srs.dues().length,
    stats: document.getElementById('v741-stats').textContent,
    recto: document.getElementById('v741-card').textContent.slice(0, 80)
  }));
  ok('panneau ouvert', etat.ouvert);
  ok('2 cartes creees', etat.cartes === 2, JSON.stringify(etat));
  ok('2 cartes dues des la creation', etat.dues === 2, etat.stats);
  ok('recto affiche', /Que (contient|disait)/.test(etat.recto), etat.recto);

  /* Rejouer la creation : aucun doublon. */
  await page.evaluate(() => document.getElementById('v741-seed').click());
  const apresSeed = await page.evaluate(() => window.__v741Srs.lire(window.__v741Srs.CLE).length);
  ok('creation idempotente (pas de doublon)', apresSeed === 2, 'cartes=' + apresSeed);

  /* Reveal via clavier, puis notation "Bien" (q=4). */
  await page.keyboard.press('Space');
  const revele = await page.evaluate(() => ({
    verso: !!document.querySelector('.v741-verso'),
    boutons: document.querySelectorAll('.v741-notes button').length
  }));
  ok('espace revele la reponse', revele.verso && revele.boutons === 4, JSON.stringify(revele));

  const idBien = await page.evaluate(() => window.__v741Srs.dues()[0].id);
  await page.evaluate(() => document.querySelector('.v741-notes button[data-q="4"]').click());
  const bien = await page.evaluate(id => {
    const c = window.__v741Srs.lire(window.__v741Srs.CLE).find(x => x.id === id);
    return { rep: c.rep, iv: c.iv, ef: c.ef, delta: c.due - Date.now(),
      restantes: window.__v741Srs.dues().length };
  }, idBien);
  ok('Bien : rep=1 et intervalle=1 jour', bien.rep === 1 && bien.iv === 1, JSON.stringify(bien));
  ok('Bien : echeance decalee d’environ 1 jour', bien.delta > 86000000 && bien.delta <= 86400000 + 1000,
    'delta=' + bien.delta);
  ok('Bien : carte retiree de la file', bien.restantes === 1, 'restantes=' + bien.restantes);

  /* Notation "A revoir" (q=2) sur la derniere carte. */
  await page.evaluate(() => { const b = document.getElementById('v741-reveal'); if (b) b.click(); });
  await page.evaluate(() => { const b = document.querySelector('.v741-notes button[data-q="2"]'); if (b) b.click(); });
  const revoir = await page.evaluate(() => {
    const cs = window.__v741Srs.lire(window.__v741Srs.CLE);
    return { rep: cs[1].rep, iv: cs[1].iv, ef: cs[1].ef, restantes: window.__v741Srs.dues().length };
  });
  ok('A revoir : rep remis a 0', revoir.rep === 0, JSON.stringify(revoir));
  ok('A revoir : facilite reduite', revoir.ef < 2.5, 'ef=' + revoir.ef);
  ok('file vide apres les 2 notations', revoir.restantes === 0, 'restantes=' + revoir.restantes);

  /* Persistance apres rechargement (les semences ne touchent pas theo_srs_v1). */
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForTimeout(700);
  const persiste = await page.evaluate(() => {
    const cs = window.__v741Srs ? window.__v741Srs.lire(window.__v741Srs.CLE) : [];
    return { n: cs.length, reps: cs.map(c => c.rep), efs: cs.map(c => c.ef),
      dues: window.__v741Srs ? window.__v741Srs.dues().length : -1 };
  });
  ok('cartes persiste apres reload', persiste.n === 2, JSON.stringify(persiste));
  ok('notations persiste apres reload', persiste.reps.join(',') === '1,0' && persiste.efs[1] < 2.5,
    JSON.stringify(persiste));

  const apres = await page.evaluate(() => ({
    marks: localStorage.getItem('theo_panel_marks_v1'),
    notes: localStorage.getItem('theo_panel_notes_v1')
  }));
  ok('surlignages sources intacts', apres.marks === avant.marks);
  ok('notes sources intactes', apres.notes === avant.notes);
  ok('aucune erreur JS', erreurs.length === 0, JSON.stringify(erreurs.slice(0, 3)));

  await browser.close();
  fin();
})().catch(e => { console.error(e); process.exit(1); });
