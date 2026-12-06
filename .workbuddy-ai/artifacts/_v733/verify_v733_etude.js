/* v733 — TRANSFORMER LA LECTURE EN ÉTUDE.

   Le build v732 affiche le texte du jour mais n'offre aucune prise :
   pas de note, pas de renvoi vers la feuille d'étude, pas de question à l'IA.

   Ce banc vérifie les CONTRATS RÉELS, pas des doublures :
     1. la note est persistée dans v444_plans_progress[pid].notes[jour] et
        survit à un rechargement (la clé est synchronisée depuis v731) ;
     2. le bouton panier appelle __v189BasketAdd — on laisse la VRAIE
        fonction écrire dans theo_basket_v1, puis on lit ce magasin ;
     3. le bouton IA appelle __v564Adeodat.envoyer — on spy l'API documentée
        (ouvrir + envoyer) et on vérifie que le passage et la note y sont.

   CONTRÔLE NÉGATIF : sur v732, ce banc DOIT échouer.
   BENCH_HTML=<chemin v732> node verify_v733_etude.js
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
      noteJour: !!(P && typeof P.noteJour === 'function'),
      ecrireNote: !!(P && typeof P.ecrireNote === 'function'),
      panier: typeof window.__v189BasketAdd,
      adeodat: !!(window.__v564Adeodat && typeof window.__v564Adeodat.envoyer === 'function')
    };
  });
  ok('module v444 chargé', dispo.module, JSON.stringify(dispo));
  ok('helpers de note exposés (contrôle négatif : absents avant)', dispo.noteJour && dispo.ecrireNote, JSON.stringify(dispo));
  ok('contrat feuille d’étude disponible', dispo.panier === 'function', JSON.stringify(dispo));
  ok('contrat Adeodat disponible', dispo.adeodat, JSON.stringify(dispo));
  if (!dispo.noteJour || !dispo.ecrireNote) {
    console.log('\nBANC V733 : prémisse manquante, on s\'arrête.');
    await browser.close(); srv.close(); process.exit(1);
  }

  /* ── 1. la note est persistée par l'UI ── */
  await page.evaluate(async () => {
    localStorage.removeItem('v444_plans_progress');
    window.__v444Plans.ouvre();
    await window.__v444Plans.ouvrePlan('psaumes');
  });
  const rendu = await page.evaluate(() => {
    const z = document.getElementById('v444-note');
    const b = document.querySelector('.v444-panier');
    const ia = document.querySelector('.v444-ia');
    return { note: !!z, panier: !!b, ia: !!ia, valeur: z ? z.value : null };
  });
  ok('un champ de note est rendu', rendu.note && rendu.valeur === '', JSON.stringify(rendu));
  ok('les boutons d’étude sont rendus', rendu.panier && rendu.ia, JSON.stringify(rendu));

  const note = 'Dieu me parle par le Psaume 1 : choisir la voie du juste.';
  await page.evaluate((n) => {
    const z = document.getElementById('v444-note');
    z.value = n;
    z.dispatchEvent(new Event('change', { bubbles: true }));
  }, note);
  const stocke = await page.evaluate(() => {
    const p = JSON.parse(localStorage.getItem('v444_plans_progress') || '{}');
    return { notes: (p.psaumes && p.psaumes.notes) || {}, brut: JSON.stringify(p) };
  });
  ok('la note est écrite dans la progression', Object.values(stocke.notes).some(v => v === note), stocke.brut.slice(0, 220));

  /* Le vrai test : après rechargement, le champ est réhydraté. */
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForFunction(() => !!window.__v444Plans, null, { timeout: 60000 }).catch(() => {});
  await page.evaluate(async () => {
    window.__v444Plans.ouvre();
    await window.__v444Plans.ouvrePlan('psaumes');
  });
  const apres = await page.evaluate(() => ({
    valeur: (document.getElementById('v444-note') || {}).value || '',
    helper: window.__v444Plans.noteJour('psaumes', 0)
  }));
  ok('la note survit au rechargement (UI)', apres.valeur === note, 'reçu=' + JSON.stringify(apres.valeur.slice(0, 80)));
  ok('la note survit au rechargement (helper)', apres.helper === note, 'reçu=' + JSON.stringify(apres.helper.slice(0, 80)));

  /* La carte compte les notes. */
  const carte = await page.evaluate(() => {
    window.__v444Plans.ouvre();
    const c = Array.from(document.querySelectorAll('.v444-carte')).find(x => x.getAttribute('data-plan') === 'psaumes');
    return c ? c.textContent : '';
  });
  ok('la carte affiche le nombre de notes', /note\(s\)/.test(carte), 'texte=' + JSON.stringify(carte.slice(0, 140)));

  /* ── 2. le panier écrit réellement dans theo_basket_v1 ── */
  const panier = await page.evaluate(async () => {
    localStorage.removeItem('theo_basket_v1');
    window.__v444Plans.ouvre();
    await window.__v444Plans.ouvrePlan('psaumes');
    document.querySelector('.v444-panier').click();
    const arr = JSON.parse(localStorage.getItem('theo_basket_v1') || '[]');
    return { n: arr.length, src: arr[0] && arr[0].src, len: arr[0] && (arr[0].text || '').length, debut: (arr[0] && arr[0].text || '').slice(0, 120) };
  });
  ok('le bouton panier crée une entrée réelle', panier.n === 1, 'entrées=' + panier.n);
  ok('l’entrée identifie le plan et le jour dans son texte', /Plan/.test(panier.debut || '') && /jour/.test(panier.debut || ''), 'début=' + JSON.stringify(panier.debut));
  ok('l’entrée contient la lecture', panier.len > 100, 'longueur=' + panier.len);

  /* ── 3. l'IA reçoit le passage et la note ── */
  const ia = await page.evaluate(async () => {
    window.__v444Plans.ouvre();
    await window.__v444Plans.ouvrePlan('psaumes');
    const A = window.__v564Adeodat;
    const origEnvoyer = A.envoyer, origOuvrir = A.ouvrir;
    const appel = { ouvert: 0, prompt: '' };
    A.ouvrir = function () { appel.ouvert++; };
    A.envoyer = function (t) { appel.prompt = String(t); };
    try { document.querySelector('.v444-ia').click(); }
    finally { A.envoyer = origEnvoyer; A.ouvrir = origOuvrir; }
    return appel;
  });
  ok('le bouton IA ouvre Adeodat', ia.ouvert === 1, 'ouvertures=' + ia.ouvert);
  ok('le prompt contient la lecture', /Psaume|lecture|passage/i.test(ia.prompt || ''), 'prompt=' + (ia.prompt || '').slice(0, 140));
  ok('le prompt contient la note de l’étudiant', ia.prompt.indexOf('Dieu me parle par le Psaume 1') >= 0,
     'prompt=' + (ia.prompt || '').slice(-140));

  ok('aucune erreur JavaScript', erreurs.length === 0, erreurs.slice(0, 3).join(' | '));

  console.log('\nBANC V733 : ' + ok_n + ' réussis, ' + ko_n + ' échecs');
  await browser.close(); srv.close();
  process.exit(ko_n === 0 ? 0 : 1);
})().catch(e => { console.error('ERREUR BANC :', e); process.exit(3); });
