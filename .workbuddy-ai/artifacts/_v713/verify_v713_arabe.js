/* v713 — ONGLET ARABE (traducteur + dictionnaire).
   Contrôle négatif : build pré-v713 → module absent.
   Vérifie : bouton ARCHIVES (jamais header), deux vues, translittération
   embarquée (aucun CDN), pont LibreTranslate + cache TM, repli IA,
   dictionnaire API optionnelle puis IA, aucune erreur JavaScript. */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const RACINE = path.resolve(process.env.BENCH_ROOT || path.resolve(__dirname, '../../..'));
const FICHIER = path.join(RACINE, 'THEOLOGICUS.html');
const HTML = 'file:///' + FICHIER.replace(/\\/g, '/');
let ok_n = 0, ko_n = 0;
function ok(nom, cond, detail) {
  if (cond) { ok_n++; console.log('[OK]    ' + nom + (detail ? '  -- ' + detail : '')); }
  else { ko_n++; console.log('[ECHEC] ' + nom + (detail ? '  -- ' + detail : '')); }
}
(async () => {
  const src = fs.readFileSync(FICHIER, 'utf8');
  ok('aucun CDN harfiyya externe', !/cdn\.jsdelivr\.net\/npm\/harfiyya/.test(src));

  const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const erreurs = [];
  page.on('pageerror', e => erreurs.push(String(e.message)));
  await page.addInitScript(() => { try { localStorage.setItem('theologicus_wizard_skipped', '1'); } catch (e) {} });
  await page.goto(HTML, { waitUntil: 'domcontentloaded', timeout: 180000 });
  let charge = false;
  try { await page.waitForFunction(() => !!window.__v713Arabe, null, { timeout: 60000 }); charge = true; } catch (e) {}
  ok('module v713 chargé (contrôle négatif : absent avant v713)', charge);
  if (!charge) {
    console.log('\nBANC V713 : ' + ok_n + ' OK / ' + ko_n + ' ECHEC');
    await browser.close(); process.exit(1);
  }
  await page.waitForTimeout(900);

  const ui = await page.evaluate(() => {
    const b = document.getElementById('v713-btn');
    document.getElementById('v713-btn').click();
    const m = document.getElementById('v713-modal');
    const r = {
      bouton: !!b, archives: !!(b && b.closest('#archives-panel')),
      header: !!(b && b.closest('.header-controls')), modale: !!m && m.classList.contains('on'),
      onglets: !!(document.getElementById('v713-tab-words') && document.getElementById('v713-tab-dict')),
      champs: !!(document.getElementById('v713-input') && document.getElementById('v713-dict-q'))
    };
    document.getElementById('v713-close').click();
    return r;
  });
  ok('bouton dans ARCHIVES, jamais dans .header-controls',
     ui.bouton && ui.archives && !ui.header, JSON.stringify(ui));
  ok('modale avec deux vues et leurs champs', ui.modale && ui.onglets && ui.champs, JSON.stringify(ui));

  const pur = await page.evaluate(() => {
    const A = window.__v713Arabe;
    return {
      fr: A.translit('شوربة', 'fr'), en: A.translit('شوربة', 'en'),
      mots: A.splitWords('مرحبا، كيف حالك؟'),
      max: A.maxWords
    };
  });
  ok('translittération FR / EN sans réseau',
     pur.fr === 'chourba' && pur.en === 'shurba', JSON.stringify(pur));
  ok('découpage arabe (ponctuation) et borne 30 mots',
     pur.mots.length === 3 && pur.max === 30, JSON.stringify(pur.mots));

  const local = await page.evaluate(async () => {
    const A = window.__v713Arabe;
    window.__theoTM.put('مرحبا713', 'fr', 'Bonjour cache');
    const cache = await A.traduireLocal('مرحبا713', 'fr');
    const vrai = window.fetch.bind(window);
    const lt = window.__LT && window.__LT.resolve;
    window.__LT.resolve = async () => 'http://127.0.0.1:1';
    window.fetch = function (url, init) {
      if (String(url).indexOf('/translate') === -1) return vrai(url, init);
      const corps = JSON.parse((init && init.body) || '{}');
      return Promise.resolve({ ok: true, json: async () => ({ translatedText: 'Paix (' + corps.target + ')' }) });
    };
    let reseau = null;
    try { reseau = await A.traduireLocal('سلام713', 'fr'); }
    catch (e) { reseau = 'ERR ' + e.message; }
    window.fetch = vrai; window.__LT.resolve = lt;
    return { cache: cache, reseau: reseau, tm: window.__theoTM.get('سلام713', 'fr') };
  });
  ok('LibreTranslate : cache __theoTM réutilisé', local.cache === 'Bonjour cache', JSON.stringify(local));
  ok('LibreTranslate : appel /translate puis mémoire partagée',
     local.reseau === 'Paix (fr)' && local.tm === 'Paix (fr)', JSON.stringify(local));

  const ia = await page.evaluate(async () => {
    const A = window.__v713Arabe;
    try {
      state.keys = state.keys || {};
      state.keys.mistral = 'sk-test'; state.apiKey = 'sk-test';
      state.model = (typeof MODELS !== 'undefined' && MODELS[0]) ? MODELS[0].id : 'mistral-small-latest';
    } catch (e) {}
    const vrai = window.callLLM;
    window.callLLM = async function () { return 'Bonjour IA'; };
    let sortie;
    try { sortie = await A.traduireIA('ahlan713', 'fr'); }
    catch (e) { sortie = 'ERR ' + e.message; }
    window.callLLM = vrai;
    return { sortie: sortie, tm: window.__theoTM.get('ahlan713', 'fr') };
  });
  ok('traduction IA via callLLM + même cache de traduction',
     ia.sortie === 'Bonjour IA' && ia.tm === 'Bonjour IA', JSON.stringify(ia));

  const dict = await page.evaluate(async () => {
    const A = window.__v713Arabe;
    try {
      state.keys = state.keys || {};
      state.keys.mistral = 'sk-test'; state.apiKey = 'sk-test';
      state.model = (typeof MODELS !== 'undefined' && MODELS[0]) ? MODELS[0].id : 'mistral-small-latest';
    } catch (e) {}
    const vraiLLM = window.callLLM, vraiFetch = window.fetch;
    window.callLLM = async function () {
      return JSON.stringify({ racine: 'ع ل م', sens: [
        { fr: 'science', pos: 'nom', exemple: 'عِلْم' },
        { fr: 'savoir', pos: 'nom', exemple: 'يَعْلَم' }
      ], note: 'repli IA' });
    };
    let iae;
    try { iae = await A.dictionnaire('اجتهاد713', ''); }
    catch (e) { iae = { err: e.message }; }
    window.callLLM = vraiLLM;
    window.fetch = function (url) {
      if (String(url).indexOf('/lookup') === -1) return vraiFetch(url);
      return Promise.resolve({ ok: true, json: async () => ({ root: 'ك ت ب', entries: [
        { senses: [{ english: 'book', pos: 'n' }] }
      ] }) });
    };
    let apie;
    try { apie = await A.dictionnaire('كتاب713', 'http://127.0.0.1:1'); }
    catch (e) { apie = { err: e.message }; }
    window.fetch = vraiFetch;
    return { iae: iae, apie: apie };
  });
  ok('dictionnaire : repli IA structuré et mis en cache',
     dict.iae.source === 'ia' && dict.iae.sens.length === 2 && dict.iae.racine === 'ع ل م',
     JSON.stringify(dict.iae).slice(0, 160));
  ok('dictionnaire : API optionnelle utilisée si fournie',
     dict.apie.source === 'api' && dict.apie.sens[0].fr === 'book', JSON.stringify(dict.apie));

  ok('aucune erreur JavaScript', erreurs.length === 0, erreurs.slice(0, 3).join(' | '));
  console.log('\nBANC V713 : ' + ok_n + ' OK / ' + ko_n + ' ECHEC');
  await browser.close();
  process.exit(ko_n ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
