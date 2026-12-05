/* DIAGNOSTIC — pourquoi le double-clic réel n'ouvre plus la fiche ?
   On ne simule PAS : on utilise page.mouse.dblclick() sur un vrai message,
   donc vraie sélection, vraie bulle, vrai ordre mousedown/mouseup/click/dblclick. */
const path = require('path');
const { chromium } = require('playwright');
const RACINE = path.resolve(process.env.BENCH_ROOT || path.resolve(__dirname, '../../..'));
const HTML = 'file:///' + path.join(RACINE, 'THEOLOGICUS.html').replace(/\\/g, '/');

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const erreurs = [];
  page.on('pageerror', e => erreurs.push(String(e.message)));
  await page.addInitScript(() => {
    try { localStorage.setItem('theologicus_wizard_skipped', '1'); } catch (e) {}
  });
  await page.goto(HTML, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForFunction(() => !!window.__v714Dict, null, { timeout: 60000 });
  await page.waitForTimeout(1200);

  /* Message réaliste : texte courant + mot en gras (comme le rendu markdown). */
  await page.evaluate(() => {
    const wrap = document.getElementById('chat-container');
    const d = document.createElement('div');
    d.className = 'message assistant';
    d.dataset.msgId = String(Date.now());
    const lab = document.createElement('div');
    lab.className = 'msg-label'; lab.textContent = '▸ THEOLOGICUS';
    const c = document.createElement('div');
    c.className = 'message-content';
    c.id = 'mc-' + d.dataset.msgId;
    c.innerHTML = '<p>La <strong>kénose</strong> du Christ désigne son abaissement volontaire.</p>' +
                  '<p>Ce terme grec <em>kenosis</em> vient de Philippiens 2:7.</p>';
    d.appendChild(lab); d.appendChild(c);
    wrap.appendChild(d);

    /* Traces : on note ce que voit CHAQUE étape du handler. */
    window.__diag = [];
    document.addEventListener('dblclick', function (e) {
      const sel = window.getSelection();
      let s = '';
      try { s = String(sel).trim(); } catch (x) {}
      const t = e.target;
      const chaine = [];
      let n = t;
      while (n && n !== document.body && chaine.length < 6) {
        chaine.push((n.tagName || '?').toLowerCase() + (n.className && typeof n.className === 'string' ? '.' + n.className.split(' ').filter(Boolean).join('.') : ''));
        n = n.parentElement;
      }
      const D = window.__v714Dict;
      window.__diag.push({
        phase: 'dblclick-capture',
        cible: t && (t.tagName + (t.className ? '.' + t.className : '')),
        chaine: chaine.join(' > '),
        sel: s,
        selLen: s.length,
        selEspaces: /\s/.test(s),
        interdit: !!(t.closest && t.closest('a,button,input,textarea,select,[contenteditable="true"],[role],#atc-bubble,#v714-card,#theo-lex-modal,.v713-modal,.v711-modal,#archives-panel,#v159-media-panel,[class*="menu"],[class*="nav"],[class*="tab"],[data-tab],[data-no-dict]')),
        interditPar: (function () {
          const SEL = 'a,button,input,textarea,select,[contenteditable="true"],[role],#atc-bubble,#v714-card,#theo-lex-modal,.v713-modal,.v711-modal,#archives-panel,#v159-media-panel,[class*="menu"],[class*="nav"],[class*="tab"],[data-tab],[data-no-dict]';
          const h = t.closest && t.closest(SEL);
          return h ? (h.tagName.toLowerCase() + (h.id ? '#' + h.id : '') + (h.className && typeof h.className === 'string' ? '.' + h.className.split(' ').filter(Boolean).join('.') : '')) : null;
        })(),
        motElement: D.motDepuisElement(t),
        motPoint: D.motAuPoint(e.clientX, e.clientY),
        bulleVisible: (function () {
          const b = document.getElementById('atc-bubble');
          return !!(b && getComputedStyle(b).display !== 'none');
        })()
      });
    }, true);
    window.__ouvertures = [];
    const vraiOpen = window.__v714Dict.open;
    window.__v714Dict.open = function (m, r) { window.__ouvertures.push(m); return vraiOpen.call(window.__v714Dict, m, r); };
  });

  const zone = await page.evaluate(() => {
    const p = document.querySelector('#chat-container .message-content p');
    const r = document.createRange();
    const noeud = p.firstChild; // texte "La "
    const strong = p.querySelector('strong');
    const rs = document.createRange(); rs.selectNodeContents(strong);
    const rb = rs.getBoundingClientRect();
    const rp = p.getBoundingClientRect();
    return { strong: { x: rb.left + rb.width / 2, y: rb.top + rb.height / 2, w: rb.width },
             texte: { x: rp.left + 30, y: rp.top + rp.height / 2 } };
  });

  console.log('cible strong (kénose) :', JSON.stringify(zone.strong));
  await page.mouse.dblclick(zone.strong.x, zone.strong.y);
  await page.waitForTimeout(700);

  const etat1 = await page.evaluate(() => {
    const c = document.getElementById('v714-card');
    return { diag: window.__diag, ouvertures: window.__ouvertures,
      cardOn: c && c.classList.contains('on'), cardMot: c && c.dataset.mot,
      cardTexte: c ? c.textContent.slice(0, 120) : null,
      bulle: (function () { const b = document.getElementById('atc-bubble'); return b ? getComputedStyle(b).display : 'absente'; })() };
  });
  console.log('\n=== DOUBLE-CLIC SUR <strong>kénose</strong> ===');
  console.log(JSON.stringify(etat1, null, 2));

  /* Deuxième essai : mot dans du texte courant (pas de balise). */
  await page.evaluate(() => { document.getElementById('v714-card').classList.remove('on'); window.__diag = []; window.__ouvertures = []; });
  await page.mouse.dblclick(zone.texte.x, zone.texte.y);
  await page.waitForTimeout(700);
  const etat2 = await page.evaluate(() => {
    const c = document.getElementById('v714-card');
    return { diag: window.__diag, ouvertures: window.__ouvertures,
      cardOn: c && c.classList.contains('on'), cardMot: c && c.dataset.mot };
  });
  console.log('\n=== DOUBLE-CLIC SUR TEXTE COURANT ===');
  console.log(JSON.stringify(etat2, null, 2));

  console.log('\nerreurs JS :', erreurs.length ? erreurs.slice(0, 3) : 'aucune');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
