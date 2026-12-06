/* v732 — TROIS PLANS DE LECTURE SUPPLEMENTAIRES.

   Le build v731 n'expose que 3 plans (Cec, Psaumes, Coran) alors que les
   corpus locaux contiennent :
     - Bible         : 66 livres, 1191 chapitres
     - Somme theol.  : 613 questions, ~40 Ko chacune (21 Mo au total)
     - Denzinger     : 128 entrees (index dz_*, fichiers ddz_*.js)

   Deux pieges mesures et couverts ici :
     1. l'index Denzinger dit « dz_001 » mais le fichier est « ddz_001.js » ;
     2. charger les 613 questions de la Somme d'un coup couterait 21 Mo :
        le plan doit rester paresseux (descripteurs .t === null, texte charge
        pour le jour affiche seulement).

   CONTRÔLE NÉGATIF : sur v731, ce banc DOIT échouer (plans absents).
   BENCH_HTML=<chemin v731> node verify_v732_plans.js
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
    return { modules: !!P, plans: P ? Object.keys(P.PLANS) : [] };
  });
  ok('module v444 chargé', dispo.modules, JSON.stringify(dispo.plans));
  const attendus = ['cec', 'psaumes', 'coran', 'bible', 'somme', 'denzinger'];
  for (const id of attendus) {
    ok('plan ' + id + ' exposé', dispo.plans.includes(id), JSON.stringify(dispo.plans));
  }
  if (!dispo.plans.includes('bible') || !dispo.plans.includes('somme') || !dispo.plans.includes('denzinger')) {
    console.log('\nBANC V732 : prémisse manquante (contrôle négatif attendu), on s\'arrête.');
    await browser.close(); srv.close(); process.exit(1);
  }

  /* ── Bible : 1191 chapitres, chargeur réel ── */
  const bible = await page.evaluate(async () => {
    const items = await window.__v444Plans.PLANS.bible.charge();
    return { n: items.length, premier: items[0] && items[0].label, dernier: items[items.length - 1] && items[items.length - 1].label };
  });
  ok('Bible : 1191 chapitres réels', bible.n === 1191, 'reçu=' + bible.n);
  ok('Bible : premier item est la Genèse', /Genese|Genèse/.test(bible.premier || ''), 'premier=' + bible.premier);
  ok('Bible : dernier item est l’Apocalypse', /Apocalypse/.test(bible.dernier || ''), 'dernier=' + bible.dernier);

  /* ── Somme : descripteurs paresseux ── */
  const somme = await page.evaluate(async () => {
    const def = window.__v444Plans.PLANS.somme;
    const items = await def.charge();
    const avant = items.filter(i => i.t == null).length;
    const premier = items[0];
    await def.charger(premier);
    return { n: items.length, avant, apres: premier.t ? premier.t.length : 0,
             cle: premier.cle, label: premier.label, jours: Math.ceil(items.length / def.tranche) };
  });
  ok('Somme : 613 questions indexées', somme.n === 613, 'reçu=' + somme.n + ' jours=' + somme.jours);
  ok('Somme : TOUS les textes sont paresseux avant affichage', somme.avant === 613, 'descripteurs sans texte=' + somme.avant);
  ok('Somme : une question charge un texte réel', somme.apres > 500, 'longueur=' + somme.apres + ' clé=' + somme.cle);
  ok('Somme : libellé de question present', /q\.1/.test(somme.label || ''), 'label=' + somme.label);

  /* Le jour affiché charge effectivement le texte dans l'UI. */
  await page.evaluate(async () => {
    window.__v444Plans.ouvre();
    await window.__v444Plans.ouvrePlan('somme');
  });
  const jourSomme = await page.evaluate(() => {
    const corps = document.getElementById('v444-body');
    return { txt: corps ? corps.textContent : '', chargement: /Chargement de la lecture/.test(corps ? corps.textContent : '') };
  });
  ok('Somme : le jour affiche le texte chargé', jourSomme.txt.length > 800 && !jourSomme.chargement,
     'longueur=' + jourSomme.txt.length);

  /* ── Denzinger : piège dz_* / ddz_*.js ── */
  const dz = await page.evaluate(async () => {
    const items = await window.__v444Plans.PLANS.denzinger.charge();
    return { n: items.length, avecTexte: items.filter(i => i.t && i.t.length > 20).length,
             premier: items[0] && items[0].label };
  });
  ok('Denzinger : 128 entrées réelles', dz.n === 128, 'reçu=' + dz.n);
  ok('Denzinger : le préfixe ddz_ est correct (aucune entrée vide)', dz.avecTexte === 128,
     'entrées avec texte=' + dz.avecTexte + '/' + dz.n);
  ok('Denzinger : libellé non vide', !!dz.premier, 'premier=' + dz.premier);

  /* ── Les cartes listent bien les 6 plans ── */
  const cartes = await page.evaluate(() => {
    window.__v444Plans.ouvre();
    return Array.from(document.querySelectorAll('.v444-carte')).map(c => c.getAttribute('data-plan'));
  });
  ok('le panneau affiche 6 cartes', cartes.length === 6, 'cartes=' + JSON.stringify(cartes));

  ok('aucune erreur JavaScript', erreurs.length === 0, erreurs.slice(0, 3).join(' | '));

  console.log('\nBANC V732 : ' + ok_n + ' réussis, ' + ko_n + ' échecs');
  await browser.close(); srv.close();
  process.exit(ko_n === 0 ? 0 : 1);
})().catch(e => { console.error('ERREUR BANC :', e); process.exit(3); });
