/* v742 — QUIZ IA : banc SANS reseau. callLLM est stubbe.
   Verifie : generation JSON -> 3 questions, scoring, robustesse du parser,
   repli local quand aucun modele n'est disponible.
   Controle negatif : build v741, API absente.
   BENCH_HTML=<chemin> node verify_v742_quiz.js
*/
const path = require('path');
const { chromium } = require('playwright');
const RACINE = path.resolve(process.env.BENCH_ROOT || path.resolve(__dirname, '../../..'));
const H = require(path.join(RACINE, 'tools', 'bench_common.js'));
const HTML = 'file:///' + (process.env.BENCH_HTML || path.join(RACINE, 'THEOLOGICUS.html')).replace(/\\/g, '/');
const PASSAGE = 'Dieu a tant aime le monde qu’il a donne son Fils unique, afin que quiconque croit en lui ne perisse point mais ait la vie eternelle. Jean 3.16.';

let ok_n = 0, ko_n = 0;
function ok(nom, cond, detail) {
  if (cond) { ok_n++; console.log('[OK]    ' + nom + (detail ? '  -- ' + detail : '')); }
  else { ko_n++; console.log('[ECHEC] ' + nom + (detail ? '  -- ' + detail : '')); }
}
function fin() { console.log('RESULTAT : ' + ok_n + '/' + (ok_n + ko_n)); process.exit(ko_n ? 1 : 0); }
const JSON_REPONSE = JSON.stringify([
  { q: 'Qui Dieu a-t-il donne ?', options: ['Son Fils', 'Un ange', 'Moise', 'David'], answer: 0, why: 'Jean 3.16' },
  { q: 'Qui croit en lui ?', options: ['Quiconque', 'Les seuls pretres', 'Les rois', 'Personne'], answer: 0, why: 'Sans condition' },
  { q: 'Que reçoit-on ?', options: ['La vie eternelle', 'L’or', 'La paix politique', 'Le silence'], answer: 0, why: 'Vie eternelle' }
]);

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

  const dispo = await page.evaluate(() => !!window.__v742Quiz && typeof window.__v742Quiz.generer === 'function');
  ok('module v742 charge', dispo);
  if (!dispo) { await browser.close(); fin(); return; } /* controle negatif */

  /* Stub du modele : aucun appel reseau. */
  await page.evaluate((rep) => {
    window.__v742Cap = [];
    window.resolveModelConfig = function () { return { apiKey: 'faux', model: 'stub' }; };
    window.__cfgChaineSecours = function () { return []; };
    window.callLLM = function (cfg, messages, opts) {
      window.__v742Cap.push({ cfg: cfg, messages: messages, opts: opts });
      return Promise.resolve(rep);
    };
  }, JSON_REPONSE);

  await page.evaluate(() => document.getElementById('open-quiz-modal').click());
  await page.evaluate((t) => {
    document.getElementById('v742-texte').value = t;
    document.getElementById('v742-gen').click();
  }, PASSAGE);
  await page.waitForFunction(() => document.querySelectorAll('.v742-q').length === 3, null, { timeout: 20000 }).catch(() => {});

  const rendu = await page.evaluate(() => ({
    questions: document.querySelectorAll('.v742-q').length,
    options: document.querySelectorAll('.v742-opt').length,
    titre: document.querySelector('.v742-qtitle') ? document.querySelector('.v742-qtitle').textContent : '',
    score: document.getElementById('v742-score').textContent,
    cap: window.__v742Cap.length,
    prompt: window.__v742Cap.length ? JSON.stringify(window.__v742Cap[0].messages) : '',
    origine: document.getElementById('v742-score').textContent
  }));
  ok('3 questions rendues', rendu.questions === 3, JSON.stringify(rendu));
  ok('12 options rendues', rendu.options === 12, 'options=' + rendu.options);
  ok('modele intercepte une seule fois', rendu.cap === 1, 'appels=' + rendu.cap);
  ok('prompt contient le schema JSON et le passage', /JSON/.test(rendu.prompt) && /Fils unique/.test(rendu.prompt));
  ok('origine IA annoncee', /IA/.test(rendu.origine), rendu.origine);

  /* Repondre correctement aux 3 questions (bonne reponse = index 0 ici). */
  for (let i = 0; i < 3; i++) {
    await page.evaluate((n) => {
      const b = document.querySelector('.v742-q[data-q="' + n + '"] .v742-opt[data-o="0"]');
      if (b) b.click();
    }, i);
  }
  const score = await page.evaluate(() => ({
    txt: document.getElementById('v742-score').textContent,
    oks: document.querySelectorAll('.v742-opt.ok').length,
    why: document.querySelectorAll('.v742-why').length
  }));
  ok('score 3/3 apres bonnes reponses', /^3 \/ 3/.test(score.txt), score.txt);
  ok('bonnes reponses surlignees', score.oks === 3, 'ok=' + score.oks);
  ok('explications affichees', score.why === 3, 'why=' + score.why);

  /* Parser : dedans un bloc de texte autour du JSON, et un JSON invalide. */
  const parse = await page.evaluate(() => ({
    avecBruit: window.__v742Quiz.parser('Voici :\n```json\n[{"q":"Q","options":["a","b","c","d"],"answer":1,"why":"w"}]\n```\nfin.'),
    invalide: window.__v742Quiz.parser('pas de json ici').length
  }));
  ok('parser extrait un JSON entoure de bruit', parse.avecBruit.length === 1 && parse.avecBruit[0].answer === 1,
    JSON.stringify(parse.avecBruit));
  ok('parser refuse un corps non JSON', parse.invalide === 0);

  /* Repli deterministe : plus aucun modele. */
  const repli = await page.evaluate(async () => {
    window.__v742Cap = [];
    window.resolveModelConfig = function () { return {}; };
    window.__cfgChaineSecours = function () { return []; };
    const qs = await window.__v742Quiz.generer();
    return { n: qs.length, cloze: qs.filter(q => /Mot manquant/.test(q.q)).length,
      origine: document.getElementById('v742-score').textContent };
  });
  ok('repli local produit des questions', repli.n >= 1 && repli.cloze === repli.n, JSON.stringify(repli));
  ok('repli annonce sans IA', /repli local/.test(repli.origine), repli.origine);
  ok('aucune erreur JavaScript', erreurs.length === 0, JSON.stringify(erreurs.slice(0, 3)));

  await browser.close();
  fin();
})().catch(e => { console.error(e); process.exit(1); });
