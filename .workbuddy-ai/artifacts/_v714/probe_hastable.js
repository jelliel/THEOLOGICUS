const path = require('path');
const { chromium } = require('playwright');
const RACINE = path.resolve(process.env.BENCH_ROOT || path.resolve(__dirname, '../../..'));
const H = require(path.join(RACINE, 'tools', 'bench_common.js'));
const HTML = 'file:///' + path.join(RACINE, 'THEOLOGICUS.html').replace(/\\/g, '/');
(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.addInitScript(() => { try { localStorage.setItem('theologicus_wizard_skipped','1'); localStorage.setItem('theo_sync_on_v1','0'); } catch(e){} });
  await page.goto(HTML, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await H.adminLogin(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__v714Dict, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => {
    const d = document.createElement('div');
    d.className = 'message assistant msg-enter has-table';
    document.body.appendChild(d);
    const pieces = ['[class*="tab"]','[class*="nav"]','[class*="menu"]','[role]','[class~="tab"]','[class*="tab-"]','[class*="tabs"]'];
    const out = {};
    pieces.forEach(function (s) { try { out[s] = d.matches(s); } catch (e) { out[s] = 'err'; } });
    /* combien d'elements reels de l'app portent une classe contenant "tab" sans etre un onglet ? */
    let faux = [];
    document.querySelectorAll('[class*="tab"]').forEach(function (el) {
      const cl = typeof el.className === 'string' ? el.className : '';
      if (!/tab-|tabs|tabbar|(^|\s)tab(\s|$)/.test(cl)) faux.push(el.tagName.toLowerCase() + '.' + cl.split(' ').slice(0,2).join('.'));
    });
    let fauxNav = [];
    document.querySelectorAll('[class*="nav"]').forEach(function (el) {
      const cl = typeof el.className === 'string' ? el.className : '';
      if (!/nav-|navbar|(^|\s)nav(\s|$)|navigation/.test(cl)) fauxNav.push(el.tagName.toLowerCase() + '.' + cl.split(' ').slice(0,2).join('.'));
    });
    d.remove();
    return { matches: out, fauxTab: faux.slice(0, 12), nbFauxTab: faux.length, fauxNav: fauxNav.slice(0, 8), nbFauxNav: fauxNav.length };
  });
  console.log(JSON.stringify(r, null, 2));
  await browser.close();
})();
