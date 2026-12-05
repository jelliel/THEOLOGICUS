const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  await p.addInitScript(() => {
    try { localStorage.setItem('theologicus_wizard_skipped', '1'); } catch (e) {}
    try { sessionStorage.setItem('theologicus_auth', 'true'); } catch (e) {}
    const vrai = window.fetch.bind(window);
    window.fetch = function (u, i) {
      if (String(u).indexOf('mcp.shamela.ws') === -1) return vrai(u, i);
      const c = JSON.parse((i && i.body) || '{}');
      let rep;
      if (c.method === 'tools/list') {
        rep = { result: { tools: [
          { name: 'shamela_find', description: 'Search books', inputSchema: { properties: { keywords: {}, difficulty: {} } } },
          { name: 'shamela_find_scoped', description: 'Scoped search', inputSchema: { properties: { queries: {} } } },
          { name: 'shamela_open', description: 'Open page', inputSchema: { properties: { book_id: {}, page_id: {} } } },
          { name: 'shamela_open_many', description: 'Open many', inputSchema: { properties: { pages: {} } } }
        ] } };
      } else {
        rep = { result: { content: [{ type: 'text', text: JSON.stringify({
          layers: [{ results: [
            { book_id: 22665, page_id: 46, title: 'العقيدة الواسطية', author: 'ابن تيمية' },
            { book_id: 2677, page_id: 111, title: 'كنز العمال', author: 'المتقي الهندي' }
          ] }],
          evidence: { sources: [{ book_id: 22665, page_id: 46, text: 'الإيمان بالقدر خيره وشره',
            citation: { markdown: '[العقيدة الواسطية (ص ١٠٣)](https://shamela.ws/book/22665/46)' } }] }
        }) }] } };
      }
      return Promise.resolve({ ok: true, json: async () => rep });
    };
  });
  await p.goto('file:///C:/tmp/theo_repo/THEOLOGICUS.html', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await p.waitForFunction(() => !!window.__v711Shamela, null, { timeout: 60000 });
  await p.waitForTimeout(1000);
  await p.evaluate(() => { setInterval(() => { document.querySelectorAll('.setup-wizard-overlay, #auth-overlay').forEach(e => e.classList.remove('active')); }, 100); });
  await p.waitForTimeout(400);
  await p.evaluate(() => {
    document.getElementById('v711-btn').click();
    document.getElementById('v711-q').value = 'الإيمان بالقدر';
    document.getElementById('v711-chercher').click();
  });
  await p.waitForTimeout(800);
  await p.locator('#v711-modal').screenshot({ path: 'C:/tmp/theo_repo/.workbuddy-ai/artifacts/_v711/shamela-ui.png' });
  console.log('ok');
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
