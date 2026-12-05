/* v714/v718 — FICHE DE DICTIONNAIRE AU MOT.
   Contrôle négatif : build pré-v714 → module absent, aucun bouton 🧠.
   Ce banc-ci travaille en CONDITIONS RÉELLES : session ouverte (auth), vrai
   message, vrais gestes souris (page.mouse). Les versions précédentes
   n'envoyaient que des `dispatchEvent` synthétiques sur une <div> sonde :
   elles passaient alors que le double-clic ne marchait pas dans l'app.

   v718 vérifie en plus :
   · le double-clic est détecté SANS l'événement `dblclick` (WebView) ;
   · la fiche ne recouvre JAMAIS le mot qu'elle explique ;
   · `motDepuisElement` refuse un élément de plusieurs mots. */
const path = require('path');
const { chromium } = require('playwright');
const RACINE = path.resolve(process.env.BENCH_ROOT || path.resolve(__dirname, '../../..'));
const H = require(path.join(RACINE, 'tools', 'bench_common.js'));
const HTML = 'file:///' + path.join(RACINE, 'THEOLOGICUS.html').replace(/\\/g, '/');
let ok_n = 0, ko_n = 0;
function ok(nom, cond, detail) {
  if (cond) { ok_n++; console.log('[OK]    ' + nom + (detail ? '  -- ' + detail : '')); }
  else { ko_n++; console.log('[ECHEC] ' + nom + (detail ? '  -- ' + detail : '')); }
}

/* Sème un vrai message et renvoie les coordonnées écran d'un mot cible. */
const SEMER = (args) => {
  const ancien = document.getElementById('v718-msg');
  if (ancien) ancien.remove();
  const wrap = document.getElementById('chat-container');
  const d = document.createElement('div');
  d.className = 'message assistant'; d.id = 'v718-msg';
  d.dataset.msgId = String(Date.now());
  const lab = document.createElement('div'); lab.className = 'msg-label'; lab.textContent = '▸ THEOLOGICUS';
  const c = document.createElement('div'); c.className = 'message-content'; c.id = 'mc-' + d.dataset.msgId;
  const p = document.createElement('p'); p.textContent = args.texte;
  c.appendChild(p); d.appendChild(lab); d.appendChild(c); wrap.appendChild(d);
  /* Les messages s'empilent : sans recentrage, la cible finit sous le pli et
     le clic à ces coordonnées ne touche plus le bon mot. */
  try { d.scrollIntoView({ block: 'center' }); } catch (e) {}
  const noeud = p.firstChild;
  const i = args.texte.indexOf(args.mot);
  const r = document.createRange(); r.setStart(noeud, i); r.setEnd(noeud, i + args.mot.length);
  const rb = r.getBoundingClientRect();
  return { x: rb.left + rb.width / 2, y: rb.top + rb.height / 2, mot: r.toString(),
    rect: { l: rb.left, t: rb.top, r: rb.right, b: rb.bottom, w: rb.width, h: rb.height } };
};

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const erreurs = [];
  page.on('pageerror', e => erreurs.push(String(e.message)));
  await page.addInitScript(() => {
    try {
      localStorage.setItem('theologicus_wizard_skipped', '1');
      localStorage.setItem('theo_sync_on_v1', '0');
      localStorage.setItem('theo_v713_dict', JSON.stringify({
        'ar|اختبار714': { source: 'ia', racine: 'خ ت ب', sens: [{ fr: 'test local arabe' }] }
      }));
    } catch (e) {}
  });
  await page.goto(HTML, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await H.adminLogin(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  let charge = false;
  try { await page.waitForFunction(() => !!window.__v714Dict, null, { timeout: 60000 }); charge = true; } catch (e) {}
  ok('module v714 chargé (contrôle négatif : absent avant v714)', charge);
  if (!charge) {
    console.log('\nBANC V714 : ' + ok_n + ' OK / ' + ko_n + ' ECHEC');
    await browser.close(); process.exit(1);
  }
  await page.waitForTimeout(1400);
  const session = await page.evaluate(() => {
    const ov = document.getElementById('auth-overlay');
    return ov ? getComputedStyle(ov).display : 'absente';
  });
  ok('session ouverte : les gestes atteignent vraiment les messages', session === 'none', 'auth=' + session);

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
    await D.open('Tawhid', { left: 140, top: 120, width: 60, height: 18 });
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

  /* ── v718 : le double-clic SANS l'événement `dblclick` ──
     On neutralise `dblclick` en capture sur window : c'est ce que fait un hôte
     qui ne l'émet pas (WebView Android, fenêtres pywebview). Le seul chemin
     restant est la détection manuelle sur `pointerup`. */
  await page.evaluate(() => {
    window.__v714Dict.close();
    window.__stopDb = function (e) { e.stopImmediatePropagation(); };
    window.addEventListener('dblclick', window.__stopDb, true);
  });
  const MOT1 = 'zorglub718';
  const c1 = await page.evaluate(SEMER, { texte: 'Le mot ' + MOT1 + ' ne figure dans aucun glossaire.', mot: MOT1 });
  await page.waitForTimeout(600);
  const t0 = Date.now();
  await page.mouse.dblclick(c1.x, c1.y);
  await page.waitForTimeout(500);
  const dbl = await page.evaluate((c) => {
    const card = document.getElementById('v714-card');
    const rb = card.getBoundingClientRect();
    const recouvre = !(rb.right < c.rect.l || rb.left > c.rect.r || rb.bottom < c.rect.t || rb.top > c.rect.b);
    return { on: card.classList.contains('on'), mot: card.dataset.mot,
      carte: { l: Math.round(rb.left), t: Math.round(rb.top), r: Math.round(rb.right), b: Math.round(rb.bottom) },
      motRect: { l: Math.round(c.rect.l), t: Math.round(c.rect.t), r: Math.round(c.rect.r), b: Math.round(c.rect.b) },
      recouvreLeMot: recouvre,
      texte: card.textContent.slice(0, 90) };
  }, c1);
  ok('double-clic RÉEL ouvre la fiche même sans l\'événement dblclick (v718)',
     dbl.on && dbl.mot.toLowerCase() === MOT1, JSON.stringify(dbl).slice(0, 260) + ' apres=' + (Date.now() - t0) + 'ms');
  ok('la fiche ne recouvre pas le mot qu\'elle explique (v718)',
     dbl.on && dbl.recouvreLeMot === false, JSON.stringify({ carte: dbl.carte, mot: dbl.motRect }));

  /* ── motDepuisElement : refus d'un élément de plusieurs mots ── */
  const multi = await page.evaluate(() => {
    const D = window.__v714Dict;
    const p = document.querySelector('#v718-msg .message-content p');
    const seul = document.createElement('div');
    seul.textContent = 'zorglub718';
    const deux = document.createElement('div');
    deux.textContent = 'Le mot grec';
    return { paragraphe: D.motDepuisElement(p), seul: D.motDepuisElement(seul),
      deuxMots: D.motDepuisElement(deux) };
  });
  ok('motDepuisElement refuse un paragraphe (ne renvoie plus « Le ») (v718)',
     multi.paragraphe === '' && multi.seul === 'zorglub718' && multi.deuxMots === '',
     JSON.stringify(multi));

  /* ── pastille de glossaire : le libellé ne se définit pas, la pastille oui ── */
  await page.evaluate(() => {
    window.__v714Dict.close();
    const old = document.getElementById('v719-lex'); if (old) old.remove();
    const wrap = document.getElementById('chat-container');
    const d = document.createElement('div');
    d.className = 'message assistant'; d.id = 'v719-lex'; d.dataset.msgId = String(Date.now());
    const c = document.createElement('div'); c.className = 'message-content'; c.id = 'mc-' + d.dataset.msgId;
    const p = document.createElement('p'); p.textContent = 'Le mot grec kenosis vient de Philippiens.';
    c.appendChild(p); d.appendChild(c); wrap.appendChild(d);
  });
  await page.waitForTimeout(1400);
  const lex = await page.evaluate(() => {
    const t = document.querySelector('#v719-lex .theo-lex-t');
    const ch = document.querySelector('#v719-lex .theo-lex-chip');
    const r1 = t ? t.getBoundingClientRect() : null;
    const r2 = ch ? ch.getBoundingClientRect() : null;
    return { label: r1 ? { x: r1.left + r1.width / 2, y: r1.top + r1.height / 2 } : null,
             chip: r2 ? { x: r2.left + r2.width / 2, y: r2.top + r2.height / 2 } : null };
  });
  if (lex.label) {
    await page.mouse.dblclick(lex.label.x, lex.label.y);
    await page.waitForTimeout(500);
    const surLabel = await page.evaluate(() => {
      const c = document.getElementById('v714-card');
      return { on: c.classList.contains('on'), mot: c.dataset.mot };
    });
    ok('le libellé « 📚 Lexique : » ne se définit pas (v719)',
       !surLabel.on || !/^lexique$/i.test(String(surLabel.mot || '')), JSON.stringify(surLabel));
  } else {
    ok('le libellé « 📚 Lexique : » ne se définit pas (v719)', false, 'libellé introuvable — prémisse manquante');
  }
  if (lex.chip) {
    await page.evaluate(() => { window.__v714Dict.close(); });
    await page.waitForTimeout(700);
    await page.mouse.dblclick(lex.chip.x, lex.chip.y);
    await page.waitForTimeout(700);
    const surChip = await page.evaluate(() => {
      const c = document.getElementById('v714-card');
      return { on: c.classList.contains('on'), mot: c.dataset.mot };
    });
    ok('la pastille de glossaire ouvre la fiche du terme (v719)',
       surChip.on && /kenosis/i.test(String(surChip.mot || '')), JSON.stringify(surChip));
  } else {
    ok('la pastille de glossaire ouvre la fiche du terme (v719)', false, 'pastille introuvable — prémisse manquante');
  }

  /* ── carte PLEINE (définition longue) près du bas de la fenêtre ──
     La carte est d'abord courte (« ⏳ Fiche… ») puis grandit : sans mesure de
     la hauteur RÉELLE (scrollHeight), elle repassait par-dessus le mot. */
  await page.evaluate(() => {
    window.__v714Dict.close();
    try {
      state.keys = state.keys || {}; state.keys.mistral = 'sk-test'; state.apiKey = 'sk-test';
      state.model = (typeof MODELS !== 'undefined' && MODELS[0]) ? MODELS[0].id : 'mistral-small-latest';
    } catch (e) {}
    window.__v714Long = window.callLLM;
    window.callLLM = async function () {
      await new Promise(r => setTimeout(r, 60));
      return JSON.stringify({ langue: 'français', forme: 'zorglub723',
        definition: 'Définition détaillée du terme, avec ses nuances et son emploi. '.repeat(12),
        etymologie: 'Étymologie longue et documentée du terme. '.repeat(6),
        racine: 'racine fictive', usage: 'usage courant '.repeat(12),
        references: 'références '.repeat(8) });
    };
  });
  await page.waitForTimeout(400);
  const MOT5 = 'zorglub723';
  const c5 = await page.evaluate(SEMER, { texte: 'Le terme ' + MOT5 + ' apparaît ici, près du bas de la fenêtre.', mot: MOT5 });
  await page.waitForTimeout(600);
  await page.mouse.dblclick(c5.x, c5.y);
  await page.waitForTimeout(900);
  const plein = await page.evaluate((c) => {
    const card = document.getElementById('v714-card');
    const rb = card.getBoundingClientRect();
    window.callLLM = window.__v714Long;
    return { on: card.classList.contains('on'), hauteur: Math.round(rb.height),
      recouvre: !(rb.right < c.rect.l || rb.left > c.rect.r || rb.bottom < c.rect.t || rb.top > c.rect.b),
      bas: Math.round(rb.bottom), vue: window.innerHeight,
      carte: { t: Math.round(rb.top), b: Math.round(rb.bottom) },
      mot: { t: Math.round(c.rect.t), b: Math.round(c.rect.b) } };
  }, c5);
  ok('carte PLEINE : ne recouvre pas le mot et tient dans la fenêtre (v718)',
     plein.on && plein.hauteur > 250 && plein.recouvre === false && plein.bas <= plein.vue,
     JSON.stringify(plein));

  /* ── clic simple : jamais d'ouverture (anti ARCHIVES) ── */
  await page.evaluate(() => { window.__v714Dict.close(); });
  await page.waitForTimeout(700);
  const MOT2 = 'zorglub719';
  const c2 = await page.evaluate(SEMER, { texte: 'Un simple clic sur ' + MOT2 + ' ne doit rien ouvrir.', mot: MOT2 });
  await page.waitForTimeout(600);
  await page.mouse.click(c2.x, c2.y);
  await page.waitForTimeout(450);
  const simple = await page.evaluate(() => {
    const card = document.getElementById('v714-card');
    return { on: card.classList.contains('on'), mot: card.dataset.mot };
  });
  ok('clic simple sur un mot n\'ouvre pas la fiche (anti ARCHIVES)',
     !simple.on || simple.mot.toLowerCase() !== MOT2, JSON.stringify(simple));

  /* Deux clics vraiment espacés (> fenêtre de 700 ms) ne forment pas une paire. */
  await page.evaluate(() => { window.__v714Dict.close(); });
  await page.waitForTimeout(300);
  await page.mouse.click(c2.x, c2.y);
  await page.waitForTimeout(1200);
  await page.mouse.click(c2.x, c2.y);
  await page.waitForTimeout(400);
  const lent = await page.evaluate(() => {
    const card = document.getElementById('v714-card');
    return { on: card.classList.contains('on'), mot: card.dataset.mot };
  });
  ok('deux clics espacés de 1200 ms n\'ouvrent pas la fiche',
     !lent.on || lent.mot.toLowerCase() !== MOT2, JSON.stringify(lent));

  /* Double-clic sur un contrôle d'interface : interdit, même en double. */
  const MOT3 = 'zorglub720';
  const c3 = await page.evaluate((m) => {
    const b = document.createElement('button');
    b.id = 'v718-opt'; b.textContent = m;
    b.style.cssText = 'position:fixed;left:120px;top:120px;z-index:5;padding:8px';
    document.body.appendChild(b);
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, MOT3);
  await page.waitForTimeout(600);
  await page.mouse.dblclick(c3.x, c3.y);
  await page.waitForTimeout(400);
  const surBouton = await page.evaluate(() => {
    const card = document.getElementById('v714-card');
    return { on: card.classList.contains('on'), mot: card.dataset.mot };
  });
  ok('double-clic sur un bouton n\'ouvre pas la fiche (zone interdite)',
     !surBouton.on || surBouton.mot.toLowerCase() !== MOT3, JSON.stringify(surBouton));

  /* ═══════════ v721 — LA RÉGRESSION QUI A COÛTÉ TROIS VERSIONS ═══════════
     `[class*="tab"]` correspondait à `.has-table` : toute réponse contenant un
     TABLEAU devenait une zone interdite. Le banc ne semait que des paragraphes,
     donc il ne pouvait pas le voir. On sème maintenant un vrai message à
     tableau, comme l'app les produit. */
  await page.evaluate(() => {
    window.__v714Dict.close();
    const old = document.getElementById('v721-msg'); if (old) old.remove();
    const wrap = document.getElementById('chat-container');
    const d = document.createElement('div');
    d.className = 'message assistant msg-enter has-table';
    d.id = 'v721-msg'; d.dataset.msgId = String(Date.now());
    const c = document.createElement('div'); c.className = 'message-content'; c.id = 'mc-' + d.dataset.msgId;
    c.innerHTML = '<p>Le mot tabellev721 apparaît dans un message qui contient un tableau.</p>'
      + '<table class="md-table"><thead><tr><th>Concile</th><th>Année</th></tr></thead>'
      + '<tbody><tr><td>Nicée</td><td>325</td></tr></tbody></table>';
    d.appendChild(c); wrap.appendChild(d);
  });
  await page.waitForTimeout(900);
  const cTable = await page.evaluate(() => {
    const p = document.querySelector('#v721-msg .message-content p');
    const i = p.textContent.indexOf('tabellev721');
    const r = document.createRange(); r.setStart(p.firstChild, i); r.setEnd(p.firstChild, i + 11);
    const rb = r.getBoundingClientRect();
    const msg = document.getElementById('v721-msg');
    return { x: rb.left + rb.width / 2, y: rb.top + rb.height / 2,
      classe: msg.className, refuséAvant: msg.matches('[class*="tab"]') };
  });
  await page.mouse.dblclick(cTable.x, cTable.y);
  await page.waitForTimeout(600);
  const resTable = await page.evaluate(() => {
    const card = document.getElementById('v714-card');
    return { on: card.classList.contains('on'), mot: card.dataset.mot };
  });
  ok('un message contenant un TABLEAU (.has-table) n\'est plus une zone interdite (v721)',
     cTable.refuséAvant === true && resTable.on && /tabellev721/i.test(String(resTable.mot || '')),
     JSON.stringify({ classe: cTable.classe, refuséParAncienSelecteur: cTable.refuséAvant, resultat: resTable }));

  /* Et un vrai onglet reste protégé (role="tab"). */
  const onglet = await page.evaluate(() => {
    window.__v714Dict.close();
    const t = document.createElement('div');
    t.id = 'v721-onglet'; t.setAttribute('role', 'tab'); t.textContent = 'Concordance';
    t.style.cssText = 'position:fixed;left:120px;top:200px;padding:8px;z-index:5';
    document.body.appendChild(t);
    const r = t.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.waitForTimeout(600);
  await page.mouse.dblclick(onglet.x, onglet.y);
  await page.waitForTimeout(400);
  const resOnglet = await page.evaluate(() => {
    const c = document.getElementById('v714-card');
    return { on: c.classList.contains('on'), mot: c.dataset.mot };
  });
  ok('un vrai onglet (role="tab") reste une zone interdite (v721)',
     !resOnglet.on || !/^concordance$/i.test(String(resOnglet.mot || '')), JSON.stringify(resOnglet));
  await page.evaluate(() => {
    const m = document.getElementById('v721-msg'); if (m) m.remove();
    const o = document.getElementById('v721-onglet'); if (o) o.remove();
    window.__v714Dict.close();
  });
  await page.waitForTimeout(400);

  /* ═══════════ v722 — LE MODÈLE NE RÉPOND PAS TOUJOURS EN JSON ═══════════
     Vécu : fiche « ⚠ réponse IA non JSON » chez l'utilisateur. Une fiche doit
     toujours montrer quelque chose. */
  const iaTexte = await page.evaluate(async () => {
    const D = window.__v714Dict;
    try {
      state.keys = state.keys || {}; state.keys.mistral = 'sk-test'; state.apiKey = 'sk-test';
      state.model = (typeof MODELS !== 'undefined' && MODELS[0]) ? MODELS[0].id : 'mistral-small-latest';
    } catch (e) {}
    const vrai = window.callLLM;
    window.callLLM = async function () {
      return "Bien sûr ! Voici la définition :\n\n**Spirituelle** (adjectif) — qui se rapporte à l'esprit.\nElle désigne ce qui n'est pas matériel.";
    };
    let r = null, err = null;
    try { r = await D.entry('spirituelle722'); } catch (e) { err = String(e.message || e); }
    window.callLLM = vrai;
    return { r: r, err: err };
  });
  ok('réponse en PROSE : la fiche affiche le texte, jamais « non JSON » (v722)',
     !iaTexte.err && iaTexte.r && /spirituel/i.test(iaTexte.r.definition) && iaTexte.r.source === 'ia · texte',
     JSON.stringify(iaTexte).slice(0, 300));

  const iaRepare = await page.evaluate(async () => {
    const D = window.__v714Dict;
    const vrai = window.callLLM;
    /* Virgule traînante + retour à la ligne non échappé DANS la chaîne */
    window.callLLM = async function () {
      return '```json\n{"langue":"français","definition":"Première ligne\nDeuxième ligne","etymologie":"latin spiritus",}\n```';
    };
    let r = null, err = null;
    try { r = await D.entry('reparation722'); } catch (e) { err = String(e.message || e); }
    window.callLLM = vrai;
    return { r: r, err: err };
  });
  ok('JSON abîmé (virgule traînante, saut de ligne) réparé (v722)',
     !iaRepare.err && iaRepare.r && /Première ligne/.test(iaRepare.r.definition) && /spiritus/.test(iaRepare.r.etymologie),
     JSON.stringify(iaRepare).slice(0, 300));

  /* ═══════════ v719 — ROBUSTESSE DU DÉCLENCHEUR ═══════════
     Trois hôtes différents doivent ouvrir la fiche :
     A. double-clic LENT (600 ms) : au-delà de l'ancien seuil de 450 ms mais
        dans le réglage système de Windows (500 ms par défaut, jusqu'à 900) ;
     B. aucun événement POINTEUR (seulement mouseup) ;
     C. aucun événement pointeur NI mouseup (seulement `click`, detail=2). */

  async function essai(nom, mot, geste) {
    await page.evaluate(() => { window.__v714Dict.close(); });
    await page.waitForTimeout(500);
    const c = await page.evaluate(SEMER, { texte: 'Le mot ' + mot + ' apparaît dans cette phrase de test.', mot: mot });
    await page.waitForTimeout(500);
    await geste(c);
    await page.waitForTimeout(500);
    const r = await page.evaluate(() => {
      const card = document.getElementById('v714-card');
      /* `diag()` n'existe pas avant v719 : le contrôle négatif doit ÉCHOUER,
         pas planter. */
      return { on: !!card && card.classList.contains('on'), mot: card ? card.dataset.mot : null,
        diag: (typeof window.__v714Dict.diag === 'function') ? window.__v714Dict.diag() : {} };
    });
    ok(nom, r.on && String(r.mot || '').toLowerCase() === mot,
      JSON.stringify({ on: r.on, mot: r.mot, appuis: r.diag.appuis, chemin: r.diag.chemin }));
    return r;
  }

  /* A — double-clic lent : deux clics séparés de 600 ms */
  await essai('double-clic LENT (600 ms) ouvre la fiche (v719)', 'lenteur719', async (c) => {
    await page.mouse.click(c.x, c.y);
    await page.waitForTimeout(600);
    await page.mouse.click(c.x, c.y);
  });

  /* B — plus aucun événement pointeur : seul `mouseup` subsiste */
  await page.evaluate(() => {
    window.__stopPtr = function (e) { e.stopImmediatePropagation(); };
    window.addEventListener('pointerup', window.__stopPtr, true);
    window.addEventListener('pointerdown', window.__stopPtr, true);
  });
  await essai('sans événement pointeur (mouseup seul) la fiche s\'ouvre (v719)', 'pointeur719', async (c) => {
    await page.mouse.dblclick(c.x, c.y);
  });
  await page.evaluate(() => {
    window.removeEventListener('pointerup', window.__stopPtr, true);
    window.removeEventListener('pointerdown', window.__stopPtr, true);
  });

  /* C — plus rien sauf `click`, et `detail` forcé à 1 : c'est le cas d'un hôte
     qui n'émet ni pointeur, ni mouseup, ni dblclick, et ne compte pas les
     clics. Deux `click` doivent suffire (v720). */
  await page.evaluate(() => {
    window.__stopTout = function (e) { e.stopImmediatePropagation(); };
    ['pointerup', 'pointerdown', 'mouseup', 'mousedown', 'dblclick'].forEach(function (t) {
      window.addEventListener(t, window.__stopTout, true);
    });
    window.__detail1 = function (e) {
      try { Object.defineProperty(e, 'detail', { value: 1, configurable: true }); } catch (x) {}
    };
    window.addEventListener('click', window.__detail1, true);
  });
  await essai('sans pointeur NI mouseup, detail=1 : deux `click` ouvrent la fiche (v720)', 'clicdetail719', async (c) => {
    await page.mouse.dblclick(c.x, c.y);
  });
  await page.evaluate(() => {
    ['pointerup', 'pointerdown', 'mouseup', 'mousedown', 'dblclick'].forEach(function (t) {
      window.removeEventListener(t, window.__stopTout, true);
    });
  });

  /* D — survol d'une option de la PALETTE : aucun préchargement (v720).
     Mesuré avant : un appel IA par option survolée + clignotement de
     l'interface (backdrop-filter + repaint). */
  await page.evaluate(() => {
    window.__v714Dict.close();
    try {
      state.keys = state.keys || {}; state.keys.mistral = 'sk-test'; state.apiKey = 'sk-test';
      state.model = (typeof MODELS !== 'undefined' && MODELS[0]) ? MODELS[0].id : 'mistral-small-latest';
    } catch (e) {}
    window.__appelsPalette = [];
    window.__vraiLLM720 = window.callLLM;
    window.callLLM = async function (cfg, msgs, opts) {
      window.__appelsPalette.push(opts);
      return JSON.stringify({ langue: 'latin', definition: 'x', etymologie: 'y', racine: 'z', usage: 'u', references: 'r' });
    };
    if (window.__v535Palette) window.__v535Palette.ouvrir();
  });
  await page.waitForTimeout(600);
  const pal = await page.evaluate(() => {
    const it = document.querySelector('#v535-panel .it');
    if (!it) return null;
    const r = it.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, texte: it.textContent.slice(0, 40) };
  });
  if (pal) {
    await page.mouse.move(pal.x, pal.y);
    await page.waitForTimeout(200);
    await page.mouse.move(pal.x + 2, pal.y + 2);
    await page.waitForTimeout(500);
  }
  const palApres = await page.evaluate(() => {
    const n = window.__appelsPalette.length;
    window.callLLM = window.__vraiLLM720;
    if (window.__v535Palette) window.__v535Palette.fermer();
    return { appels: n };
  });
  ok('survol d\'une option de la palette : aucun appel IA, aucun clignotement (v720)',
     !!pal && palApres.appels === 0, JSON.stringify({ option: pal ? pal.texte : 'introuvable', appels: palApres.appels }));
  await page.waitForTimeout(400);

  /* D — le bloc de diagnostic du panneau 🩺 renseigne le module */
  const diagPan = await page.evaluate(async () => {
    if (window.__v507Diag && window.__v507Diag.ouvrir) window.__v507Diag.ouvrir();
    await new Promise(r => setTimeout(r, 1200));
    const bloc = document.getElementById('v714-diag');
    const p = document.getElementById('v507-diag');
    return { panneau: !!p && p.classList.contains('open'), bloc: !!bloc,
      texte: bloc ? bloc.textContent.replace(/\s+/g, ' ').slice(0, 220) : null,
      /* la version affichée doit être CELLE DU MODULE CHARGÉ : une constante
         en dur ici fait rougir le banc à chaque incrément (même faute qu'une
         date en dur). */
      version: window.__v714Dict.version,
      header: document.querySelectorAll('.header-controls [id^="v714"]').length };
  });
  ok('panneau 🩺 : bloc « Dictionnaire au double-clic » présent, rien dans le header (v720)',
     diagPan.panneau && diagPan.bloc && diagPan.texte.indexOf('v' + diagPan.version) >= 0
     && diagPan.header === 0,
     JSON.stringify(diagPan));
  await page.evaluate(() => { if (window.__v507Diag && window.__v507Diag.fermer) window.__v507Diag.fermer(); });

  /* ── préchargement au survol sur du TEXTE RÉEL, puis double-clic en cache ── */
  await page.evaluate(() => {
    window.__v714Dict.close();
    try {
      state.keys = state.keys || {}; state.keys.mistral = 'sk-test'; state.apiKey = 'sk-test';
      state.model = (typeof MODELS !== 'undefined' && MODELS[0]) ? MODELS[0].id : 'mistral-small-latest';
    } catch (e) {}
    window.__v714VraiLLM = window.callLLM;
    window.__v714Appels = [];
    window.callLLM = async function (cfg, msgs, opts) {
      window.__v714Appels.push(opts);
      await new Promise(r => setTimeout(r, 120));
      return JSON.stringify({ langue: 'latin', forme: 'zorglub721', definition: 'définition préchargée',
        etymologie: 'lat. fictif', racine: '—', usage: 'banc', references: '—' });
    };
  });
  await page.waitForTimeout(700);
  const MOT4 = 'zorglub721';
  const c4 = await page.evaluate(SEMER, { texte: 'La notion de ' + MOT4 + ' est traitée plus bas.', mot: MOT4 });
  await page.waitForTimeout(500);
  await page.mouse.move(c4.x, c4.y);
  await page.waitForTimeout(700);
  const avant = await page.evaluate((m) => ({
    appels: window.__v714Appels.length,
    cache: !!window.__v714Dict.cache()[m.toLowerCase()],
    opts: window.__v714Appels[0] || null }), MOT4);
  ok('survol sur du texte réel précharge la définition (v718)',
     avant.appels === 1 && avant.cache === true, JSON.stringify(avant));
  ok('appel IA borné (temperature 0.1, max_tokens 320)',
     !!avant.opts && avant.opts.temperature === 0.1 && avant.opts.max_tokens === 320,
     JSON.stringify(avant.opts));
  const t1 = Date.now();
  await page.mouse.dblclick(c4.x, c4.y);
  await page.waitForTimeout(160);
  const apres = await page.evaluate((m) => {
    const c = document.getElementById('v714-card');
    const r = { mot: c.dataset.mot, on: c.classList.contains('on'),
      source: (c.textContent.match(/local-arabe|local|cache|ia/) || [''])[0],
      appels: window.__v714Appels.length };
    window.callLLM = window.__v714VraiLLM;
    return r;
  }, MOT4);
  const duree = Date.now() - t1;
  /* Le seuil est LARGE à dessein : la preuve du cache est `appels === 1`
     (aucun aller-retour réseau), pas la latence. Sous charge de shard, 180 ms
     local devient facilement 800 ms — et un banc qui rougit sur la charge
     bloque la publication sans qu'aucune régression n'existe. */
  ok('double-clic servi par le cache sans second appel (aucun aller-retour)',
     apres.on && apres.mot.toLowerCase() === MOT4 && apres.source === 'cache' &&
     apres.appels === 1 && duree < 1500,
     JSON.stringify(apres) + ' duree=' + duree + 'ms');

  /* ── survol sans modèle IA : aucun rejet non géré (régression v716) ── */
  await page.evaluate(() => {
    try { state.keys = {}; state.apiKey = ''; } catch (e) {}
    const p = document.createElement('div');
    p.id = 'v714-nomodel'; p.textContent = 'inconnu722' + Date.now();
    p.style.cssText = 'position:fixed;left:100px;top:300px;padding:6px;z-index:1';
    document.body.appendChild(p);
    p.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  });
  await page.waitForTimeout(700);

  /* ── v723 — première réponse VIDE : la fiche doit se rabattre sur un
        second appel au format étiqueté, jamais afficher « réponse vide ».
        C'est la panne signalée : « La fiche s'ouvre mais ça me dit
        "reponse vide" ». ── */
  await page.evaluate(() => {
    window.__v714Dict.close();
    try {
      state.keys = state.keys || {}; state.keys.mistral = 'sk-test'; state.apiKey = 'sk-test';
      state.model = (typeof MODELS !== 'undefined' && MODELS[0]) ? MODELS[0].id : 'mistral-small-latest';
    } catch (e) {}
    window.__v714VraiLLM = window.callLLM;
    window.__v714Appels723 = [];
    /* Le doublure répond selon la QUESTION, pas selon le rang de l'appel :
       le préchargement au survol consomme le premier appel, et compter les
       appels faisait passer l'ANCIEN build au vert (le 2e appel recevait
       déjà la bonne réponse). Ici, tout ce qui n'est pas la demande
       « Définition : » rend du VIDE — exactement le modèle de raisonnement
       qui vide son budget. */
    window.callLLM = async function (cfg, msgs, opts) {
      const p = JSON.stringify(msgs);
      const etiquete = p.indexOf('Définition :') >= 0;
      window.__v714Appels723.push({ max: opts && opts.max_tokens, etiquette: etiquete });
      await new Promise(r => setTimeout(r, 60));
      if (!etiquete) return '';
      return 'Définition : définition obtenue à la deuxième tentative\n'
           + 'Étymologie : racine fictive du banc\n'
           + 'Langue : latin\n'
           + 'Racine : zrg';
    };
  });
  await page.waitForTimeout(400);
  const MOT6 = 'zorglub723b';
  const c6 = await page.evaluate(SEMER, { texte: 'On rencontre ' + MOT6 + ' dans ce passage.', mot: MOT6 });
  await page.waitForTimeout(400);
  await page.mouse.dblclick(c6.x, c6.y);
  await page.waitForTimeout(900);
  const r6 = await page.evaluate(() => {
    const c = document.getElementById('v714-card');
    const txt = (c.textContent || '');
    const r = { on: c.classList.contains('on'), mot: c.dataset.mot,
      vide: /réponse vide|reponse vide/i.test(txt),
      defini: txt.indexOf('deuxième tentative') >= 0,
      appels: window.__v714Appels723.length,
      etiquete: window.__v714Appels723.some(a => a.etiquette),
      extrait: txt.slice(0, 160) };
    window.callLLM = window.__v714VraiLLM;
    return r;
  });
  ok('réponse vide au 1er appel : second appel au format étiqueté (v723)',
     r6.appels >= 2 && r6.etiquete === true, JSON.stringify(r6));
  ok('la fiche affiche la définition, jamais « réponse vide » (v723)',
     r6.on && r6.defini === true && r6.vide === false, JSON.stringify(r6));

  ok('aucune erreur JavaScript', erreurs.length === 0, erreurs.slice(0, 3).join(' | '));
  console.log('\nBANC V714 : ' + ok_n + ' OK / ' + ko_n + ' ECHEC');
  await browser.close();
  process.exit(ko_n ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
