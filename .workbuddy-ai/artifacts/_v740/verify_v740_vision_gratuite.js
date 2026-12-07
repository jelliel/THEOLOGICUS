/* v740 — VISION GRATUITE SUR MISTRAL SMALL (cle free-tier de l'utilisateur).

   Mesure faite avec la cle locale de l'utilisateur (jamais affichee) :
     GET /v1/models -> 200, 51 modeles ; mistral-small-latest et
     mistral-small-2603 accessibles ; mistral-large-2512, mistral-medium-2508,
     mistral-small-2506 et pixtral-large-2411 ABSENTS (payants).
   POST /chat/completions -> 429 « Rate limit exceeded » (quota du moment),
   donc ce banc n'appelle PAS le reseau : il instrumente callLLMStream.

   Change teste : le drapeau `vision` des modeles INTEGRES est consulte
   (avant : seul le nom `pixtral` ou un modele personnalise coche declenchait
   l'image). `mistral-small-2603` (Nova, gratuit ici) porte vision:true.

   CONTROLE NEGATIF : sur v739b, le bloc image n'est pas construit -> echec.
   BENCH_HTML=<chemin v739b> node verify_v740_vision_gratuite.js
*/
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
const DATA = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

(async () => {
  const browser = await H.launchBrowser();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const erreurs = [];
  page.on('pageerror', e => erreurs.push(String(e.message)));
  await page.addInitScript(() => {
    try {
      localStorage.setItem('theologicus_wizard_skipped','1');
      localStorage.setItem('theo_sync_on_v1','0');
      localStorage.setItem('mistral_api_key','fake-key-banc');
      localStorage.setItem('key_mistral','fake-key-banc');
    } catch(e) {}
  });
  await page.goto(HTML, { waitUntil:'domcontentloaded', timeout:180000 });
  await H.adminLogin(page);
  await page.reload({ waitUntil:'domcontentloaded', timeout:180000 });
  await page.waitForTimeout(1200);

  /* Instrumentation SANS reseau : on capture les messages confies au flux. */
  await page.evaluate(() => {
    window.__v740Caps = [];
    var cap = function (cfg, messages) {
      window.__v740Caps.push({ modele: cfg && cfg.model, messages: messages });
      return Promise.resolve('OK');
    };
    window.callLLMStream = cap;
    window.callLLM = cap;
  });

  const envoi = async (modele, avecImage) => {
    await page.evaluate(({ modele, avecImage, DATA }) => {
      window.__v740Caps = [];
      state.model = modele;
      state.apiKey = 'fake-key-banc';
      state.keys = state.keys || {}; state.keys.mistral = 'fake-key-banc';
      state.messages = [];
      state.attachedFile = avecImage
        ? { type:'image', name:'test.png', mimeType:'image/png', size:100, text:'un extrait de test', data:DATA }
        : null;
      if (typeof updateFilePreview === 'function') updateFilePreview();
      /* Le badge est mesure AVANT l'envoi : le chemin multimodal remet
         state.attachedFile a null en fin de sendMessage. */
      window.__v740Badge = Array.from(document.querySelectorAll('.file-ingest-badge'))
        .some(function (e) { return /vision/i.test(e.textContent); });
      const zone = document.getElementById('user-input');
      if (zone) zone.value = 'Décris cette image';
      window.sendMessage('Décris cette image');
    }, { modele, avecImage, DATA });
    await page.waitForFunction(() => (window.__v740Caps || []).length > 0,
      null, { timeout:15000 }).catch(()=>{});
    return page.evaluate(() => {
      const caps = window.__v740Caps || [];
      const images = [];
      caps.forEach(c => (c.messages || []).forEach(m => {
        if (m.role === 'user' && Array.isArray(m.content)) m.content.forEach(p => {
          if (p && p.type === 'image_url') images.push(String(p.image_url).slice(0, 40));
        });
      }));
      /* Signal canonique : le message utilisateur conserve l'image jointe. */
      const stockee = (state.messages || []).filter(m => m.role === 'user' && m.imageData)
        .map(m => String(m.imageData).slice(0, 40));
      return {
        nbCaps: caps.length,
        modele: caps.length ? caps[0].modele : null,
        nbImages: images.length,
        prefixe: images[0] || null,
        stockee: stockee[0] || null,
        badge: !!window.__v740Badge
      };
    });
  };

  const libre = await envoi('mistral-small-2603', true);
  ok('flux LLM atteint', libre.nbCaps > 0, JSON.stringify(libre));
  ok('message utilisateur conserve l\'image jointe',
     /^data:image\/png;base64,/.test(libre.stockee || ''), libre.stockee || '(aucune)');
  ok('Nova (gratuit) construit bien le bloc image', libre.nbImages >= 1,
     'nb=' + libre.nbImages + ' ' + (libre.prefixe || ''));
  ok('image transmise en data URI PNG',
     /^data:image\/png;base64,/.test(libre.prefixe || ''), libre.prefixe || '(aucune)');
  ok('badge vision affiche sur la piece jointe', libre.badge === true,
     JSON.stringify({ badge: libre.badge }));

  const payant = await envoi('mistral-large-2512', true);
  ok('modele non-vision n\'envoie PAS l\'image', payant.nbImages === 0,
     'nb=' + payant.nbImages);

  ok('aucune erreur JavaScript', erreurs.length === 0, erreurs.slice(0,3).join(' | '));

  console.log('\nBANC V740 : ' + ok_n + '/' + (ok_n + ko_n) + (ko_n ? ' — ECHEC' : ' — OK'));
  await browser.close();
  process.exit(ko_n ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
