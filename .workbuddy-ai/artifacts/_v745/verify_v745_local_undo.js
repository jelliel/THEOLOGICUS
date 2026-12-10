/* v745 — JOURS LOCAUX + ANNULATION d'une notation. Sans reseau.
   Timezone du navigateur : Asia/Dubai (GMT+4). Une revision a 01:00 heure
   locale tombe la veille en UTC : le banc exige qu'elle compte dans
   le JOUR LOCAL. Puis il verifie qu'une notation peut etre annulee.
   Controle negatif : build v744, API annuler absente.
   BENCH_HTML=<chemin> node verify_v745_local_undo.js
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
function fin() { console.log('RESULTAT : ' + ok_n + '/' + (ok_n + ko_n)); process.exit(ko_n ? 1 : 0); }

(async () => {
  const browser = await H.launchBrowser();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'Asia/Dubai' });
  const page = await ctx.newPage();
  const erreurs = [];
  page.on('pageerror', e => erreurs.push(String(e.message)));
  await page.addInitScript(() => {
    try {
      localStorage.setItem('theologicus_wizard_skipped', '1');
      localStorage.setItem('theo_sync_on_v1', '0');
      localStorage.removeItem('theo_srs_v1');
    } catch (e) {}
  });
  await page.goto(HTML, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await H.adminLogin(page);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForTimeout(700);

  const dispo = await page.evaluate(() => ({
    api: !!(window.__v741Srs && typeof window.__v741Srs.annuler === 'function'),
    bouton: (() => { const b = document.getElementById('open-srs-modal'); return !!b; })()
  }));
  ok('API annuler disponible', dispo.api, JSON.stringify(dispo));
  if (!dispo.api) { await browser.close(); fin(); return; } /* controle negatif */

  /* Semer une carte DUE, avec une notation a 01:00 heure locale. */
  const seed = await page.evaluate(() => {
    const d = new Date(); d.setHours(1, 0, 0, 0);
    const hier = new Date(); hier.setHours(1, 0, 0, 0); hier.setDate(hier.getDate() - 1);
    const local = x => x.getFullYear() + '-' + ('0' + (x.getMonth() + 1)).slice(-2) + '-' + ('0' + x.getDate()).slice(-2);
    const carte = { id: 'a', src: 'mark', ref: 'Bible · Jn 3:16', recto: 'Q', verso: 'R',
      ef: 2.5, iv: 1, rep: 0, due: Date.now() - 1000, last: d.getTime() };
    localStorage.setItem('theo_srs_v1', JSON.stringify([carte]));
    return { jourLocal: local(d), utc: d.toISOString().slice(0, 10), hierLocal: local(hier) };
  });
  ok('le cas teste depasse bien minuit UTC', seed.jourLocal !== seed.utc, JSON.stringify(seed));

  await page.evaluate(() => document.getElementById('open-srs-modal').click());
  const avant = await page.evaluate(() => ({
    dues: window.__v741Srs.dues().length,
    undoDesactive: document.getElementById('v741-undo').disabled
  }));
  ok('carte due presentee', avant.dues === 1, JSON.stringify(avant));
  ok('annuler desactive avant toute notation', avant.undoDesactive === true);

  /* Jour local dans les stats. */
  await page.evaluate(() => document.getElementById('v741-stats-btn').click());
  await page.waitForFunction(() => !!document.getElementById('v741-stats-back'), null, { timeout: 15000 }).catch(() => {});
  const stats = await page.evaluate((jour) => {
    const bars = Array.from(document.querySelectorAll('#v741-card span[title]'));
    return { titres: bars.map(b => b.getAttribute('title')), n: bars.length };
  }, seed.jourLocal);
  ok('7 barres conservees', stats.n === 7, 'n=' + stats.n);
  ok('revision du matin compte dans le jour LOCAL',
    stats.titres.some(t => t.indexOf(seed.jourLocal) === 0 && /1 revision/.test(t)),
    JSON.stringify(stats.titres));
  await page.evaluate(() => document.getElementById('v741-stats-back').click());

  /* Notation puis annulation. */
  await page.evaluate(() => document.getElementById('v741-reveal').click());
  await page.evaluate(() => document.querySelector('.v741-notes button[data-q="4"]').click());
  const note = await page.evaluate(() => {
    const c = window.__v741Srs.lire(window.__v741Srs.CLE)[0];
    return { rep: c.rep, due: c.due, now: Date.now(),
      undo: document.getElementById('v741-undo').disabled, dues: window.__v741Srs.dues().length };
  });
  ok('notation appliquee (rep=1)', note.rep === 1, JSON.stringify({ rep: note.rep, due: note.due }));
  ok('carte retiree de la file apres notation', note.dues === 0);
  ok('bouton annuler active', note.undo === false);

  await page.evaluate(() => document.getElementById('v741-undo').click());
  const apres = await page.evaluate(() => {
    const c = window.__v741Srs.lire(window.__v741Srs.CLE)[0];
    return { rep: c.rep, ef: c.ef, last: c.last, due: c.due,
      undo: document.getElementById('v741-undo').disabled, dues: window.__v741Srs.dues().length };
  });
  ok('annulation restaure rep=0 et ef=2.5', apres.rep === 0 && apres.ef === 2.5, JSON.stringify(apres));
  ok('annulation rend la carte a la file', apres.dues === 1, 'dues=' + apres.dues);
  ok('annulation re-desactive le bouton', apres.undo === true);
  ok('aucune erreur JavaScript', erreurs.length === 0, JSON.stringify(erreurs.slice(0, 3)));

  await browser.close();
  fin();
})().catch(e => { console.error(e); process.exit(1); });
