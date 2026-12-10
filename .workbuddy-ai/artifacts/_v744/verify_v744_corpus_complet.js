/* v744 — CORPUS SOPHIA COMPLET : banc SANS reseau, __SOPHIA.call est stubbe.
   Verifie : 12 passages charges (pas 3), texte integral non tronque,
   pagination 8+4, avertissement deutero, absence explicite, et aucun
   bouton hud-btn ajoute (palette v735 intacte).
   Controle negatif : build v743, API absente.
   BENCH_HTML=<chemin> node verify_v744_corpus_complet.js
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
    api: !!window.__v744Corpus && typeof window.__v744Corpus.charger === 'function',
    hud: document.querySelectorAll('button.hud-btn[data-v744-full]').length
  }));
  ok('module v744 charge', dispo.api, JSON.stringify(dispo));
  if (!dispo.api) { await browser.close(); fin(); return; } /* controle negatif */
  ok('aucun bouton hud-btn ajoute', dispo.hud === 0, 'hud=' + dispo.hud);

  /* Stub MCP : 12 passages, textes longs avec un marqueur de fin. */
  await page.evaluate(() => {
    window.__v744Appels = [];
    window.__SOPHIA.call = function (tool, args) {
      window.__v744Appels.push({ tool: tool, args: args });
      if (tool === 'lookup_scripture') {
        const ps = [];
        for (let i = 1; i <= 12; i++) ps.push({ id: 'p' + i, reference: 'Jn 3:' + i,
          author: 'Pere ' + i, work: 'Traite ' + i, date: '~300',
          url: 'https://exemple.test/p' + i, english: 'extrait court ' + i });
        return Promise.resolve({ total: 12, passages: ps });
      }
      if (tool === 'get_passages') {
        const ps = (args.ids || []).map(function (id, i) {
          const n = Number(String(id).replace('p', ''));
          const long = ('TEXTE INTEGRAL ' + n + ' ').repeat(60) + 'MARQUEUR_FINAL_UNIQUE_' + n;
          return { id: id, reference: 'Jn 3:' + n, author: 'Pere ' + n, work: 'Traite ' + n,
            date: '~300', url: 'https://exemple.test/' + id, english: long };
        });
        return Promise.resolve({ passages: ps });
      }
      return Promise.resolve({ total: 0, passages: [] });
    };
    document.getElementById('open-catena-modal').click();
  });
  await page.waitForFunction(() => !!document.querySelector('[data-v744-full]'), null, { timeout: 15000 }).catch(() => {});
  const btn = await page.evaluate(() => !!document.querySelector('[data-v744-full]'));
  ok('bouton Corpus complet dans le panneau Catena', btn);
  if (!btn) { await browser.close(); fin(); return; }

  await page.evaluate(() => {
    document.getElementById('v743-ref').value = 'Jn 3:1-12';
    document.querySelector('[data-v744-full]').click();
  });
  await page.waitForFunction(() => document.querySelectorAll('.v744-p').length === 8, null, { timeout: 20000 }).catch(() => {});
  const p1 = await page.evaluate(() => ({
    n: document.querySelectorAll('.v744-p').length,
    txt: document.getElementById('v743-corps').textContent,
    nav: document.querySelectorAll('.v744-nav').length,
    appels: window.__v744Appels.map(x => x.tool),
    limite: window.__v744Appels[0] ? window.__v744Appels[0].args.limit : null,
    etat: window.__v744Corpus.etat()
  }));
  ok('tous les passages charges via get_passages', p1.etat.charge && p1.etat.total === 12, JSON.stringify(p1.etat));
  ok('limite haute demandee au serveur', p1.limite === 100, 'limite=' + p1.limite);
  ok('8 passages sur la premiere page', p1.n === 8, 'n=' + p1.n);
  ok('texte integral non tronque', /MARQUEUR_FINAL_UNIQUE_1/.test(p1.txt) && p1.txt.length > 2000,
    'longueur=' + p1.txt.length);
  ok('navigation presente', p1.nav === 3, 'nav=' + p1.nav);
  ok('outils MCP utilises', p1.appels.join(',') === 'lookup_scripture,get_passages', p1.appels.join(','));

  /* Page suivante : 4 passages restants. */
  await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('.v744-nav')).find(x => x.dataset.act === 'suiv');
    if (b) b.click();
  });
  const p2 = await page.evaluate(() => ({
    n: document.querySelectorAll('.v744-p').length,
    txt: document.getElementById('v743-corps').textContent,
    page: window.__v744Corpus.etat().page
  }));
  ok('pagination : 4 passages sur la page 2', p2.n === 4 && p2.page === 1, JSON.stringify({ n: p2.n, page: p2.page }));
  ok('dernier passage integral present', /MARQUEUR_FINAL_UNIQUE_12/.test(p2.txt));

  /* Livre sans index verset par verset. */
  await page.evaluate(() => {
    window.__SOPHIA.call = function (tool, args) {
      window.__v744Appels.push({ tool: tool, args: args });
      if (tool === 'lookup_scripture') return Promise.resolve({ total: 0, passages: [] });
      if (tool === 'search_text') return Promise.resolve({ total: 1, passages: [
        { id: 'tb1', reference: 'Tb 4:10', author: 'Ambrose', work: 'De Tobia', english: 'mention du livre' }] });
      if (tool === 'get_passages') return Promise.resolve({ passages: [
        { id: 'tb1', reference: 'Tb 4:10', author: 'Ambrose', work: 'De Tobia', english: 'mention du livre' }] });
      return Promise.resolve({ total: 0, passages: [] });
    };
    Promise.resolve(window.__v744Corpus.charger('Tb 4:10'));
  });
  await page.waitForFunction(() => !!document.querySelector('.v744-avert'), null, { timeout: 15000 }).catch(() => {});
  const deut = await page.evaluate(() => ({
    avert: !!document.querySelector('.v744-avert'),
    txt: document.getElementById('v743-corps').textContent,
    etat: window.__v744Corpus.etat()
  }));
  ok('avertissement deutero en mode complet', deut.avert && deut.etat.modeTexte === true, JSON.stringify(deut.etat));
  ok('recherche plein texte declenchee', /PAS presentes/.test(deut.txt));

  /* Corpus vide : absence explicite. */
  await page.evaluate(() => {
    window.__SOPHIA.call = function () { return Promise.resolve({ total: 0, passages: [] }); };
    Promise.resolve(window.__v744Corpus.charger('Ap 22:21'));
  });
  await page.waitForFunction(() => /Absent du corpus/.test(document.getElementById('v743-corps').textContent),
    null, { timeout: 15000 }).catch(() => {});
  const vide = await page.evaluate(() => document.getElementById('v743-corps').textContent);
  ok('absence explicite en mode complet', /Absent du corpus publie/.test(vide), vide.slice(0, 140));
  ok('aucune erreur JavaScript', erreurs.length === 0, JSON.stringify(erreurs.slice(0, 3)));

  await browser.close();
  fin();
})().catch(e => { console.error(e); process.exit(1); });
