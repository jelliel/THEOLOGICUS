/* v712 — AUTO TUNE + RELAIS CONDITIONNEL.
   Contrôle négatif : build pré-v712 → module absent.
   Vérifie : 6 contextes, bornes, override appelant, top_p réellement transmis,
   garde-fou de réponse faible, relais UNIQUE, aucun bouton dans .header-controls.
   Tout est testé via les fonctions pures exposées : aucun réseau dans le banc. */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const RACINE = path.resolve(process.env.BENCH_ROOT || path.resolve(__dirname, '../../..'));
const HTML_FICHIER = path.join(RACINE, 'THEOLOGICUS.html');
const HTML = 'file:///' + HTML_FICHIER.replace(/\\/g, '/');
let ok_n = 0, ko_n = 0;
function ok(nom, cond, detail) {
  if (cond) { ok_n++; console.log('[OK]    ' + nom + (detail ? '  -- ' + detail : '')); }
  else { ko_n++; console.log('[ECHEC] ' + nom + (detail ? '  -- ' + detail : '')); }
}
(async () => {
  /* La transmission de top_p est une modification de source, pas une option
     de module : on l'exige dans les DEUX chemins (callLLM et callLLMStream). */
  const src = fs.readFileSync(HTML_FICHIER, 'utf8');
  const nTopP = (src.match(/top_p:\s*\(opts && opts\.top_p !== undefined\) \? opts\.top_p : 0\.95/g) || []).length;
  ok('top_p transmis dans les deux chemins LLM', nTopP === 2, 'occurrences=' + nTopP);

  const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const erreurs = [];
  page.on('pageerror', e => erreurs.push(String(e.message)));
  await page.addInitScript(() => {
    try { localStorage.setItem('theologicus_wizard_skipped', '1'); } catch (e) {}
    const vrai = window.fetch.bind(window);
    window.__v712FetchAppels = [];
    window.__v712FortDesLeDebut = false;
    window.fetch = function (url, init) {
      const u = String(url == null ? '' : url);
      if (u.indexOf('/chat/completions') === -1) return vrai(url, init);
      let corps = {};
      try { corps = JSON.parse((init && init.body) || '{}'); } catch (e) {}
      const n = window.__v712FetchAppels.length;
      window.__v712FetchAppels.push(corps);
      const faible = 'Je suis désolé, je ne peux pas aider. '.repeat(5);
      const fort = 'Voici une réponse détaillée et sourced. '.repeat(8) + ' shamela.ws/book/22665/46';
      const texte = (window.__v712FortDesLeDebut || n > 0) ? fort : faible;
      return Promise.resolve(new Response(JSON.stringify({
        choices: [{ message: { content: texte } }], usage: {}
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    };
  });
  await page.goto(HTML, { waitUntil: 'domcontentloaded', timeout: 180000 });
  let charge = false;
  try { await page.waitForFunction(() => !!window.__v712AutoTune, null, { timeout: 60000 }); charge = true; } catch (e) {}
  ok('module v712 chargé (contrôle négatif : absent avant v712)', charge);
  if (!charge) {
    console.log('\nBANC V712 : ' + ok_n + ' OK / ' + ko_n + ' ECHEC');
    await browser.close(); process.exit(1);
  }
  await page.waitForTimeout(900);

  const exemples = {
    exegese: "Interprète ce passage de l'évangile et le commentaire des Pères.",
    citation: 'Donne une citation de Shamela avec la référence du hadith.',
    analytique: 'Analyse et compare les arguments, la structure logique et la preuve.',
    traduction: "Traduis ce verset en français depuis l'arabe.",
    pastoral: 'Donne un conseil pastoral et une prière de consolation pour cette famille triste.',
    creatif: 'Écris une histoire avec un personnage et une métaphore.'
  };
  const resultats = await page.evaluate((ex) => {
    const A = window.__v712AutoTune;
    A.resetStats();
    const sortie = {};
    Object.keys(ex).forEach(function (cle) {
      const msg = [{ role: 'user', content: ex[cle] }];
      sortie[cle] = { classe: A.classer(ex[cle]), p: A.appliquer(msg, {}) };
    });
    const msg = [{ role: 'user', content: ex.exegese }];
    sortie.override = A.appliquer(msg, { temperature: 0.99, top_p: 0.11, max_tokens: 7 });
    sortie.stats = A.stats();
    return sortie;
  }, exemples);

  let classesOK = true;
  Object.keys(exemples).forEach(function (cle) {
    const r = resultats[cle];
    if (!r || r.classe !== cle || r.p.__v712Contexte !== cle) {
      classesOK = false;
      console.log('    classe ' + cle + ' -> ' + (r && r.classe));
    }
  });
  ok('six contextes théologiques classés correctement', classesOK,
     Object.keys(exemples).map(function (c) { return c + ':' + (resultats[c] || {}).classe; }).join(' '));

  const bornes = await page.evaluate((exs) => {
    const A = window.__v712AutoTune, out = {};
    Object.keys(exs).forEach(function (cle) {
      const p = A.params[cle];
      const r = A.appliquer([{ role: 'user', content: exs[cle] }], {});
      out[cle] = r.temperature === p.temperature && r.top_p === p.top_p && r.max_tokens === p.max_tokens;
    });
    return out;
  }, exemples);
  ok('bornes temperature / top_p / max_tokens respectées',
     Object.keys(bornes).every(function (c) { return bornes[c]; }), JSON.stringify(bornes));

  ok('override explicite de l’appelant préservé',
     resultats.override.temperature === 0.99 && resultats.override.top_p === 0.11 &&
     resultats.override.max_tokens === 7 && resultats.override.__v712Contexte === 'exegese',
     JSON.stringify({ t: resultats.override.temperature, p: resultats.override.top_p, m: resultats.override.max_tokens }));

  const gate = await page.evaluate(() => {
    const A = window.__v712AutoTune;
    const long = 'X'.repeat(120);
    const refuse = "Je suis désolé, je ne peux pas répondre à cette question. ".repeat(4);
    const refuseAvecRef = refuse + ' Voir Shamela book/22665/46.';
    return {
      courte: A.faible('trop court'),
      vide: A.faible(''),
      refus: A.faible(refuse),
      solide: A.faible(long + ' Voir la source shamela.ws/book/22665/46.'),
      refusCite: A.faible(refuseAvecRef)
    };
  });
  ok('garde-fou : vide / court / refus sans source = faible',
     gate.courte && gate.vide && gate.refus, JSON.stringify(gate));
  ok('garde-fou : réponse longue sourcée ou citée = utilisable',
     !gate.solide && !gate.refusCite, JSON.stringify(gate));

  const relais = await page.evaluate(async () => {
    const A = window.__v712AutoTune;
    const faible = 'Je suis désolé, je ne peux pas aider. '.repeat(5);
    const fort = 'Voici une réponse détaillée et sourced. '.repeat(8) + ' shamela.ws/book/22665/46';
    A.resetStats();
    let appels = 0;
    const call = async function () { appels++; return appels === 1 ? faible : fort; };
    const r1 = await A.decisive(call, [{ model: 'a' }, { model: 'b' }], [], {}, null);
    const s1 = A.stats();
    const appelsPremier = appels;
    A.resetStats();
    appels = 0;
    const call2 = async function () { appels++; return fort; };
    const r2 = await A.decisive(call2, [{ model: 'a' }, { model: 'b' }], [], {}, null);
    const s2 = A.stats();
    return { r1: r1, s1: s1, appels1: appelsPremier, r2: r2, s2: s2, appels2: appels };
  });
  ok('relais unique si première réponse faible',
     relais.r1.tentatives === 2 && relais.r1.relais === true && relais.r1.faible === false &&
     relais.appels1 === 2 && relais.s1.relaisOK === 1, JSON.stringify(relais));
  ok('aucun relais si première réponse utilisable',
     relais.r2.tentatives === 1 && relais.r2.relais === false && relais.appels2 === 1 &&
     relais.s2.relaisOK === 0, JSON.stringify({ r2: relais.r2, appels2: relais.appels2 }));

  /* Intégration réelle : le wrapper callLLM doit envoyer top_p accordé et
     ne faire un second appel QUE quand la première réponse est faible. */
  const integration = await page.evaluate(async () => {
    const cfg = { endpoint: 'http://127.0.0.1:1/v1/chat/completions', model: 'a',
      apiKey: 'x', format: 'chat-completions', providerId: 'test-a' };
    const msg = [{ role: 'user', content: "Interprète ce passage de l'évangile." }];
    window.__v712Relay.configs = [{ endpoint: 'http://127.0.0.1:2/v1/chat/completions',
      model: 'b', apiKey: 'y', format: 'chat-completions', providerId: 'test-b' }];
    window.__v712FetchAppels.length = 0;
    window.__v712FortDesLeDebut = false;
    const r1 = await window.callLLM(cfg, msg, { relay: true });
    const appels1 = window.__v712FetchAppels.slice();
    window.__v712FetchAppels.length = 0;
    window.__v712FortDesLeDebut = true;
    const r2 = await window.callLLM(cfg, msg, { relay: true });
    const appels2 = window.__v712FetchAppels.slice();
    window.__v712FetchAppels.length = 0;
    window.__v712FortDesLeDebut = false;
    const r3 = await window.callLLM(cfg, msg, {});
    const appels3 = window.__v712FetchAppels.slice();
    window.__v712Relay.configs = null;
    window.__v712FetchAppels.length = 0;
    return { r1: r1.slice(0, 40), r2: r2.slice(0, 40), r3: r3.slice(0, 40),
      n1: appels1.length, n2: appels2.length, n3: appels3.length,
      t1: appels1[0] && appels1[0].temperature, p1: appels1[0] && appels1[0].top_p,
      m1: appels1[0] && appels1[0].max_tokens };
  });
  ok('wrapper callLLM : paramètres accordés envoyés au fournisseur',
     integration.n1 === 2 && integration.t1 === 0.25 && integration.p1 === 0.90 &&
     integration.m1 === 1800,
     JSON.stringify({ n1: integration.n1, t1: integration.t1, p1: integration.p1, m1: integration.m1 }));
  ok('wrapper callLLM : relais seulement si réponse faible ET demandé',
     /détaillée/.test(integration.r1) && integration.n2 === 1 && /détaillée/.test(integration.r2) &&
     integration.n3 === 1 && /désolé/.test(integration.r3),
     JSON.stringify({ r1: integration.r1, n2: integration.n2, n3: integration.n3, r3: integration.r3 }));

  const wrapping = await page.evaluate(() => ({
    stream: !!(window.callLLMStream && window.callLLMStream.__v712),
    simple: !!(window.callLLM && window.callLLM.__v712),
    header: document.querySelectorAll('.header-controls [id^="v712"]').length,
    active: !!(window.__v712Relay && window.__v712Relay.enabled !== false)
  }));
  ok('callLLM et callLLMStream enveloppés sans toucher au header',
     wrapping.stream && wrapping.simple && wrapping.header === 0 && wrapping.active, JSON.stringify(wrapping));
  ok('aucune erreur JavaScript', erreurs.length === 0, erreurs.slice(0, 3).join(' | '));

  console.log('\nBANC V712 : ' + ok_n + ' OK / ' + ko_n + ' ECHEC');
  await browser.close();
  process.exit(ko_n ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
