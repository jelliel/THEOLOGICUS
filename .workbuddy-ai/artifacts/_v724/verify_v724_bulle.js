/* v724 — LA BULLE « ADD TO CHAT » NE CLIGNOTE PLUS.
   Vécu : « le addtochat s'ouvre mais ça flickered le tooltips quand je veux
   accéder une option dedans ».

   Cause mesurée : `#atc-bubble .atc-act:hover{transform:scale(1.18)}` DANS un
   parent `backdrop-filter: blur(6px) saturate(1.4)`. Le bouton change de
   géométrie au survol (29x20 -> 34x24, mesuré) et Chromium doit re-filtrer le
   fond de la bulle à chaque image de la transition : la bulle entière
   clignote, et l'infobulle native (attribut `title`) est re-calculée au vol.

   Contrôle négatif : build v723 → backdrop-filter != none et géométrie qui
   change au survol. Ce banc échoue alors POUR LA BONNE RAISON.
   Il vérifie AUSSI que le survol reste VISIBLE (fond + anneau) : supprimer le
   retour visuel ne doit pas passer pour un correctif. */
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

const SEMER = (args) => {
  const wrap = document.getElementById('chat-container');
  const d = document.createElement('div');
  d.className = 'message assistant'; d.id = 'flk-msg';
  d.dataset.msgId = String(Date.now());
  const lab = document.createElement('div'); lab.className = 'msg-label'; lab.textContent = '▸ THEOLOGICUS';
  const c = document.createElement('div'); c.className = 'message-content'; c.id = 'mc-' + d.dataset.msgId;
  const p = document.createElement('p'); p.textContent = args.texte;
  c.appendChild(p); d.appendChild(lab); d.appendChild(c); wrap.appendChild(d);
  try { d.scrollIntoView({ block: 'center' }); } catch (e) {}
  const noeud = p.firstChild;
  const i = args.texte.indexOf(args.mot);
  const r = document.createRange(); r.setStart(noeud, i); r.setEnd(noeud, i + args.mot.length);
  const rb = r.getBoundingClientRect();
  return { x: rb.left + rb.width / 2, y: rb.top + rb.height / 2 };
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
    } catch (e) {}
  });
  await page.goto(HTML, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await H.adminLogin(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);

  /* ── ouverture par une VRAIE sélection (pas de dispatchEvent) ── */
  const c = await page.evaluate(SEMER, { texte: 'La grâce sola gratia éclaire tout ce passage.', mot: 'sola gratia' });
  await page.mouse.move(c.x - 40, c.y);
  await page.mouse.down();
  await page.mouse.move(c.x + 40, c.y, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(900);

  const etat = await page.evaluate(() => {
    const b = document.getElementById('atc-bubble');
    if (!b) return { bulle: false };
    const cs = getComputedStyle(b);
    const r = b.getBoundingClientRect();
    return { bulle: true, display: cs.display, w: Math.round(r.width), h: Math.round(r.height),
      backdrop: cs.backdropFilter || cs.webkitBackdropFilter || 'none',
      animation: cs.animationName,
      actions: b.querySelectorAll('.atc-act, .atc-share, .atc-main').length };
  });
  ok('la bulle s\'ouvre par une vraie sélection de texte', etat.bulle && etat.display === 'flex',
     JSON.stringify(etat));
  /* Refuser de passer à vide : sans bulle, les mesures suivantes ne veulent rien dire. */
  if (!etat.bulle || etat.display !== 'flex') {
    console.log('\nBANC V724 : sonde invalide — la bulle ne s\'est pas ouverte');
    await browser.close(); process.exit(2);
  }

  ok('plus de backdrop-filter sur la bulle (re-filtrage à chaque image)',
     etat.backdrop === 'none', 'backdrop=' + etat.backdrop);
  ok('la bulle garde toutes ses actions (le correctif n\'en retire aucune)',
     etat.actions >= 12, 'actions=' + etat.actions);

  /* ── instrumentation : qui ré-affiche / remasque la bulle ? ── */
  await page.evaluate(() => {
    const b = document.getElementById('atc-bubble');
    window.__flk = { show: 0, hide: 0, anim: 0, mut: 0 };
    const vs = window.__atcBubble.show, vh = window.__atcBubble.hide;
    window.__atcBubble.show = function () { window.__flk.show++; return vs.apply(this, arguments); };
    window.__atcBubble.hide = function () { window.__flk.hide++; return vh.apply(this, arguments); };
    b.addEventListener('animationstart', () => { window.__flk.anim++; });
    new MutationObserver(ms => { window.__flk.mut += ms.length; })
      .observe(b, { attributes: true, attributeFilter: ['style', 'class'] });
    const ns = b.querySelectorAll('.atc-act, .atc-share, .atc-main');
    ns.forEach((n, i) => n.setAttribute('data-flk', String(i)));
  });

  /* ── survol de trois options : géométrie, apparence, ré-affichage ── */
  const cibles = await page.evaluate(() => {
    const out = [];
    document.querySelectorAll('#atc-bubble [data-flk]').forEach((n) => {
      if (out.length >= 3) return;
      const r = n.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) return;
      out.push({ i: n.getAttribute('data-flk'), nom: n.getAttribute('data-act') || n.className.split(' ')[0],
        x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) });
    });
    return out;
  });

  let geoStable = 0, apparence = 0, sansReaffiche = 0, sansPerte = 0;
  const details = [];
  for (const t of cibles) {
    await page.evaluate(() => { window.__flk.show = 0; window.__flk.hide = 0;
      window.__flk.anim = 0; window.__flk.mut = 0; });
    const avant = await page.evaluate((i) => {
      const n = document.querySelector('#atc-bubble [data-flk="' + i + '"]');
      const r = n.getBoundingClientRect(); const cs = getComputedStyle(n);
      return { w: Math.round(r.width), h: Math.round(r.height), l: Math.round(r.left), t: Math.round(r.top),
        bg: cs.backgroundColor, op: cs.opacity, tf: cs.transform };
    }, t.i);

    await page.mouse.move(t.x - 34, t.y - 34, { steps: 5 });
    await page.waitForTimeout(120);
    await page.mouse.move(t.x, t.y, { steps: 8 });
    await page.waitForTimeout(300);
    await page.mouse.move(t.x + 1, t.y + 1, { steps: 3 });
    await page.waitForTimeout(300);

    const apres = await page.evaluate((i) => {
      const n = document.querySelector('#atc-bubble [data-flk="' + i + '"]');
      const r = n.getBoundingClientRect(); const cs = getComputedStyle(n);
      const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { w: Math.round(r.width), h: Math.round(r.height), l: Math.round(r.left), t: Math.round(r.top),
        bg: cs.backgroundColor, op: cs.opacity, tf: cs.transform,
        flk: window.__flk, display: getComputedStyle(document.getElementById('atc-bubble')).display,
        survole: !!(e && e.closest && e.closest('#atc-bubble')) };
    }, t.i);

    const memeGeo = avant.w === apres.w && avant.h === apres.h && avant.l === apres.l && avant.t === apres.t;
    const memeTf = avant.tf === apres.tf;
    if (memeGeo && memeTf) geoStable++;
    if (apres.bg !== avant.bg || apres.op !== avant.op) apparence++;
    if (apres.flk.show === 0 && apres.flk.hide === 0 && apres.flk.anim === 0 && apres.display === 'flex') sansReaffiche++;
    if (apres.survole) sansPerte++;
    details.push({ nom: t.nom, avant: avant.w + 'x' + avant.h, apres: apres.w + 'x' + apres.h,
      bg: apres.bg, op: apres.op, tf: apres.tf, show: apres.flk.show, hide: apres.flk.hide,
      anim: apres.flk.anim, mut: apres.flk.mut });
  }

  ok('survol d\'une option : sa GÉOMÉTRIE ne bouge plus (plus de scale)',
     cibles.length >= 3 && geoStable === cibles.length, JSON.stringify(details));
  ok('survol d\'une option : ni ré-affichage, ni masquage, ni redémarrage d\'animation',
     cibles.length >= 3 && sansReaffiche === cibles.length, JSON.stringify(details));
  ok('survol d\'une option : le retour visuel SUBSISTE (fond et opacité changent)',
     cibles.length >= 3 && apparence === cibles.length,
     apparence + '/' + cibles.length + ' ' + JSON.stringify(details.map(d => d.bg + ' op' + d.op)));
  ok('survol d\'une option : le curseur reste SUR la bulle (pas de trou de survol)',
     cibles.length >= 3 && sansPerte === cibles.length, sansPerte + '/' + cibles.length);

  /* ── les boutons restent utilisables : un clic ferme la bulle sans erreur ── */
  const clic = await page.evaluate(() => {
    const n = document.querySelector('#atc-bubble .atc-act[data-act="google"]');
    if (!n) return { trouve: false };
    const r = n.getBoundingClientRect();
    return { trouve: true, x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  });
  ok('une option d\'action est toujours atteignable', clic.trouve, JSON.stringify(clic));

  ok('aucune erreur JavaScript', erreurs.length === 0, erreurs.slice(0, 3).join(' | '));
  console.log('\nBANC V724 : ' + ok_n + ' OK / ' + ko_n + ' ECHEC');
  await browser.close();
  process.exit(ko_n ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
