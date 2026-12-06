/* v731 — LES TROIS DÉFAUTS DES PLANS D'ÉTUDES.

   Constats mesurés sur le build v730 :
     1. v444 : `def.totalJ` n'est calculé que dans ouvrePlan(). renduCartes()
        lit `def.totalJ ? … : 0` -> tant que le plan n'a pas été ouvert DANS
        CETTE page, la carte affiche 0 % et aucun nombre de jours, MÊME avec
        des centaines de jours lus. Le total n'était jamais persisté.
     2. v444 : 'v444_plans_progress' absent de la liste EXACT du module de
        synchronisation -> la progression ne suit pas d'un appareil à l'autre.
     3. v581 : ZÉRO localStorage dans tout le module -> la progression des
        parcours patristiques est perdue à chaque fermeture.

   CONTRÔLE NÉGATIF : sur v730, ce banc DOIT échouer. Lancer avec
   BENCH_HTML=<chemin v730>. */
const path = require('path');
const fs = require('fs');
const http = require('http');
const { chromium } = require('playwright');
const RACINE = path.resolve(process.env.BENCH_ROOT || path.resolve(__dirname, '../../..'));
const H = require(path.join(RACINE, 'tools', 'bench_common.js'));
const FICHIER_HTML = process.env.BENCH_HTML || path.join(RACINE, 'THEOLOGICUS.html');

/* Les plans chargent leurs corpus par fetch() : en file:// le navigateur
   refuse. On sert donc la racine en HTTP, et le HTML choisi (BENCH_HTML) est
   exposé sous /__bench.html — les corpus restent ceux du dépôt. */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8' };
function servir() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      try {
        const url = decodeURIComponent(req.url.split('?')[0]);
        if (url === '/__bench.html') {
          res.writeHead(200, { 'Content-Type': TYPES['.html'] });
          res.end(fs.readFileSync(FICHIER_HTML));
          return;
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

  await page.waitForFunction(() => !!window.__v444Plans && !!window.__v581Parcours,
    null, { timeout: 60000 }).catch(() => {});

  const dispo = await page.evaluate(() => ({
    v444: !!window.__v444Plans,
    v581: !!window.__v581Parcours,
    v581prog: !!(window.__v581Parcours && typeof window.__v581Parcours.prog === 'function')
  }));
  ok('les modules v444 et v581 sont chargés', dispo.v444 && dispo.v581, JSON.stringify(dispo));
  if (!dispo.v444 || !dispo.v581) {
    console.log('\nBANC V731 : prémisse manquante, on refuse de conclure.');
    await browser.close(); srv.close(); process.exit(2);
  }
  ok('v581 expose une progression (contrôle négatif : absent avant)', dispo.v581prog, JSON.stringify(dispo));

  /* ── 1. LE TOTAL EST PERSISTÉ (défaut 1) ──
     On sème une progression SANS total, on ouvre le plan, on vérifie que le
     total est écrit ; puis on RECHARGE et on vérifie que la carte le relit. */
  const r1 = await page.evaluate(async () => {
    localStorage.setItem('v444_plans_progress', JSON.stringify({ cec: { fait: [0, 1, 2] } }));
    const P = window.__v444Plans;
    P.ouvre();                      /* la modale doit exister avant ouvrePlan */
    await P.ouvrePlan('cec');
    const apres = JSON.parse(localStorage.getItem('v444_plans_progress') || '{}');
    return { totalJ: (apres.cec && apres.cec.totalJ) || 0, faits: (apres.cec && apres.cec.fait || []).length };
  });
  ok('ouvrir un plan persiste son nombre total de jours',
     r1.totalJ > 0, 'totalJ=' + r1.totalJ + ' joursLus=' + r1.faits);
  ok('la progression existante n\'est pas écrasée', r1.faits === 3, 'joursLus=' + r1.faits);

  /* Rechargement : c'est le cœur du défaut. Avant v731, def.totalJ valait 0
     après rechargement -> la carte affichait 0 % malgré 3 jours lus. */
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForFunction(() => !!window.__v444Plans, null, { timeout: 60000 }).catch(() => {});

  const r2 = await page.evaluate(() => {
    const P = window.__v444Plans;
    P.ouvre();
    const cartes = Array.from(document.querySelectorAll('.v444-carte'));
    const cec = cartes.find(c => c.getAttribute('data-plan') === 'cec');
    return { nbCartes: cartes.length, texte: cec ? cec.textContent : '' };
  });
  const pct = (r2.texte.match(/(\d+)\s*%/) || [])[1];
  const jours = (r2.texte.match(/(\d+)\s*jours/) || [])[1];
  ok('après rechargement, la carte affiche le total de jours', !!jours && Number(jours) > 0,
     'texte=' + JSON.stringify(r2.texte.slice(0, 160)));
  ok('après rechargement, la carte n\'affiche PLUS 0 %', pct !== undefined && Number(pct) > 0,
     'pourcentage lu=' + pct);

  /* Une carte jamais ouverte ne doit pas inventer de pourcentage. */
  const r3 = await page.evaluate(() => {
    localStorage.setItem('v444_plans_progress', JSON.stringify({
      cec: { fait: [0, 1, 2], totalJ: 359 },
      psaumes: { fait: [] }
    }));
    const P = window.__v444Plans;
    P.ouvre();
    const cartes = Array.from(document.querySelectorAll('.v444-carte'));
    const ps = cartes.find(c => c.getAttribute('data-plan') === 'psaumes');
    return { texte: ps ? ps.textContent : '' };
  });
  ok('un plan jamais ouvert n\'invente pas de pourcentage',
     !/0\s*%/.test(r3.texte), 'texte=' + JSON.stringify(r3.texte.slice(0, 120)));

  /* ── 2. LA PROGRESSION EST SYNCHRONISÉE (défaut 2) ──
     On vérifie la liste EXACT elle-même : c'est elle qui décide. */
  const r4 = await page.evaluate(() => {
    const src = Array.from(document.querySelectorAll('script'))
      .map(s => s.textContent || '').join('\n');
    const i = src.indexOf('var EXACT = [');
    if (i < 0) return { trouve: false };
    const j = src.indexOf('];', i);
    return { trouve: true, bloc: src.slice(i, j) };
  });
  ok('la liste de synchronisation existe', r4.trouve, '');
  ok('v444_plans_progress est synchronisé', r4.trouve && r4.bloc.indexOf('v444_plans_progress') >= 0,
     r4.trouve ? '' : 'bloc introuvable');
  ok('v581_parcours_v1 est synchronisé', r4.trouve && r4.bloc.indexOf('v581_parcours_v1') >= 0,
     r4.trouve ? '' : 'bloc introuvable');

  /* ── 3. v581 PERSISTE (défaut 3) ── */
  const r5 = await page.evaluate(() => {
    localStorage.removeItem('v581_parcours_v1');
    const V = window.__v581Parcours;
    const avant = V.themes().map(t => t.etape);
    V.ouvrir();
    const modal = document.getElementById('v581-modal');
    const theme = modal && modal.querySelector('.theme');
    if (!theme) return { erreur: 'aucun thème rendu' };
    theme.click();
    const st = JSON.parse(localStorage.getItem('v581_parcours_v1') || '{}');
    return { avant, st, cle: Object.keys(st) };
  });
  ok('ouvrir un parcours patristique écrit une progression',
     !r5.erreur && r5.cle.length > 0 && r5.st[r5.cle[0]] && r5.st[r5.cle[0]].etape === 0, r5.erreur || 'clé=' + JSON.stringify(r5.cle) + ' valeur=' + JSON.stringify(r5.st));

  /* La progression survit au rechargement — c'est tout le défaut. */
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForFunction(() => !!window.__v581Parcours, null, { timeout: 60000 }).catch(() => {});
  const r6 = await page.evaluate(() => {
    const V = window.__v581Parcours;
    const etapes = V.themes().map(t => t.etape);
    V.ouvrir();
    const modal = document.getElementById('v581-modal');
    const txt = modal ? (modal.querySelector('.liste') || modal).textContent : '';
    return { etapes, txt };
  });
  ok('la progression v581 survit au rechargement',
     r6.etapes.some(e => e >= 0), 'étapes=' + JSON.stringify(r6.etapes) + ' (-1 = jamais ouvert)');
  ok('la liste des thèmes affiche l\'avancement',
     /parcouru|reprise à|non commencé/.test(r6.txt), 'extrait=' + JSON.stringify(r6.txt.slice(0, 200)));

  /* Un parcours terminé repart du début (on ne bloque pas l'utilisateur). */
  const r7 = await page.evaluate(() => {
    const V = window.__v581Parcours;
    const t = V.themes()[0];
    localStorage.setItem('v581_parcours_v1', JSON.stringify({ [t.k]: { etape: t.n - 1 } }));
    V.ouvrir();
    const modal = document.getElementById('v581-modal');
    const el = modal && modal.querySelector('.theme[data-t="' + t.k + '"]');
    if (!el) return { erreur: 'thème introuvable' };
    el.click();
    const titre = (document.getElementById('v581-corps') || {}).textContent || '';
    return { m: titre.match(/étape\s*(\d+)\s*\//), n: t.n, txt: titre.slice(0, 120) };
  });
  ok('un parcours terminé se rouvre à l\'étape 1',
     !r7.erreur && r7.m && Number(r7.m[1]) === 1, r7.erreur || 'étape=' + JSON.stringify(r7.m && r7.m[1]));

  /* ── 4. Non-régression : les plans existants fonctionnent toujours ── */
  const r8 = await page.evaluate(async () => {
    const P = window.__v444Plans;
    const j = await P.itemsCec();
    return { n: j.length, premier: j[0] ? j[0].label : null };
  });
  ok('le chargeur Catéchisme renvoie toujours 2865 paragraphes',
     r8.n === 2865, 'reçu=' + r8.n + ' premier=' + r8.premier);

  ok('aucune erreur JavaScript', erreurs.length === 0, erreurs.slice(0, 3).join(' | '));

  console.log('\nBANC V731 : ' + ok_n + ' réussis, ' + ko_n + ' échecs');
  await browser.close(); srv.close();
  process.exit(ko_n === 0 ? 0 : 1);
})().catch(e => { console.error('ERREUR BANC :', e); process.exit(3); });
