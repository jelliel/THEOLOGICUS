/* v745 — SYNC SRS par carte. Sans reseau : fetch du store est stubbe.
   Prouve que :
     1. pour theo_srs_v1, une valeur distante plus recente FUSIONNE
        (union des ids, version la plus recente par id) ;
     2. les autres cles synchronisees gardent leur regle "derniere ecriture gagne" ;
     3. le resultat fusionne est renvoye au serveur (POST).
   Controle negatif : build v744, fusionSRS absent.
   BENCH_HTML=<chemin> node verify_v745_sync_merge.js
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
      const n = Date.now();
      localStorage.setItem('theologicus_wizard_skipped', '1');
      localStorage.setItem('theo_sync_on_v1', '1');
      localStorage.setItem('theo_sync_ts_v1', JSON.stringify({ 'theo_srs_v1': 1000, 'theo_basket_v1': 1000 }));
      /* local : carte 'a' ancienne + carte absente du distant */
      localStorage.setItem('theo_srs_v1', JSON.stringify([
        { id: 'a', rep: 1, ef: 2.5, due: n + 86400000, last: n - 5000, verso: 'local ancien' },
        { id: 'localOnly', rep: 2, ef: 2.3, due: n + 172800000, last: n - 1000, verso: 'local seul' }
      ]));
      localStorage.setItem('theo_basket_v1', JSON.stringify([{ id: 'local-panier', text: 'ancien' }]));
      /* distant : carte 'a' recente + carte absente du local + panier remplace */
      const distant = {
        rev: 7,
        keys: {
          'theo_srs_v1': { ts: n + 20000, v: JSON.stringify([
            { id: 'a', rep: 4, ef: 2.1, due: n + 86400000, last: n + 10000, verso: 'distant recent' },
            { id: 'remoteOnly', rep: 1, ef: 2.5, due: n + 259200000, last: n + 9000, verso: 'distant seul' }
          ]) },
          'theo_basket_v1': { ts: n + 20000, v: JSON.stringify([{ id: 'remote-panier', text: 'nouveau' }]) }
        }
      };
      window.__v745Posts = [];
      const orig = window.fetch.bind(window);
      window.fetch = function (url, opts) {
        const u = String(url || '');
        if (u.indexOf('/theologicus-store') >= 0) {
          if (opts && opts.method === 'POST') {
            window.__v745Posts.push(String((opts.body || '').toString()));
            return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) });
          }
          return Promise.resolve({ ok: true, json: () => Promise.resolve(distant) });
        }
        return orig.apply(window, arguments);
      };
    } catch (e) {}
  });
  await page.goto(HTML, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await H.adminLogin(page);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForTimeout(900);

  const dispo = await page.evaluate(() => !!window.__theoSync && typeof window.__theoSync.fusionSRS === 'function');
  ok('API fusionSRS disponible', dispo);
  if (!dispo) { await browser.close(); fin(); return; } /* controle negatif */

  /* 1) Test pur de la fusion. */
  const pur = await page.evaluate(() => {
    const f = window.__theoSync.fusionSRS;
    const local = JSON.stringify([
      { id: 'x', rep: 1, last: 100, verso: 'vieux' },
      { id: 'local', rep: 2, last: 150, verso: 'local' }
    ]);
    const remote = JSON.stringify([
      { id: 'x', rep: 3, last: 200, verso: 'neuf' },
      { id: 'remote', rep: 1, last: 180, verso: 'remote' }
    ]);
    const out = JSON.parse(f(local, remote));
    return { n: out.length, ids: out.map(c => c.id),
      x: out.find(c => c.id === 'x'), local: out.find(c => c.id === 'local') };
  });
  ok('fusion pure : union des 3 cartes', pur.n === 3 && pur.ids.indexOf('local') >= 0 && pur.ids.indexOf('remote') >= 0,
    JSON.stringify(pur.ids));
  ok('fusion pure : version recente retenue', pur.x.rep === 3 && pur.x.verso === 'neuf', JSON.stringify(pur.x));
  ok('fusion pure : carte locale conservee', pur.local && pur.local.verso === 'local');

  /* 2) Pull reel via fetch stubbe. */
  await page.evaluate(() => window.__theoSync.pull());
  await page.waitForFunction(() => {
    try { return JSON.parse(localStorage.getItem('theo_srs_v1') || '[]').some(c => c.id === 'localOnly'); }
    catch (e) { return false; }
  }, null, { timeout: 15000 }).catch(() => {});
  await page.waitForFunction(() => (window.__v745Posts || []).some(p => p.indexOf('localOnly') >= 0),
    null, { timeout: 10000 }).catch(() => {});
  const apres = await page.evaluate(() => ({
    srs: JSON.parse(localStorage.getItem('theo_srs_v1') || '[]'),
    panier: JSON.parse(localStorage.getItem('theo_basket_v1') || '[]'),
    posts: window.__v745Posts
  }));
  ok('pull : 3 cartes apres fusion', apres.srs.length === 3, JSON.stringify(apres.srs.map(c => c.id)));
  ok('pull : carte "a" mise a jour par le distant', (apres.srs.find(c => c.id === 'a') || {}).rep === 4);
  ok('pull : carte locale non ecrasee', apres.srs.some(c => c.id === 'localOnly'));
  ok('pull : carte distante ajoutee', apres.srs.some(c => c.id === 'remoteOnly'));
  ok('autre cle : dernier ecrivain gagne (inchange)', apres.panier.length === 1 && apres.panier[0].id === 'remote-panier',
    JSON.stringify(apres.panier));
  ok('fusion repoussee au serveur', apres.posts.some(p => p.indexOf('localOnly') >= 0),
    'posts=' + apres.posts.length + ' | ' + apres.posts.map(p => p.slice(0, 200)).join(' ;; '));
  ok('aucune erreur JavaScript', erreurs.length === 0, JSON.stringify(erreurs.slice(0, 3)));

  await browser.close();
  fin();
})().catch(e => { console.error(e); process.exit(1); });
