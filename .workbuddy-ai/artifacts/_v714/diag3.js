/* DIAGNOSTIC 3 — double-clic RÉEL, session ouverte (auth), message réel.
   Reproduit le geste de l'utilisateur : page.mouse.dblclick() sur un mot. */
const path = require('path');
const { chromium } = require('playwright');
const H = require(path.join(process.env.BENCH_ROOT || path.resolve(__dirname, '../../..'), 'tools/bench_common.js'));
const RACINE = path.resolve(process.env.BENCH_ROOT || path.resolve(__dirname, '../../..'));
const HTML = 'file:///' + path.join(RACINE, 'THEOLOGICUS.html').replace(/\\/g, '/');
const SEL_INTERDIT = 'a,button,input,textarea,select,[contenteditable="true"],[role],#atc-bubble,#v714-card,#theo-lex-modal,.v713-modal,.v711-modal,#archives-panel,#v159-media-panel,[class*="menu"],[class*="nav"],[class*="tab"],[data-tab],[data-no-dict]';

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const erreurs = [];
  page.on('pageerror', e => erreurs.push(String(e.message)));
  await page.addInitScript(() => { try { localStorage.setItem('theologicus_wizard_skipped', '1'); localStorage.setItem('theo_sync_on_v1', '0'); } catch (e) {} });
  await page.goto(HTML, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await H.adminLogin(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__v714Dict, null, { timeout: 60000 });
  await page.waitForTimeout(2000);

  const etatPage = await page.evaluate(() => {
    const ov = document.getElementById('auth-overlay');
    const c = document.getElementById('chat-container');
    return { auth: ov ? getComputedStyle(ov).display : 'absente',
      chatEnfants: c.children.length,
      auPoint: (function () { const e = document.elementFromPoint(400, 500); return e ? e.tagName + '#' + e.id : null; })() };
  });
  console.log('état page :', JSON.stringify(etatPage));

  /* Message réaliste, inséré comme le fait l'app. */
  const cible = await page.evaluate(() => {
    const wrap = document.getElementById('chat-container');
    const d = document.createElement('div');
    d.className = 'message assistant';
    d.dataset.msgId = String(Date.now());
    const lab = document.createElement('div'); lab.className = 'msg-label'; lab.textContent = '▸ THEOLOGICUS';
    const c = document.createElement('div'); c.className = 'message-content'; c.id = 'mc-' + d.dataset.msgId;
    c.innerHTML = '<p>La kénose du Christ désigne son abaissement volontaire.</p><p>Le mot grec kenosis vient de Philippiens 2:7.</p>';
    d.appendChild(lab); d.appendChild(c); wrap.appendChild(d);

    window.__diag = []; window.__ouvertures = [];
    const vraiOpen = window.__v714Dict.open;
    window.__v714Dict.open = function (m, r) { window.__ouvertures.push(m); return vraiOpen.call(window.__v714Dict, m, r); };
    document.addEventListener('dblclick', function (e) {
      const t = e.target;
      let chaine = [], n = t;
      while (n && n !== document.body && chaine.length < 5) {
        chaine.push((n.tagName || '?').toLowerCase() + (n.id ? '#' + n.id : '') + (n.className && typeof n.className === 'string' ? '.' + n.className.split(' ').filter(Boolean).join('.') : ''));
        n = n.parentElement;
      }
      const h = t.closest && t.closest('a,button,input,textarea,select,[contenteditable="true"],[role],#atc-bubble,#v714-card,#theo-lex-modal,.v713-modal,.v711-modal,#archives-panel,#v159-media-panel,[class*="menu"],[class*="nav"],[class*="tab"],[data-tab],[data-no-dict]');
      window.__diag.push({
        cible: t.tagName + (t.id ? '#' + t.id : '') + (t.className && typeof t.className === 'string' ? '.' + t.className : ''),
        chaine: chaine.join(' > '),
        sel: String(window.getSelection()).trim(),
        interditPar: h ? h.tagName.toLowerCase() + (h.id ? '#' + h.id : '') + (h.className && typeof h.className === 'string' ? '.' + h.className.split(' ').filter(Boolean).join('.') : '') : null,
        motElement: window.__v714Dict.motDepuisElement(t),
        motPoint: window.__v714Dict.motAuPoint(e.clientX, e.clientY)
      });
    }, true);

    /* Coordonnées d'un mot dans le texte courant (2e paragraphe). */
    const p2 = c.querySelectorAll('p')[1];
    const noeud = p2.firstChild;
    const r = document.createRange();
    r.setStart(noeud, 8); r.setEnd(noeud, 15);   /* « kenosis » */
    const rb = r.getBoundingClientRect();
    return { x: rb.left + rb.width / 2, y: rb.top + rb.height / 2, texte: r.toString(),
      rect: { l: rb.left, t: rb.top, w: rb.width, h: rb.height } };
  });
  console.log('cible :', JSON.stringify(cible));

  await page.mouse.dblclick(cible.x, cible.y);
  await page.waitForTimeout(900);
  const apres = await page.evaluate(() => {
    const c = document.getElementById('v714-card');
    return { diag: window.__diag, ouvertures: window.__ouvertures,
      on: c && c.classList.contains('on'), mot: c && c.dataset.mot,
      texte: c ? c.textContent.slice(0, 140) : null,
      left: c && c.style.left, top: c && c.style.top,
      bulle: (function () { const b = document.getElementById('atc-bubble'); return b ? getComputedStyle(b).display : 'absente'; })(),
      sel: String(window.getSelection()).trim() };
  });
  console.log('\n=== APRÈS DOUBLE-CLIC RÉEL ===');
  console.log(JSON.stringify(apres, null, 2));

  /* Deuxième double-clic au même endroit (la bulle est maintenant posée dessus). */
  await page.evaluate(() => { const c = document.getElementById('v714-card'); c.classList.remove('on'); window.__diag = []; window.__ouvertures = []; });
  await page.mouse.dblclick(cible.x, cible.y);
  await page.waitForTimeout(900);
  const apres2 = await page.evaluate(() => {
    const c = document.getElementById('v714-card');
    return { diag: window.__diag, ouvertures: window.__ouvertures, on: c.classList.contains('on'), mot: c.dataset.mot };
  });
  console.log('\n=== 2e DOUBLE-CLIC (bulle posée) ===');
  console.log(JSON.stringify(apres2, null, 2));

  console.log('\nerreurs JS :', erreurs.length ? erreurs.slice(0, 3) : 'aucune');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
