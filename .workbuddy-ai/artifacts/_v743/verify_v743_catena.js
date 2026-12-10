/* v743 — CATENA : banc SANS reseau, __SOPHIA.contexte est stubbe.
   Verifie : rendu des Peres (auteur/oeuvre/url), avertissement quand
   l'index verset par verset n'existe pas, et absence explicite au lieu
   d'une citation inventee. Controle negatif : build v741, API absente.
   BENCH_HTML=<chemin> node verify_v743_catena.js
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
    try { localStorage.setItem('theologicus_wizard_skipped', '1'); localStorage.setItem('theo_sync_on_v1', '0'); } catch (e) {}
  });
  await page.goto(HTML, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await H.adminLogin(page);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForTimeout(700);

  const dispo = await page.evaluate(() => ({
    api: !!window.__v743Catena && typeof window.__v743Catena.chercher === 'function',
    bouton: !!document.getElementById('open-catena-modal')
  }));
  ok('module v743 charge', dispo.api, JSON.stringify(dispo));
  if (!dispo.api) { await browser.close(); fin(); return; } /* controle negatif */
  ok('bouton catena cree', dispo.bouton);

  /* 1) Deux sources patristiques. */
  await page.evaluate(() => {
    window.__v743Arg = null;
    window.__SOPHIA.contexte = function (ref, agent) {
      window.__v743Arg = { ref: ref, agent: agent };
      return Promise.resolve({
        bloc: '── Jn 3:5 — 2 occurrence(s)', refs: [{ livre: 'Jean', reference: 'Jn 3:5' }],
        sources: [
          { id: 'p1', reference: 'Jn 3:5', auteur: 'Origen', date: '~248', oeuvre: 'Commentary on John', url: 'https://exemple.test/origene', note: 'Note SBL' },
          { id: 'p2', reference: 'Jn 3:5', auteur: 'Augustin', date: '~410', oeuvre: 'Tractates on John', url: 'https://exemple.test/augustin', note: '' }
        ]
      });
    };
    document.getElementById('open-catena-modal').click();
    document.getElementById('v743-ref').value = 'Jn 3:5';
    document.getElementById('v743-go').click();
  });
  await page.waitForFunction(() => document.querySelectorAll('.v743-src').length === 2,
    null, { timeout: 15000 }).catch(() => {});
  const bon = await page.evaluate(() => ({
    n: document.querySelectorAll('.v743-src').length,
    txt: document.getElementById('v743-corps').textContent,
    urls: document.querySelectorAll('.v743-url').length,
    arg: window.__v743Arg
  }));
  ok('2 citations des Peres rendues', bon.n === 2, 'n=' + bon.n);
  ok('auteur et oeuvre presentes', /Origen/.test(bon.txt) && /Commentary on John/.test(bon.txt), bon.txt.slice(0, 160));
  ok('URL des sources conservees', bon.urls === 2, 'urls=' + bon.urls);
  ok('reference transmise au corpus', bon.arg && bon.arg.ref === 'Jn 3:5' && bon.arg.agent.patristique === true,
    JSON.stringify(bon.arg));

  /* 2) Livre sans index verset par verset : avertissement explicite. */
  await page.evaluate(() => {
    window.__SOPHIA.contexte = function () {
      return Promise.resolve({ bloc: 'Tb 4:10 — INDEX VERSET PAR VERSET NON DISPONIBLE pour ce livre.',
        refs: [], sources: [{ id: 'p3', auteur: 'Ambrose', oeuvre: 'De Tobia', url: 'https://exemple.test/ambrose' }] });
    };
    document.getElementById('v743-ref').value = 'Tb 4:10';
    document.getElementById('v743-go').click();
  });
  await page.waitForFunction(() => !!document.querySelector('.v743-avert'), null, { timeout: 15000 }).catch(() => {});
  const avert = await page.evaluate(() => document.getElementById('v743-corps').textContent);
  ok('avertissement index absent', /indisponible/i.test(avert) && /ne sont PAS presentes/.test(avert), avert.slice(0, 200));

  /* 3) Corpus vide : on dit qu'il n'y a rien, on n'invente pas. */
  await page.evaluate(() => {
    window.__SOPHIA.contexte = function () { return Promise.resolve(null); };
    document.getElementById('v743-ref').value = 'Ap 22:21';
    document.getElementById('v743-go').click();
  });
  await page.waitForFunction(() => /Absent du corpus/.test(document.getElementById('v743-corps').textContent),
    null, { timeout: 15000 }).catch(() => {});
  const vide = await page.evaluate(() => document.getElementById('v743-corps').textContent);
  ok('absence du corpus explicite', /Absent du corpus publi/.test(vide), vide.slice(0, 140));
  ok('aucune erreur JavaScript', erreurs.length === 0, JSON.stringify(erreurs.slice(0, 3)));

  await browser.close();
  fin();
})().catch(e => { console.error(e); process.exit(1); });
