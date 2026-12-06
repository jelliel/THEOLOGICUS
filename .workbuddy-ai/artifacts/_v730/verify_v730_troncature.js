/* v730 — GARDE-FOU CENTRAL CONTRE LA TRONCATURE PAR RAISONNEMENT.
   Un modèle de raisonnement partage son budget entre la réflexion et la
   réponse. Budget épuisé en réflexion => HTTP 200 + finish_reason "length" +
   content "" : un SUCCÈS SILENCIEUX. `callLLM` renvoyait '' sans erreur et
   l'appelant enregistrait ce vide comme un résultat valide.

   Ce banc stube UNIQUEMENT `fetch` (frontière réseau) : il exercised donc le
   VRAI `callLLM` / `callLLMStream`, pas une doublure.

   Il vérifie trois choses, et la troisième compte autant que les deux autres :
     1. une réponse tronquée est REPRISE avec un budget plus large ;
     2. une réponse normale n'est JAMAIS retendue (pas de régression, pas de
        requête superflue) — y compris quand finish_reason vaut "length" mais
        que le contenu est là ;
     3. les SONDES (budget < 100) ne sont jamais retendues.

   CONTRÔLE NÉGATIF : sur le build v729, ce banc DOIT échouer (aucune reprise,
   une seule requête, texte vide). Lancer avec BENCH_HTML=<chemin v729>. */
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

/* Réponses NON-streaming : corps JSON renvoyé par le fournisseur. */
const TRONQUE = { choices: [{ finish_reason: 'length', message: { content: '', reasoning_content: 'je réfléchis…' } }] };
const TRONQUE_SANS_RAISON = { choices: [{ finish_reason: 'length', message: { content: '' } }] };
const VIDE_RAISON_STOP = { choices: [{ finish_reason: 'stop', message: { content: '', reasoning_content: 'je réfléchis…' } }] };
const NORMAL = { choices: [{ finish_reason: 'stop', message: { content: 'Réponse finale.' } }] };
const LENGTH_AVEC_CONTENU = { choices: [{ finish_reason: 'length', message: { content: 'Réponse tronquée mais présente.' } }] };

const SCENARIOS = [
  { nom: 'tronqué puis contenu',
    maxTok: 320, reponses: [TRONQUE, NORMAL],
    attend: { appels: [320, 4000], texte: 'Réponse finale.' } },
  { nom: 'réponse normale (aucune reprise)',
    maxTok: 320, reponses: [NORMAL],
    attend: { appels: [320], texte: 'Réponse finale.' } },
  { nom: 'finish_reason=length MAIS contenu présent (aucune reprise)',
    maxTok: 320, reponses: [LENGTH_AVEC_CONTENU],
    attend: { appels: [320], texte: 'Réponse tronquée mais présente.' } },
  { nom: 'tronqué sans reasoning_content (signature finish_reason seule)',
    maxTok: 320, reponses: [TRONQUE_SANS_RAISON, NORMAL],
    attend: { appels: [320, 4000], texte: 'Réponse finale.' } },
  { nom: 'vide + reasoning_content avec finish_reason=stop',
    maxTok: 320, reponses: [VIDE_RAISON_STOP, NORMAL],
    attend: { appels: [320, 4000], texte: 'Réponse finale.' } },
  { nom: 'tronqué deux fois (on ne retente qu\'UNE fois)',
    maxTok: 320, reponses: [TRONQUE, TRONQUE],
    attend: { appels: [320, 4000], texte: '' } },
  { nom: 'SONDE à 16 jetons (jamais de reprise)',
    maxTok: 16, reponses: [TRONQUE],
    attend: { appels: [16], texte: '' } },
  { nom: 'budget 1500 -> reprise à 4000 (plancher)',
    maxTok: 1500, reponses: [TRONQUE, NORMAL],
    attend: { appels: [1500, 4000], texte: 'Réponse finale.' } },
  { nom: 'budget 3000 -> reprise à 6000 (doublement)',
    maxTok: 3000, reponses: [TRONQUE, NORMAL],
    attend: { appels: [3000, 6000], texte: 'Réponse finale.' } }
];

/* Flux SSE : une ligne `data:` par événement, puis [DONE]. */
function sse(events) {
  return events.map(e => 'data: ' + JSON.stringify(e) + '\n\n').join('') + 'data: [DONE]\n\n';
}
const FLUX_VIDE = sse([
  { choices: [{ delta: { reasoning_content: 'je réfléchis…' }, finish_reason: null }] },
  { choices: [{ delta: {}, finish_reason: 'length' }] }
]);
const FLUX_CONTENU = sse([
  { choices: [{ delta: { content: 'Réponse ' }, finish_reason: null }] },
  { choices: [{ delta: { content: 'finale.' }, finish_reason: 'stop' }] }
]);

const FLUX = [
  { nom: 'flux tronqué puis contenu',
    maxTok: 700, reponses: [FLUX_VIDE, FLUX_CONTENU],
    attend: { appels: [700, 4000], texte: 'Réponse finale.' } },
  { nom: 'flux normal (aucune reprise)',
    maxTok: 700, reponses: [FLUX_CONTENU],
    attend: { appels: [700], texte: 'Réponse finale.' } }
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

  await page.waitForFunction(() => typeof callLLM === 'function' && typeof callLLMStream === 'function',
    null, { timeout: 60000 }).catch(() => {});

  const dispo = await page.evaluate(() => ({
    callLLM: typeof callLLM,
    stream: typeof callLLMStream,
    budget: typeof _theoBudgetReessai,
    tronque: typeof _theoReponseTronquee
  }));
  ok('les points d\'entrée existent', dispo.callLLM === 'function' && dispo.stream === 'function', JSON.stringify(dispo));
  if (dispo.callLLM !== 'function' || dispo.stream !== 'function') {
    console.log('\nBANC V730 : sonde invalide — prémisse manquante, on refuse de conclure.');
    await browser.close(); process.exit(2);
  }
  ok('le garde-fou v730 est en place (contrôle négatif : absent avant)',
     dispo.budget === 'function' && dispo.tronque === 'function', JSON.stringify(dispo));

  /* ── 1. chemin NON-streaming ── */
  for (const sc of SCENARIOS) {
    const r = await page.evaluate(async ({ reponses, maxTok }) => {
      const appels = [];
      const file = reponses.slice();
      window.fetch = async function (url, init) {
        let corps = {};
        try { corps = JSON.parse(init.body); } catch (e) {}
        appels.push(corps.max_tokens);
        const p = file.length ? file.shift() : { choices: [{ finish_reason: 'stop', message: { content: '' } }] };
        return { status: 200, ok: true, headers: { get: () => null }, text: async () => JSON.stringify(p) };
      };
      const cfg = { model: 'banc', endpoint: 'https://exemple.test/v1/chat/completions',
                    apiKey: 'sk-banc', format: 'chat-completions' };
      const texte = await callLLM(cfg, [{ role: 'user', content: 'question' }], { max_tokens: maxTok });
      return { appels, texte };
    }, { reponses: sc.reponses, maxTok: sc.maxTok });

    ok(sc.nom + ' — budgets réellement envoyés',
       JSON.stringify(r.appels) === JSON.stringify(sc.attend.appels),
       'reçu=' + JSON.stringify(r.appels) + ' attendu=' + JSON.stringify(sc.attend.appels));
    ok(sc.nom + ' — texte obtenu', r.texte === sc.attend.texte,
       'reçu=' + JSON.stringify(r.texte) + ' attendu=' + JSON.stringify(sc.attend.texte));
  }

  /* ── 2. chemin STREAMING ── */
  for (const sc of FLUX) {
    const r = await page.evaluate(async ({ reponses, maxTok }) => {
      const appels = [];
      const file = reponses.slice();
      window.fetch = async function (url, init) {
        let corps = {};
        try { corps = JSON.parse(init.body); } catch (e) {}
        appels.push(corps.max_tokens);
        const brut = file.length ? file.shift() : 'data: [DONE]\n\n';
        const octets = new TextEncoder().encode(brut);
        let i = 0;
        return {
          status: 200, ok: true, headers: { get: () => null },
          body: { getReader: () => ({ read: async () => {
            if (i >= octets.length) return { done: true, value: undefined };
            const v = octets.slice(i); i = octets.length; return { done: false, value: v };
          } }) }
        };
      };
      const cfg = { model: 'banc', endpoint: 'https://exemple.test/v1/chat/completions',
                    apiKey: 'sk-banc', format: 'chat-completions' };
      const morceaux = [];
      const texte = await callLLMStream(cfg, [{ role: 'user', content: 'question' }],
        { max_tokens: maxTok }, (delta, full) => morceaux.push(delta));
      return { appels, texte, morceaux: morceaux.length };
    }, { reponses: sc.reponses, maxTok: sc.maxTok });

    ok(sc.nom + ' — budgets réellement envoyés',
       JSON.stringify(r.appels) === JSON.stringify(sc.attend.appels),
       'reçu=' + JSON.stringify(r.appels) + ' attendu=' + JSON.stringify(sc.attend.appels));
    ok(sc.nom + ' — texte obtenu', r.texte === sc.attend.texte,
       'reçu=' + JSON.stringify(r.texte) + ' attendu=' + JSON.stringify(sc.attend.texte));
    ok(sc.nom + ' — aucun morceau émis en double',
       r.morceaux <= 2, 'morceaux=' + r.morceaux);
  }

  ok('aucune erreur JavaScript', erreurs.length === 0, erreurs.slice(0, 3).join(' | '));
  console.log('\nBANC V730 : ' + ok_n + ' OK / ' + ko_n + ' ECHEC');
  await browser.close();
  process.exit(ko_n ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
