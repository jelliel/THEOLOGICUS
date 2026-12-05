/* v714 — FICHE DE DICTIONNAIRE AU MOT.
   Contrôle négatif : build pré-v714 → module absent, aucun bouton 🧠.
   Vérifie : local d'abord, IA en repli, cache, fiche flottante,
   clic simple, double-clic, bulle de sélection, aucun ajout au header. */
const path = require('path');
const { chromium } = require('playwright');
const RACINE = path.resolve(process.env.BENCH_ROOT || path.resolve(__dirname, '../../..'));
const HTML = 'file:///' + path.join(RACINE, 'THEOLOGICUS.html').replace(/\\/g, '/');
let ok_n = 0, ko_n = 0;
function ok(nom, cond, detail) {
  if (cond) { ok_n++; console.log('[OK]    ' + nom + (detail ? '  -- ' + detail : '')); }
  else { ko_n++; console.log('[ECHEC] ' + nom + (detail ? '  -- ' + detail : '')); }
}
(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const erreurs = [];
  page.on('pageerror', e => erreurs.push(String(e.message)));
  await page.addInitScript(() => {
    try {
      localStorage.setItem('theologicus_wizard_skipped', '1');
      localStorage.setItem('theo_v713_dict', JSON.stringify({
        'ar|اختبار714': { source: 'ia', racine: 'خ ت ب', sens: [{ fr: 'test local arabe' }] }
      }));
    } catch (e) {}
  });
  await page.goto(HTML, { waitUntil: 'domcontentloaded', timeout: 180000 });
  let charge = false;
  try { await page.waitForFunction(() => !!window.__v714Dict, null, { timeout: 60000 }); charge = true; } catch (e) {}
  ok('module v714 chargé (contrôle négatif : absent avant v714)', charge);
  if (!charge) {
    console.log('\nBANC V714 : ' + ok_n + ' OK / ' + ko_n + ' ECHEC');
    await browser.close(); process.exit(1);
  }
  await page.waitForTimeout(900);

  const bulle = await page.evaluate(() => {
    if (window.__atcBubble && window.__atcBubble.ensure) window.__atcBubble.ensure();
    const b = document.getElementById('atc-bubble');
    return { bouton: !!(b && b.querySelector('[data-act="dict"]')),
      header: document.querySelectorAll('.header-controls [id^="v714"]').length };
  });
  ok('bouton 🧠 dans la bulle existante, rien dans le header',
     bulle.bouton && bulle.header === 0, JSON.stringify(bulle));

  const local = await page.evaluate(async () => {
    const D = window.__v714Dict;
    const g = window.__theoLexEntry ? window.__theoLexEntry('Tawhid') : null;
    const ar = await D.entry('اختبار714');
    return { g: g, ar: ar };
  });
  ok('glossaire théologique local réutilisé',
     !!local.g && local.g.source === 'local' && /unicité/i.test(local.g.definition),
     JSON.stringify(local.g).slice(0, 160));
  ok('cache arabe v713 utilisé avant toute IA',
     local.ar.source === 'local-arabe' && /test local arabe/.test(local.ar.definition),
     JSON.stringify(local.ar));

  const motIA = 'xyzzy714-' + Date.now();
  const ia = await page.evaluate(async (motIA) => {
    const D = window.__v714Dict;
    try {
      state.keys = state.keys || {}; state.keys.mistral = 'sk-test'; state.apiKey = 'sk-test';
      state.model = (typeof MODELS !== 'undefined' && MODELS[0]) ? MODELS[0].id : 'mistral-small-latest';
    } catch (e) {}
    const vrai = window.callLLM;
    let appels = 0;
    window.callLLM = async function () {
      appels++;
      return JSON.stringify({ langue: 'latin', forme: motIA, translitteration: 'iksizzî',
        definition: 'mot de test sans source locale', etymologie: 'du latin fictif',
        racine: '—', usage: 'banc uniquement', references: 'aucune' });
    };
    const a = await D.entry(motIA);
    const n1 = appels;
    const b = await D.entry(motIA);
    window.callLLM = vrai;
    return { a: a, b: b, n1: n1, n2: appels };
  }, motIA);
  ok('IA en repli : JSON structuré complet',
     ia.a.source === 'ia' && ia.a.langue === 'latin' && /latin fictif/.test(ia.a.etymologie) &&
     !!ia.a.definition && !!ia.a.usage, JSON.stringify(ia.a).slice(0, 600));
  ok('deuxième consultation servie par le cache (0 appel IA)',
     ia.b.source === 'cache' && ia.n1 === 1 && ia.n2 === 1, JSON.stringify({ n1: ia.n1, n2: ia.n2, source: ia.b.source }));

  const fiche = await page.evaluate(async () => {
    const D = window.__v714Dict;
    D.close();
    await D.open('Tawhid', { left: 140, top: 120 });
    const c = document.getElementById('v714-card');
    return { on: c.classList.contains('on'), mot: c.dataset.mot,
      texte: c.textContent.slice(0, 200), left: c.style.left, top: c.style.top };
  });
  ok('fiche flottante ouverte près du mot avec définition',
     fiche.on && fiche.mot === 'Tawhid' && /unicité/i.test(fiche.texte) && !!fiche.left,
     JSON.stringify(fiche).slice(0, 200));

  const fermeture = await page.evaluate(async () => {
    const D = window.__v714Dict;
    D.close();
    await D.open('Tawhid', { left: 140, top: 120 });
    const c = document.getElementById('v714-card');
    c.querySelector('[data-act="close"]').click();
    const parBouton = !c.classList.contains('on');
    await D.open('Tawhid', { left: 140, top: 120 });
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 5, clientY: 5 }));
    const parDehors = !c.classList.contains('on') && window.__v714IgnoreClick === true;
    D.close();
    return { parBouton: parBouton, parDehors: parDehors };
  });
  ok('fermeture par ✕ et par clic hors fiche',
     fermeture.parBouton && fermeture.parDehors, JSON.stringify(fermeture));

  const lisibilite = await page.evaluate(async () => {
    const D = window.__v714Dict;
    D.close();
    await D.open('Tawhid', { left: 140, top: 120 });
    const c = document.getElementById('v714-card');
    const cs = getComputedStyle(c);
    return { bg: cs.backgroundColor, color: cs.color };
  });
  const lum = (rgb) => {
    const v = String(rgb).match(/[\d.]+/g);
    if (!v || v.length < 3) return null;
    const f = [0,1,2].map(i => {
      const x = parseFloat(v[i]) / 255;
      return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
  };
  const l1 = lum(lisibilite.color), l2 = lum(lisibilite.bg);
  const contraste = (l1 != null && l2 != null) ? (Math.max(l1,l2) + 0.05) / (Math.min(l1,l2) + 0.05) : 0;
  ok('contraste de la fiche >= 4.5:1', contraste >= 4.5,
     JSON.stringify(lisibilite) + ' ratio=' + contraste.toFixed(2));

  const drag = await page.evaluate(async () => {
    const D = window.__v714Dict;
    D.close();
    await D.open('Tawhid', { left: 140, top: 120 });
    const c = document.getElementById('v714-card');
    const avant = parseFloat(c.style.left);
    const tete = c.querySelector('.v714-head');
    tete.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 200, clientY: 150, pointerId: 1 }));
    c.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 280, clientY: 200, pointerId: 1 }));
    c.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 280, clientY: 200, pointerId: 1 }));
    let pos = null; try { pos = JSON.parse(localStorage.getItem('theo_v714_pos') || 'null'); } catch (e) {}
    return { avant: avant, apres: parseFloat(c.style.left), pos: pos };
  });
  ok('déplacement par la barre et position mémorisée',
     Math.abs(drag.apres - drag.avant) >= 20 && drag.pos && typeof drag.pos.x === 'number',
     JSON.stringify(drag));

  await page.waitForTimeout(700);
  /* v716 — préchargement au survol : la définition doit être en cache
     AVANT le clic, et l'appel IA doit rester unique et borné. */
  const motRapide = 'rapide716' + Date.now();
  await page.evaluate((m) => {
    const D = window.__v714Dict;
    D.close();
    try {
      state.keys = state.keys || {}; state.keys.mistral = 'sk-test'; state.apiKey = 'sk-test';
      state.model = (typeof MODELS !== 'undefined' && MODELS[0]) ? MODELS[0].id : 'mistral-small-latest';
    } catch (e) {}
    window.__v714VraiLLM = window.callLLM;
    window.__v714Appels = [];
    window.callLLM = async function (cfg, msgs, opts) {
      window.__v714Appels.push(opts);
      await new Promise(r => setTimeout(r, 120));
      return JSON.stringify({ langue: 'latin', forme: m, definition: 'définition préchargée',
        etymologie: 'lat. rapidus', racine: '—', usage: 'banc', references: '—' });
    };
    const p = document.createElement('div');
    p.id = 'v714-fast'; p.textContent = m;
    p.style.cssText = 'position:fixed;left:100px;top:260px;padding:6px;z-index:1';
    document.body.appendChild(p);
    p.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  }, motRapide);
  await page.waitForTimeout(450);
  const avantClic = await page.evaluate((m) => ({
    appels: window.__v714Appels.length,
    cache: !!window.__v714Dict.cache()[m.toLowerCase()],
    opts: window.__v714Appels[0] || null,
    keys: Object.keys(window.__v714Dict.cache()).slice(-5),
    enCours: (window.__v714Dict.enCours ? window.__v714Dict.enCours() : -1)
  }), motRapide);
  const t0 = Date.now();
  await page.evaluate((m) => {
    const p = document.getElementById('v714-fast');
    p.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, button: 0, clientX: 108, clientY: 268 }));
  }, motRapide);
  await page.waitForTimeout(90);
  const apresClic = await page.evaluate((m) => {
    const c = document.getElementById('v714-card');
    const r = { mot: c.dataset.mot, on: c.classList.contains('on'),
      source: (c.textContent.match(/local-arabe|local|cache|ia/) || [''])[0],
      appels: window.__v714Appels.length };
    window.callLLM = window.__v714VraiLLM;
    return r;
  }, motRapide);
  const duree = Date.now() - t0;
  ok('survol précharge la définition avant le clic',
     avantClic.appels === 1 && avantClic.cache === true, JSON.stringify(avantClic));
  ok('appel IA borné (temperature 0.1, max_tokens 320)',
     !!avantClic.opts && avantClic.opts.temperature === 0.1 && avantClic.opts.max_tokens === 320,
     JSON.stringify(avantClic.opts));
  ok('double-clic servi par le cache sans second appel, en < 300 ms',
     apresClic.on && apresClic.mot === motRapide && apresClic.source === 'cache' &&
     apresClic.appels === 1 && duree < 300,
     JSON.stringify(apresClic) + ' duree=' + duree + 'ms');

  await page.waitForTimeout(700);
  await page.evaluate(() => {
    document.getElementById('v714-card').classList.remove('on');
    const p = document.createElement('div');
    p.id = 'v714-probe';
    p.textContent = 'Kenosis';
    p.style.cssText = 'position:fixed;left:100px;top:200px;padding:6px;z-index:1';
    document.body.appendChild(p);
  });
  await page.evaluate(() => {
    const p = document.getElementById('v714-probe');
    p.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0, clientX: 108, clientY: 208 }));
  });
  await page.waitForTimeout(250);
  const clic = await page.evaluate(() => {
    const c = document.getElementById('v714-card');
    return { mot: c.dataset.mot, on: c.classList.contains('on') };
  });
  ok('clic simple ne ouvre plus la fiche (anti ARCHIVES)',
     !clic.on || clic.mot !== 'Kenosis', JSON.stringify(clic));

  await page.evaluate(() => { document.getElementById('v714-card').classList.remove('on'); });
  await page.evaluate(() => {
    const p = document.getElementById('v714-probe');
    p.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, button: 0, clientX: 108, clientY: 208 }));
  });
  await page.waitForTimeout(250);
  const dbl = await page.evaluate(() => {
    const c = document.getElementById('v714-card');
    return { mot: c.dataset.mot, on: c.classList.contains('on') };
  });
  ok('double-clic ouvre aussi la fiche', dbl.on && dbl.mot === 'Kenosis', JSON.stringify(dbl));

  /* Régression CI : survol sans modèle IA configuré ne doit PAS produire
     de rejet non géré (promesse dérivée de finally). */
  await page.evaluate(() => {
    try { state.keys = {}; state.apiKey = ''; } catch (e) {}
    const p = document.createElement('div');
    p.id = 'v714-nomodel'; p.textContent = 'inconnu716' + Date.now();
    p.style.cssText = 'position:fixed;left:100px;top:300px;padding:6px;z-index:1';
    document.body.appendChild(p);
    p.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  });
  await page.waitForTimeout(600);

  ok('aucune erreur JavaScript', erreurs.length === 0, erreurs.slice(0, 3).join(' | '));
  console.log('\nBANC V714 : ' + ok_n + ' OK / ' + ko_n + ' ECHEC');
  await browser.close();
  process.exit(ko_n ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
