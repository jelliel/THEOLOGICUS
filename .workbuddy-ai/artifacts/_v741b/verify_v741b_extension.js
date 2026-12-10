/* v741 (extension) — cartes depuis les surlignages du CHAT + statistiques.
   Semer : un mark dans state.messages, deux cartes avec des dates de notation.
   Verifie : extraction d'une carte cm:, bouton Statistiques, totaux et
   7 barres journalieres. Controle negatif : build v741 avant extension.
   BENCH_HTML=<chemin> node verify_v741b_extension.js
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
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const erreurs = [];
  page.on('pageerror', e => erreurs.push(String(e.message)));
  await page.addInitScript(() => {
    try {
      localStorage.setItem('theologicus_wizard_skipped', '1');
      localStorage.setItem('theo_sync_on_v1', '0');
      const now = Date.now();
      localStorage.setItem('theo_srs_v1', JSON.stringify([
        { id: 'a', src: 'mark', ref: 'Bible · Jn 3:5', recto: 'Q1', verso: 'R1', ef: 2.5, iv: 1, rep: 1,
          due: now + 86400000, last: now - 86400000 },
        { id: 'b', src: 'note', ref: 'Coran · 2:255', recto: 'Q2', verso: 'R2', ef: 2.2, iv: 1, rep: 0,
          due: now + 86400000, last: now - 2 * 86400000 }
      ]));
    } catch (e) {}
  });
  await page.goto(HTML, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await H.adminLogin(page);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForTimeout(700);

  const dispo = await page.evaluate(() => !!window.__v741Srs && !!document.getElementById('open-srs-modal'));
  ok('module v741 present', dispo);
  if (!dispo) { await browser.close(); fin(); return; }
  await page.evaluate(() => document.getElementById('open-srs-modal').click());
  const bouton = await page.evaluate(() => !!document.getElementById('v741-stats-btn'));
  ok('bouton Statistiques present', bouton);
  if (!bouton) { await browser.close(); fin(); return; } /* controle negatif */

  /* Surlignage du chat : state.messages est la source canonique en memoire. */
  const extrait = await page.evaluate(() => {
    const st = window.state || (typeof state !== 'undefined' ? state : null);
    st.messages = [{ ts: 1700000000123, role: 'assistant', content: 'x',
      marks: [{ id: 'mk-chat', text: 'Verite eternelle du chat', color: 'yellow', start: 0, end: 5 }] }];
    return window.__v741Srs.extraire();
  });
  const cm = extrait.filter(x => /^cm:/.test(x.id));
  ok('carte extraite depuis un surlignage du chat', cm.length === 1, JSON.stringify(cm));
  ok('carte du chat correctement identifiable', cm.length === 1 && cm[0].src === 'chat' && /Verite eternelle/.test(cm[0].verso),
    JSON.stringify(cm));

  /* Statistiques. */
  await page.evaluate(() => document.getElementById('v741-stats-btn').click());
  await page.waitForFunction(() => /STATISTIQUES DE REVISION/.test(document.getElementById('v741-card').textContent),
    null, { timeout: 15000 }).catch(() => {});
  const stats = await page.evaluate(() => ({
    txt: document.getElementById('v741-card').textContent,
    barres: document.querySelectorAll('#v741-card span[title*="revision"]').length,
    retour: !!document.getElementById('v741-stats-back')
  }));
  ok('titre Statistiques affiche', /STATISTIQUES DE REVISION/.test(stats.txt), stats.txt.slice(0, 90));
  ok('totaux calcules depuis les cartes', /Cartes : 2/.test(stats.txt) && /Notations enregistrees : 2/.test(stats.txt),
    stats.txt.slice(0, 180));
  ok('repetitions cumulees', /Repetitions cumulees : 1/.test(stats.txt));
  ok('facilite moyenne exacte', /Facilite moyenne : 2\.35/.test(stats.txt), stats.txt.slice(0, 220));
  ok('7 barres journalieres', stats.barres === 7, 'barres=' + stats.barres);
  ok('bouton retour present', stats.retour);

  await page.evaluate(() => document.getElementById('v741-stats-back').click());
  const retour = await page.evaluate(() => ({
    cartes: !/STATISTIQUES DE REVISION/.test(document.getElementById('v741-card').textContent),
    statsText: document.getElementById('v741-stats').textContent
  }));
  ok('retour aux cartes', retour.cartes, retour.statsText);
  ok('aucune erreur JavaScript', erreurs.length === 0, JSON.stringify(erreurs.slice(0, 3)));

  await browser.close();
  fin();
})().catch(e => { console.error(e); process.exit(1); });
