/* v745 — DEDUPLICATION des cartes de revision. Sans reseau.
   Semer le MEME long passage dans un surlignage de panneau, une note et
   un surlignage du chat : 3 sources, 1 seule carte attendue (la source
   panneau, prioritaire par ordre d'extraction).
   Controle negatif : build v744, aucune dedup -> 3 cartes.
   BENCH_HTML=<chemin> node verify_v745_dedup.js
*/
const path = require('path');
const { chromium } = require('playwright');
const RACINE = path.resolve(process.env.BENCH_ROOT || path.resolve(__dirname, '../../..'));
const H = require(path.join(RACINE, 'tools', 'bench_common.js'));
const HTML = 'file:///' + (process.env.BENCH_HTML || path.join(RACINE, 'THEOLOGICUS.html')).replace(/\\/g, '/');
const TEXTE = 'Dieu a tant aime le monde qu il a donne son Fils unique afin que quiconque croit en lui ne perisse point mais ait la vie eternelle.';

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
  await page.addInitScript((texte) => {
    try {
      localStorage.setItem('theologicus_wizard_skipped', '1');
      localStorage.setItem('theo_sync_on_v1', '0');
      localStorage.removeItem('theo_srs_v1');
      localStorage.setItem('theo_panel_marks_v1', JSON.stringify([
        { id: 'mk-dup', key: 'v167#Jn 3:16', text: texte, color: 'yellow' }]));
      localStorage.setItem('theo_panel_notes_v1', JSON.stringify([
        { id: 'pn-dup', key: 'v167#Jn 3:16', anchor: 'Jn 3:16', note: texte, ts: 1700000000000 }]));
    } catch (e) {}
  }, TEXTE);
  await page.goto(HTML, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await H.adminLogin(page);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForTimeout(700);

  const dispo = await page.evaluate(() => !!(window.__v741Srs && window.__v741Srs.cleDedup));
  ok('API de dedup disponible', dispo);
  if (!dispo) { await browser.close(); fin(); return; } /* controle negatif */

  const avant = await page.evaluate((texte) => {
    const st = window.state || (typeof state !== 'undefined' ? state : null);
    st.messages = [{ ts: 1700000000222, role: 'assistant', content: 'x',
      marks: [{ id: 'cm-dup', text: texte, color: 'yellow', start: 0, end: 10 }] }];
    return { sources: window.__v741Srs.extraire().length,
      ids: window.__v741Srs.extraire().map(x => x.id) };
  }, TEXTE);
  ok('3 sources distinctes avant creation', avant.sources === 3, JSON.stringify(avant.ids));

  const cree = await page.evaluate(() => {
    const r = window.__v741Srs.creer();
    const cs = window.__v741Srs.lire(window.__v741Srs.CLE);
    return { r: r, ids: cs.map(c => c.id), n: cs.length };
  });
  ok('une seule carte apres dedup', cree.n === 1, JSON.stringify(cree));
  ok('2 doublons detectes', cree.r.doublons === 2, JSON.stringify(cree.r));
  ok('la source panneau est prioritaire', cree.ids[0] === 'mk:mk-dup', cree.ids[0] || '(vide)');

  /* Un texteDifferent ne doit PAS etre fusionne. */
  const distinct = await page.evaluate(() => {
    const a = JSON.parse(localStorage.getItem('theo_panel_notes_v1') || '[]');
    a.push({ id: 'pn-autre', key: 'v167#Jn 3:17', anchor: 'Jn 3:17',
      note: 'Un tout autre enseignement sur la foi et la grace divine.', ts: Date.now() });
    localStorage.setItem('theo_panel_notes_v1', JSON.stringify(a));
    const r = window.__v741Srs.creer();
    return { total: r.total, doublons: r.doublons };
  });
  ok('textes differents conserves', distinct.total === 2 && distinct.doublons === 2, JSON.stringify(distinct));

  /* Idempotence. */
  const again = await page.evaluate(() => window.__v741Srs.creer());
  ok('creation toujours idempotente', again.total === 2 && again.cree === 0, JSON.stringify(again));

  /* Texture courte : la reference départage (pas de fausse fusion). */
  const courtes = await page.evaluate(() => ({
    meme: window.__v741Srs.cleDedup({ verso: 'Amen', ref: 'Bible · Jn 3:16' }) ===
          window.__v741Srs.cleDedup({ verso: 'Amen', ref: 'Coran · 2:255' }),
    longues: window.__v741Srs.cleDedup({ verso: 'Un passage.long '.repeat(5), ref: 'Bible · Jn 3:16' }) ===
             window.__v741Srs.cleDedup({ verso: 'Un passage.long '.repeat(5), ref: 'Chat · aujourd’hui' })
  }));
  ok('textes courts départages par la reference', courtes.meme === false);
  ok('textes longs fusionnes malgre la reference', courtes.longues === true);
  ok('aucune erreur JavaScript', erreurs.length === 0, JSON.stringify(erreurs.slice(0, 3)));

  await browser.close();
  fin();
})().catch(e => { console.error(e); process.exit(1); });
