/* v726 — ASSAINISSEMENT DU HTML QUE mdToHtml RESTAURE BRUT.
   Vécu mesuré : `RAW_SAFE_RE2` protégeait tout `<a …>` avec N'IMPORTE quels
   attributs AVANT l'échappement, puis le restaurait tel quel après. Trois
   charges passaient intactes (vérifié) :
     · <a href="#" onmouseover="…">      → gestionnaire inline vivant
     · <a href="javascript:…">           → URL exécutable
     · <button class="bible-tts-btn" onclick="…"> → idem
   Comme les clés API sont en cookie + stockage web, une injection de prompt
   (page lue, texte du corpus) suffisait à les exfiltrer.

   Ce banc vérifie DEUX choses, et la seconde compte autant que la première :
     1. les charges sont neutralisées ;
     2. les fragments LÉGITIMES de l'app survivent (référence théologique avec
        ses data-*, bouton TTS, span bible-cite, lien Markdown https).
   Un assainisseur trop large ferait passer (1) en cassant (2).

   Contrôle négatif : build v725 → `_mdAssainir` absent et les charges passent. */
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

/* Les charges et ce qu'on exige après passage dans mdToHtml. */
const CHARGES = [
  { nom: 'gestionnaire inline onmouseover',
    src: '<a href="#" onmouseover="window.__pwn=1">survolez</a>',
    interdit: 'onmouseover', garde: 'a' },
  { nom: 'href javascript:',
    src: '<a href="javascript:window.__pwn=2">cliquez</a>',
    interdit: 'href', garde: 'a' },
  { nom: 'href javascript: obfusqué par une tabulation',
    src: '<a href="java\tscript:window.__pwn=3">cliquez</a>',
    interdit: 'href', garde: 'a' },
  { nom: 'onclick sur le bouton TTS',
    src: '<button class="bible-tts-btn" onclick="window.__pwn=4">x</button>',
    interdit: 'onclick', garde: 'button' },
  { nom: 'img onerror imbriquée dans un lien',
    src: '<a href="https://exemple.org"><img src="x" onerror="window.__pwn=5"></a>',
    interdit: 'img', garde: 'a' },
  { nom: 'id usurpé (DOM clobbering)',
    src: '<span id="atc-bubble" class="bible-cite">x</span>',
    interdit: 'id', garde: 'span' },
  { nom: 'style injecté (superposition, hameçonnage)',
    src: '<span class="bible-cite" style="position:fixed;inset:0">x</span>',
    interdit: 'style', garde: 'span' }
];

const LEGITIMES = [
  { nom: 'référence théologique (Somme)',
    src: '<a class="theo-ref summa-ref" data-summa="1010" data-summa-a="3" href="https://exemple.org/somme" target="_blank" rel="noopener" title="📖 Somme">I, q. 1, a. 3</a>',
    exige: { tag: 'a', attrs: ['class', 'data-summa', 'data-summa-a', 'href', 'target', 'rel', 'title'],
             texte: 'I, q. 1, a. 3' } },
  { nom: 'référence patristique (data-corp)',
    src: '<a class="theo-ref fathers-ref" data-corp="pg" data-corp-id="44" data-corp-ch="12" href="https://exemple.org/pg" target="_blank" rel="noopener">Père</a>',
    exige: { tag: 'a', attrs: ['class', 'data-corp', 'data-corp-id', 'data-corp-ch', 'href'], texte: 'Père' } },
  { nom: 'bouton de lecture TTS',
    src: '<button class="bible-tts-btn">🔊</button>',
    exige: { tag: 'button', attrs: ['class'], texte: '🔊' } },
  { nom: 'citation biblique en span',
    src: '<span class="bible-cite">Jn 3,16</span>',
    exige: { tag: 'span', attrs: ['class'], texte: 'Jn 3,16' } },
  { nom: 'lien Markdown https',
    src: '[le texte](https://exemple.org/page)',
    exige: { tag: 'a', attrs: ['href'], texte: 'le texte' } },
  { nom: 'lien @url: https',
    src: '[source](@url:`https://exemple.org/x`)',
    exige: { tag: 'a', attrs: ['href'], texte: 'source' } }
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
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);

  const dispo = await page.evaluate(() => ({
    assainir: typeof _mdAssainir, md: typeof mdToHtml
  }));
  ok('l\'assainisseur est en place (contrôle négatif : absent avant v726)',
     dispo.assainir === 'function' && dispo.md === 'function', JSON.stringify(dispo));
  if (dispo.md !== 'function') {
    console.log('\nBANC V726 : sonde invalide — mdToHtml introuvable');
    await browser.close(); process.exit(2);
  }

  /* ── 1. les charges sont neutralisées ── */
  const resultat = await page.evaluate((charges) => {
    return charges.map(c => {
      const html = mdToHtml(c.src);
      const d = document.createElement('div'); d.innerHTML = html;
      const cible = d.querySelector(c.garde);
      const brut = d.innerHTML;
      const attrs = cible ? Array.from(cible.attributes).map(a => a.name) : [];
      return { nom: c.nom, html: html.slice(0, 140), attrs,
        balise: cible ? cible.tagName.toLowerCase() : null,
        contientImg: !!d.querySelector('img'),
        contientScript: !!d.querySelector('script'),
        pwn: !!(window.__pwn) };
    });
  }, CHARGES);

  CHARGES.forEach((c, i) => {
    const r = resultat[i];
    let bon = false;
    if (c.interdit === 'img') bon = r.contientImg === false;
    else if (c.interdit === 'href') bon = r.attrs.indexOf('href') < 0;
    else bon = r.attrs.indexOf(c.interdit) < 0;
    /* la balise porteuse doit survivre : on n'assainit pas en supprimant tout */
    bon = bon && r.balise === c.garde && r.contientScript === false;
    ok('charge neutralisée — ' + c.nom, bon,
       JSON.stringify({ attrs: r.attrs, balise: r.balise, img: r.contientImg }));
  });

  /* ── 2. les fragments légitimes survivent ── */
  const legit = await page.evaluate((cas) => {
    return cas.map(c => {
      const html = mdToHtml(c.src);
      const d = document.createElement('div'); d.innerHTML = html;
      const el = d.querySelector(c.exige.tag);
      return { nom: c.nom, html: html.slice(0, 160),
        trouve: !!el,
        attrs: el ? Array.from(el.attributes).map(a => a.name) : [],
        texte: el ? (el.textContent || '').trim() : '' };
    });
  }, LEGITIMES);

  LEGITIMES.forEach((c, i) => {
    const r = legit[i];
    const manquants = c.exige.attrs.filter(a => r.attrs.indexOf(a) < 0);
    const bon = r.trouve && manquants.length === 0 && r.texte.indexOf(c.exige.texte) >= 0;
    ok('fragment légitime préservé — ' + c.nom, bon,
       JSON.stringify({ manquants, texte: r.texte, html: r.html }));
  });

  /* ── 3. aucune charge n'a pu s'exécuter pendant les tests ── */
  const pwn = await page.evaluate(() => !!(window.__pwn));
  ok('aucune charge ne s\'est exécutée pendant le banc', pwn === false, 'pwn=' + pwn);

  ok('aucune erreur JavaScript', erreurs.length === 0, erreurs.slice(0, 3).join(' | '));
  console.log('\nBANC V726 : ' + ok_n + ' OK / ' + ko_n + ' ECHEC');
  await browser.close();
  process.exit(ko_n ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
