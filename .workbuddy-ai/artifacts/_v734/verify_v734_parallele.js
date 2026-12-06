/* v734 — PLANS EN PARALLELE : tableau de bord, suivi, objectifs hebdo.

   Sur v733, la progression etait deja separee par plan, mais il n'y avait
   aucun moyen de voir plusieurs plans en meme temps, aucun objectif, aucune
   notion de semaine.

   Ce banc prouve :
     1. deux plans peuvent etre suivis et apparaissent ensemble ;
     2. marquer un jour pose un timestamp, et joursSemaine() ne compte que
        les 7 derniers jours (un jour ancien est exclu) ;
     3. l'objectif hebdo est persiste et survit au rechargement ;
     4. le bouton « ne plus suivre » retire le plan du tableau sans effacer
        sa progression.

   CONTRÔLE NÉGATIF : sur v733, ce banc DOIT échouer (helpers absents).
   BENCH_HTML=<chemin v733> node verify_v734_parallele.js
*/
const path = require('path');
const fs = require('fs');
const http = require('http');
const { chromium } = require('playwright');
const RACINE = path.resolve(process.env.BENCH_ROOT || path.resolve(__dirname, '../../..'));
const H = require(path.join(RACINE, 'tools', 'bench_common.js'));
const FICHIER_HTML = process.env.BENCH_HTML || path.join(RACINE, 'THEOLOGICUS.html');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8' };
function servir() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      try {
        const url = decodeURIComponent(req.url.split('?')[0]);
        if (url === '/__bench.html') {
          res.writeHead(200, { 'Content-Type': TYPES['.html'] });
          res.end(fs.readFileSync(FICHIER_HTML)); return;
        }
        const cible = path.join(RACINE, url.replace(/^\/+/, ''));
        if (!cible.startsWith(RACINE) || !fs.existsSync(cible) || !fs.statSync(cible).isFile()) {
          res.writeHead(404); res.end('absent'); return;
        }
        res.writeHead(200, { 'Content-Type': TYPES[path.extname(cible)] || 'application/octet-stream' });
        res.end(fs.readFileSync(cible));
      } catch (e) { res.writeHead(500); res.end(String(e)); }
    });
    srv.listen(0, '127.0.0.1', () => resolve({ srv, port: srv.address().port }));
  });
}

let ok_n = 0, ko_n = 0;
function ok(nom, cond, detail) {
  if (cond) { ok_n++; console.log('[OK]    ' + nom + (detail ? '  -- ' + detail : '')); }
  else { ko_n++; console.log('[ECHEC] ' + nom + (detail ? '  -- ' + detail : '')); }
}

(async () => {
  const { srv, port } = await servir();
  const HTML = 'http://127.0.0.1:' + port + '/__bench.html';
  const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const erreurs = [];
  page.on('pageerror', e => erreurs.push(String(e.message)));
  await page.addInitScript(() => {
    try {
      localStorage.setItem('theologicus_wizard_skipped', '1');
      localStorage.setItem('theo_sync_on_v1', '0');
    } catch (e) {}
  });
  await page.goto(HTML, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await H.adminLogin(page);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForFunction(() => !!window.__v444Plans, null, { timeout: 60000 }).catch(() => {});

  const dispo = await page.evaluate(() => {
    const P = window.__v444Plans;
    return {
      module: !!P,
      dash: !!(P && typeof P.renduTableau === 'function'),
      objectif: !!(P && typeof P.objectifPlan === 'function'),
      actif: !!(P && typeof P.estActif === 'function'),
      semaine: !!(P && typeof P.joursSemaine === 'function')
    };
  });
  ok('module v444 chargé', dispo.module, JSON.stringify(dispo));
  ok('helpers de pilotage exposés (contrôle négatif : absents avant)',
     dispo.dash && dispo.objectif && dispo.actif && dispo.semaine, JSON.stringify(dispo));
  if (!dispo.dash || !dispo.objectif || !dispo.actif || !dispo.semaine) {
    console.log('\nBANC V734 : prémisse manquante, on s\'arrête.');
    await browser.close(); srv.close(); process.exit(1);
  }

  /* ── 1. deux plans suivis en parallèle ── */
  const deux = await page.evaluate(() => {
    localStorage.removeItem('v444_plans_progress');
    const P = window.__v444Plans;
    P.setActif('cec', true);
    P.setActif('psaumes', true);
    P.ouvre();
    P.renduTableau();
    const corps = document.getElementById('v444-body');
    return {
      txt: corps ? corps.textContent : '',
      cec: P.estActif('cec'), psaumes: P.estActif('psaumes'), bible: P.estActif('bible'),
      boutons: document.querySelectorAll('.v444-ouvrir').length
    };
  });
  ok('deux plans peuvent être suivis à la fois', deux.cec && deux.psaumes && !deux.bible,
     JSON.stringify({ cec: deux.cec, psaumes: deux.psaumes, bible: deux.bible }));
  ok('le tableau affiche exactement deux plans ouvrables', deux.boutons === 2, 'boutons=' + deux.boutons);
  ok('le tableau nomme les deux plans', /Catéchisme/.test(deux.txt) && /Psaumes/.test(deux.txt),
     'extrait=' + JSON.stringify(deux.txt.slice(0, 160)));

  /* ── 2. dates et semaine ── */
  const semaine = await page.evaluate(() => {
    const P = window.__v444Plans;
    localStorage.removeItem('v444_plans_progress');
    const p = {};
    const hier = Date.now() - 86400000;
    const vieux = Date.now() - 30 * 86400000;
    p.cec = { fait: [0, 1, 2], dates: { 0: hier, 1: hier, 2: vieux }, actif: true };
    localStorage.setItem('v444_plans_progress', JSON.stringify(p));
    return { sem: P.joursSemaine('cec'), faits: (P.prog().cec.fait || []).length };
  });
  ok('joursSemaine ne compte que les 7 derniers jours', semaine.sem === 2,
     'semaine=' + semaine.sem + ' jours lus au total=' + semaine.faits);

  /* Marquer un jour via l'UI pose bien un timestamp. */
  const pose = await page.evaluate(async () => {
    localStorage.removeItem('v444_plans_progress');
    const P = window.__v444Plans;
    P.ouvre();
    await P.ouvrePlan('psaumes');
    document.querySelector('.v444-lu').click();
    const p = JSON.parse(localStorage.getItem('v444_plans_progress') || '{}');
    return { fait: (p.psaumes && p.psaumes.fait) || [], dates: (p.psaumes && p.psaumes.dates) || {}, sem: P.joursSemaine('psaumes') };
  });
  ok('marquer un jour lu pose un timestamp', pose.fait.length === 1 && typeof pose.dates['0'] === 'number',
     JSON.stringify(pose));
  ok('le jour marqué compte dans la semaine', pose.sem === 1, 'semaine=' + pose.sem);

  /* ── 3. objectif persistant ── */
  await page.evaluate(() => window.__v444Plans.setObjectif('cec', 7));
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForFunction(() => !!window.__v444Plans, null, { timeout: 60000 }).catch(() => {});
  const obj = await page.evaluate(() => ({
    valeur: window.__v444Plans.objectifPlan('cec'),
    brut: JSON.parse(localStorage.getItem('v444_plans_progress') || '{}')
  }));
  ok('l’objectif hébdomadaire survit au rechargement', obj.valeur === 7, 'objectif=' + obj.valeur);

  /* Le bouton 3 dans le tableau réécrit l'objectif. */
  const objUi = await page.evaluate(() => {
    const P = window.__v444Plans;
    P.setActif('cec', true);
    P.ouvre();
    P.renduTableau();
    const b = document.querySelector('.v444-obj[data-plan="cec"][data-n="3"]');
    if (!b) return { erreur: 'bouton absent' };
    b.click();
    return { valeur: P.objectifPlan('cec') };
  });
  ok('le bouton d’objectif fonctionne dans l’UI', objUi.valeur === 3,
     objUi.erreur || 'objectif=' + objUi.valeur);

  /* ── 4. désabonner sans effacer ── */
  const desab = await page.evaluate(() => {
    const P = window.__v444Plans;
    /* On SEME une progression reelle sur cec, sinon le test d'effacement
       serait vide. Psaumes reste suivi : il a un jour lu legitime. */
    P.setActif('cec', true);
    const brute = JSON.parse(localStorage.getItem('v444_plans_progress') || '{}');
    brute.cec = brute.cec || {};
    brute.cec.fait = [0, 1, 2];
    brute.cec.objectif = 3;
    localStorage.setItem('v444_plans_progress', JSON.stringify(brute));
    const avant = JSON.parse(localStorage.getItem('v444_plans_progress') || '{}');
    P.setActif('cec', false);
    P.ouvre();
    P.renduTableau();
    const apres = JSON.parse(localStorage.getItem('v444_plans_progress') || '{}');
    const corps = document.getElementById('v444-body');
    return {
      actif: P.estActif('cec'),
      faitAvant: (avant.cec && avant.cec.fait || []).length,
      faitApres: (apres.cec && apres.cec.fait || []).length,
      objApres: apres.cec && apres.cec.objectif,
      boutons: document.querySelectorAll('.v444-ouvrir').length,
      txt: corps ? corps.textContent : ''
    };
  });
  ok('« ne plus suivre » retire le plan du tableau',
     !desab.actif && desab.boutons === 1 && !/Catéchisme/.test(desab.txt),
     'actif=' + desab.actif + ' boutons=' + desab.boutons + ' (Psaumes reste suivi)');
  ok('« ne plus suivre » n’efface pas la progression',
     desab.faitAvant === 3 && desab.faitApres === 3 && desab.objApres === 3,
     'avant=' + desab.faitAvant + ' après=' + desab.faitApres + ' objectif=' + desab.objApres);

  ok('aucune erreur JavaScript', erreurs.length === 0, erreurs.slice(0, 3).join(' | '));

  console.log('\nBANC V734 : ' + ok_n + ' réussis, ' + ko_n + ' échecs');
  await browser.close(); srv.close();
  process.exit(ko_n === 0 ? 0 : 1);
})().catch(e => { console.error('ERREUR BANC :', e); process.exit(3); });
