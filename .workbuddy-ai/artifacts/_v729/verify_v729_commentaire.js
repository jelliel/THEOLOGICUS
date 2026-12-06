/* v729 — LE COMMENTAIRE « ADD TO CHAT » REVENait VIDE.
   Vécu mesuré (12/06/2026, capture 12:20) : la bulle s'ouvre, la phrase est
   citée, mais l'infobulle affiche « ⚠ Commentaire vide ou non finalisé ».
   L'annotation stockée le prouve : { a: "", error: null, loading: false }.

   CAUSE : `agnes-2.5-flash` est un modèle de RAISONNEMENT. Il écrit d'abord
   `reasoning_content`, puis `content`. Avec max_tokens: 800, la réflexion
   consomme tout le budget et l'API répond HTTP 200 / finish_reason: "length"
   / content: "". Mesuré sur 10 appels identiques : 2/10 vides à 800 jetons,
   0/10 à 4000 (raisonnement observé jusqu'à 5148 caractères).
   `callLLM` renvoie alors '' SANS erreur, et `runCommentLLM` enregistrait ce
   vide comme un SUCCÈS — d'où le message trompeur, sans cause ni remède.

   CE BANC VÉRIFIE LE COMPORTEMENT, pas le libellé :
     1. le budget envoyé au modèle n'est plus celui qui tronque (4000) ;
     2. une réponse VIDE n'est plus enregistrée comme un succès : on retente
        avec un budget plus large, puis on LÈVE une erreur explicite ;
     3. une réponse normale reste intacte (pas de régression) ;
     4. vide puis contenu : la reprise fonctionne.

   CONTRÔLE NÉGATIF : sur le build v728, ce banc DOIT échouer (1 appel à 800
   jetons, a: "" et error: null). Lancer avec BENCH_HTML=<chemin v728>. */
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

/* Un scénario = la suite de réponses que le modèle (stubé) renvoie. */
const SCENARIOS = [
  { nom: 'réponse VIDE (le bug)',
    reponses: ['', ''],
    attend: { appels: 2, budgets: [4000, 8000], erreur: true, a: null } },
  { nom: 'réponse normale',
    reponses: ['Un commentaire théologique sufficiently long pour être réel.'],
    attend: { appels: 1, budgets: [4000], erreur: false, a: 'Un commentaire théologique sufficiently long pour être réel.' } },
  { nom: 'vide puis contenu (reprise)',
    reponses: ['', 'Le commentaire arrive à la seconde tentative.'],
    attend: { appels: 2, budgets: [4000, 8000], erreur: false, a: 'Le commentaire arrive à la seconde tentative.' } }
];

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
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

  /* Attendre l'init RÉELLE — jamais un délai fixe. */
  await page.waitForFunction(() => !!(window.__atcProveIt && window.__atcProveIt.runCommentLLM),
    null, { timeout: 60000 }).catch(() => {});

  const dispo = await page.evaluate(() => ({
    prouve: typeof (window.__atcProveIt && window.__atcProveIt.runCommentLLM),
    callLLM: typeof window.callLLM,
    state: (() => { try { return typeof state; } catch (e) { return 'absent'; } })()
  }));
  ok('le point d\'entrée du commentaire existe', dispo.prouve === 'function', JSON.stringify(dispo));
  ok('callLLM est bien une fonction globale (frontière que l\'on stube)',
     dispo.callLLM === 'function', 'typeof=' + dispo.callLLM);
  if (dispo.prouve !== 'function' || dispo.callLLM !== 'function' || dispo.state !== 'object') {
    console.log('\nBANC V729 : sonde invalide — prémisse manquante, on refuse de conclure.');
    await browser.close(); process.exit(2);
  }

  for (const sc of SCENARIOS) {
    const r = await page.evaluate(async (reponses) => {
      /* Frontière système : on stube UNIQUEMENT l'appel au modèle. */
      const appels = [];
      const file = reponses.slice();
      window.callLLM = async function (cfg, msgs, opts) {
        appels.push((opts && opts.max_tokens) || 0);
        return file.length ? file.shift() : '';
      };
      /* Une config déterministe : resolveModelConfig prend la 1re branche
         (customModels) — aucune dépendance au registre de fournisseurs. */
      state.agent = null;
      state.model = 'banc-agnes';
      state.customModels = [{ uid: 'banc-agnes', baseUrl: 'https://apihub.agnes-ai.com/v1',
        model: 'agnes-2.5-flash', apiKey: 'sk-banc', format: 'chat-completions' }];

      const ann = { id: 'hl-banc-' + Date.now(), text: 'Iblis était un ange qui refusa de se prosterner devant Adam',
                    a: undefined, loading: true, error: null };
      const msg = { ts: Date.now() };
      let levee = null;
      try {
        await window.__atcProveIt.runCommentLLM(ann, { text: ann.text, msgTs: msg.ts }, msg);
      } catch (e) { levee = String(e && e.message || e); }
      return { appels, a: ann.a === undefined ? null : ann.a,
               erreur: ann.error === undefined ? null : ann.error,
               loading: ann.loading, levee };
    }, sc.reponses);

    const att = sc.attend;
    ok(sc.nom + ' — nombre d\'appels au modèle', r.appels.length === att.appels,
       'appels=' + JSON.stringify(r.appels) + ' attendu=' + att.appels);
    ok(sc.nom + ' — budgets envoyés', JSON.stringify(r.appels) === JSON.stringify(att.budgets),
       'reçu=' + JSON.stringify(r.appels) + ' attendu=' + JSON.stringify(att.budgets));
    if (att.erreur) {
      ok(sc.nom + ' — une erreur EXPLICITE est posée (plus de succès silencieux)',
         typeof r.erreur === 'string' && r.erreur.length > 10, 'error=' + JSON.stringify(r.erreur));
      ok(sc.nom + ' — aucun commentaire vide n\'est enregistré',
         r.a === null || (typeof r.a === 'string' && r.a.trim() !== ''), 'a=' + JSON.stringify(r.a));
    } else {
      ok(sc.nom + ' — le commentaire est enregistré', r.a === att.a, 'a=' + JSON.stringify(r.a));
      ok(sc.nom + ' — aucune erreur', r.erreur === null, 'error=' + JSON.stringify(r.erreur));
    }
    ok(sc.nom + ' — l\'état de chargement est levé', r.loading === false, 'loading=' + r.loading);
  }

  ok('aucune erreur JavaScript', erreurs.length === 0, erreurs.slice(0, 3).join(' | '));
  console.log('\nBANC V729 : ' + ok_n + ' OK / ' + ko_n + ' ECHEC');
  await browser.close();
  process.exit(ko_n ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
