/* v711 — SHAMELA MCP DANS THEOLOGICUS.
   Vérifie : bouton dans ARCHIVES (jamais .header-controls), onglets Livres/
   Outils, catalogue d'outils mis en cache IDB+localStorage, recherche
   renvoyant livres/auteurs/citations, aucun en-tête d'authentification.
   Contrôle négatif : build pré-v711 → module absent. */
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
    try { localStorage.setItem('theologicus_wizard_skipped', '1'); } catch (e) {}
    window.__shamelaAppels = [];
    const vrai = window.fetch.bind(window);
    window.fetch = function (url, init) {
      if (String(url).indexOf('mcp.shamela.ws') === -1) return vrai(url, init);
      if (window.__shamelaPanne) return Promise.reject(new Error('Failed to fetch'));
      var corps = JSON.parse((init && init.body) || '{}');
      window.__shamelaAppels.push({ method: corps.method, headers: (init.headers || {}), tool: corps.params && corps.params.name });
      var rep;
      if (corps.method === 'tools/list') {
        rep = { result: { tools: [
          { name: 'shamela_find', description: 'Search books', inputSchema: { properties: { keywords: {}, difficulty: {} } } },
          { name: 'shamela_find_scoped', description: 'Scoped search', inputSchema: { properties: { queries: {} } } },
          { name: 'shamela_open', description: 'Open page', inputSchema: { properties: { book_id: {}, page_id: {} } } },
          { name: 'shamela_open_many', description: 'Open many', inputSchema: { properties: { pages: {} } } }
        ] } };
      } else {
        rep = { result: { content: [{ type: 'text', text: JSON.stringify({
          notice: 'source data', layers: [{ key: 'main', results: [
            { book_id: 22665, page_id: 46, title: 'العقيدة الواسطية', author: 'ابن تيمية' },
            { book_id: 2677, page_id: 111, title: 'كنز العمال', author: 'المتقي الهندي' }
          ] }],
          evidence: { sources: [{ book_id: 22665, page_id: 46, text: 'الإيمان بالقدر',
            citation: { markdown: '[العقيدة الواسطية (ص ١٠٣)](https://shamela.ws/book/22665/46)' } }] },
          next_cursor: null
        }) }] } };
      }
      return Promise.resolve({ ok: true, json: async function () { return rep; } });
    };
  });
  await page.goto(HTML, { waitUntil: 'domcontentloaded', timeout: 180000 });
  let charge = false;
  try { await page.waitForFunction(() => !!window.__v711Shamela, null, { timeout: 60000 }); charge = true; } catch (e) {}
  ok('module v711 chargé (contrôle négatif : absent sur l’ancien build)', charge);
  if (!charge) {
    console.log('\nBANC V711 : ' + ok_n + ' OK / ' + ko_n + ' ECHEC');
    await browser.close(); process.exit(1);
  }
  await page.waitForTimeout(1200);

  const ui = await page.evaluate(() => {
    const b = document.getElementById('v711-btn'), m = document.getElementById('v711-modal');
    return { bouton: !!b, archives: !!(b && b.closest('#archives-panel')),
      header: !!(b && b.closest('.header-controls')), modale: !!m,
      onglets: !!(m && document.getElementById('v711-tab-livres') && document.getElementById('v711-tab-outils')),
      recherche: !!(m && document.getElementById('v711-q')) };
  });
  ok('bouton dans ARCHIVES, jamais dans .header-controls', ui.bouton && ui.archives && !ui.header, JSON.stringify(ui));
  ok('modale avec deux onglets Livres / Outils et champ de recherche', ui.modale && ui.onglets && ui.recherche);

  /* v711b — l'onglet OUTILS doit s'ouvrir SANS réseau : catalogue intégré. */
  const horsLigne = await page.evaluate(async () => {
    window.__shamelaPanne = true;
    const avant = window.__shamelaAppels.length;
    document.getElementById('v711-btn').click();
    document.getElementById('v711-tab-outils').click();
    await new Promise(r => setTimeout(r, 120));
    const box = document.getElementById('v711-outils');
    const ts = await window.__v711Shamela.catalogue(false);
    const r = { n: box.querySelectorAll('.v711-outil').length,
      note: box.textContent.slice(0, 160), source: ts.__source,
      appels: window.__shamelaAppels.length - avant };
    window.__shamelaPanne = false;
    document.getElementById('v711-close').click();
    return r;
  });
  ok('Outils MCP s’affichent même si fetch échoue (Failed to fetch)',
     horsLigne.n === 4 && /Catalogue intégré/.test(horsLigne.note) && horsLigne.appels === 0,
     JSON.stringify(horsLigne));
  ok('catalogue intégré utilisé sans appel réseau', horsLigne.source === 'intégré', String(horsLigne.source));

  /* Le RECHARGER, lui, passe par theoFetchReseau (pont natif sur APK). */
  const cat = await page.evaluate(async () => {
    const orig = window.theoFetchReseau;
    let spion = 0;
    if (typeof orig === 'function') {
      window.theoFetchReseau = function (u, i) { spion++; return orig(u, i); };
    }
    const ts = await window.__v711Shamela.catalogue(true);
    window.theoFetchReseau = orig;
    const cached = JSON.parse(localStorage.getItem('theologicus_shamela_tools') || 'null');
    const cfg = await db.get('settings', 'shamela_tools');
    return { n: ts.length, noms: ts.map(t => t.name), source: ts.__source, spion: spion,
      transport: typeof orig === 'function', cache: cached ? cached.length : 0,
      idb: cfg ? (cfg.value || []).length : 0 };
  });
  ok('catalogue : 4 outils MCP officiels', cat.n === 4 && cat.noms.indexOf('shamela_find') !== -1 &&
     cat.noms.indexOf('shamela_open_many') !== -1, cat.noms.join(','));
  ok('rechargement via theoFetchReseau (secours natif APK)', cat.transport && cat.spion === 1,
     'spion=' + cat.spion + ' source=' + cat.source);
  ok('catalogue persisté dans localStorage et IndexedDB', cat.cache === 4 && cat.idb === 4, JSON.stringify(cat));

  const cherche = await page.evaluate(async () => {
    document.getElementById('v711-q').value = 'الإيمان بالقدر';
    document.getElementById('v711-chercher').click();
    await new Promise(r => setTimeout(r, 500));
    const box = document.getElementById('v711-resultats');
    const txt = box.textContent;
    const liens = Array.from(box.querySelectorAll('a')).map(a => a.href);
    const r = await window.__v711Shamela.rechercher('الإيمان بالقدر');
    return { txt: txt.slice(0, 300), total: r.total, premier: r.livres[0],
      liens: liens, dernier: JSON.parse(localStorage.getItem('theologicus_shamela_dernier') || 'null') };
  });
  ok('recherche : livres, auteurs et pages affichés',
     cherche.total >= 2 && /العقيدة الواسطية/.test(cherche.txt) && /كنز العمال/.test(cherche.txt), cherche.txt.slice(0, 160));
  ok('citation shamela.ws conservée et cliquable', cherche.liens.some(h => /shamela\.ws\/book\//.test(h)), cherche.liens.slice(0,2).join(' | '));
  ok('dernière recherche mise en cache', !!cherche.dernier && cherche.dernier.livres.length >= 2);

  const ap = await page.evaluate(() => window.__shamelaAppels);
  ok('appels MCP sans authentification',
     ap.length > 0 && ap.every(a => !a.headers || !a.headers.Authorization), JSON.stringify(ap.slice(0, 2)));
  ok('aucune erreur JavaScript', erreurs.length === 0, erreurs.slice(0, 3).join(' | '));

  console.log('\nBANC V711 : ' + ok_n + ' OK / ' + ko_n + ' ECHEC');
  await browser.close();
  process.exit(ko_n ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
