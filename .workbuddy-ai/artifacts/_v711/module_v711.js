<script id="v711-shamela">
/* ═══ v711 — SHAMELA DANS THEOLOGICUS ═══
   Client MCP HTTP pour https://mcp.shamela.ws (lecture seule).
   - Catalogue intégré en secours : l'onglet OUTILS s'ouvre TOUJOURS, même
     si le WebView/desktop refuse l'appel (CORS) — v711b.
   - Transport : window.theoFetchReseau (pont natif Capacitor en secours),
     jamais un fetch nu qui meurt en « Failed to fetch » sur l'APK.
   - Catalogue distant mis en cache IndexedDB + filet localStorage.
   - Onglet « 📚 SHAMELA » dans le panneau ARCHIVES (jamais .header-controls).
   Aucune écriture distante, aucune clé requise. */
(function () {
  'use strict';
  var URL_MCP = 'https://mcp.shamela.ws';
  var CACHE_TOOLS = 'shamela_tools';
  var CACHE_DERNIER = 'shamela_dernier';
  var LS_TOOLS = 'theologicus_shamela_tools';
  var LS_DERNIER = 'theologicus_shamela_dernier';
  var _id = 0, _dernier = null, _chargerOutils = null;

  /* v711b — catalogue vérifié sur https://mcp.shamela.ws le 03/12/2026.
     Il est embarqué : l'onglet OUTILS n'a AUCUN BESOIN du réseau pour
     s'afficher. Le bouton « RECHARGER » tente seulement de le rafraîchir. */
  var CATALOGUE_BASE = [
    { name: 'shamela_find',
      description: 'Recherche dans les livres (Coran, tafsir, hadith, fiqh, usul, aqida, sira, histoire, langue). À appeler en premier ; renvoie deux couches de résultats, des extraits cités et des sources ouvertes.',
      params: ['author_queries', 'book_queries', 'category_ids', 'cursor', 'difficulty', 'field', 'keywords'] },
    { name: 'shamela_find_scoped',
      description: 'Recherche de SUIVI dans des livres, auteurs, catégories ou pages explicites. Jamais en premier appel. Renvoie des pages classées avec extraits cités et next_cursor.',
      params: ['author_ids', 'author_names', 'book_ids', 'book_names', 'category_ids', 'cursor', 'date_from', 'date_to', 'difficulty', 'exclude_phrases', 'field', 'limit', 'map_limit', 'queries', 'query', 'sort', 'within_pages'] },
    { name: 'shamela_open',
      description: 'Ouvre UNE page source : texte, citation markdown, identifiants des pages voisines et next_cursor si le passage est coupé.',
      params: ['book_id', 'cursor', 'field', 'max_chars', 'page_id'] },
    { name: 'shamela_open_many',
      description: 'Ouvre jusqu’à 8 pages sources (et 3 pages voisines chacune) dans un budget de texte. context=1 si le passage est coupé ; scope=section pour lire l’entrée entière.',
      params: ['context', 'max_total_chars', 'pages'] }
  ];

  function baseCatalogue(source, avertissement) {
    var out = CATALOGUE_BASE.map(function (t) {
      return { name: t.name, description: t.description, params: t.params.slice() };
    });
    out.__source = source || 'intégré';
    out.__avertissement = avertissement || '';
    return out;
  }
  function estNatif() {
    try {
      return !!(window.Capacitor && window.Capacitor.isNativePlatform &&
                window.Capacitor.isNativePlatform());
    } catch (e) { return false; }
  }
  function ech(x) {
    return String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function tronque(s, n) {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n - 1).replace(/[\s,;:.]*$/, '') + '…' : s;
  }
  function rpc(method, params) {
    return new Promise(function (res, rej) {
      var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      /* v711b — le pont natif peut mettre un peu plus de temps que le WebView.
         On garde une borne, mais on ne coupe plus l'appel à 15 s. */
      var t = setTimeout(function () {
        if (ctrl) { try { ctrl.abort(); } catch (e) {} }
        rej(new Error('délai dépassé'));
      }, 30000);
      var init = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream' },
        body: JSON.stringify({ jsonrpc: '2.0', id: ++_id, method: method, params: params || {} }),
        signal: ctrl ? ctrl.signal : undefined,
        __theoDelaiMs: 25000
      };
      /* v711b — fetch nu = « Failed to fetch » sur WebView/APK dès qu'il y a
         CORS. theoFetchReseau rejoue alors via NetBridge/CapacitorHttp. */
      var transport = (typeof window.theoFetchReseau === 'function')
        ? window.theoFetchReseau : window.fetch;
      transport.call(window, URL_MCP, init).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }).then(function (d) {
        clearTimeout(t);
        if (d && d.error) throw new Error(d.error.message || 'erreur MCP');
        res(d);
      }).catch(function (e) { clearTimeout(t); rej(e); });
    });
  }
  async function call(tool, args) {
    var d = await rpc('tools/call', { name: tool, arguments: args || {} });
    var out = '';
    ((d.result && d.result.content) || []).forEach(function (c) {
      if (c && c.type === 'text' && c.text) out += c.text;
    });
    return out;
  }
  function lireLs(k) {
    try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; }
  }
  function ecrireLs(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {}
    try {
      if (typeof db !== 'undefined' && db && db.put) {
        db.put('settings', { id: k === LS_TOOLS ? CACHE_TOOLS : CACHE_DERNIER, value: v }).catch(function () {});
      }
    } catch (e) {}
  }
  function hydrater() {
    try {
      if (localStorage.getItem(LS_TOOLS)) return;
      if (typeof db === 'undefined' || !db || !db.get) return;
      db.get('settings', CACHE_TOOLS).then(function (r) {
        if (r && r.value) localStorage.setItem(LS_TOOLS, JSON.stringify(r.value));
      }).catch(function () {});
    } catch (e) {}
  }
  setTimeout(hydrater, 900);

  async function catalogue(force) {
    if (!force) {
      var c = lireLs(LS_TOOLS);
      if (c && c.length) {
        c.__source = 'cache';
        return c;
      }
      /* v711b — plus aucun appel réseau pour SIMPLEMENT AFFICHER les outils. */
      return baseCatalogue('intégré');
    }
    try {
      var d = await rpc('tools/list', {});
      var out = ((d.result && d.result.tools) || []).map(function (t) {
        return { name: t.name, description: String(t.description || '').slice(0, 1200),
          params: Object.keys((t.inputSchema && t.inputSchema.properties) || {}) };
      });
      if (!out.length) return baseCatalogue('intégré', 'catalogue distant vide');
      ecrireLs(LS_TOOLS, out);
      out.__source = 'serveur';
      return out;
    } catch (e) {
      return baseCatalogue('intégré', (e && e.message) || String(e));
    }
  }

  async function rechercher(q) {
    var txt = await call('shamela_find', { keywords: [String(q || '').trim()], difficulty: 'easy' });
    var o = JSON.parse(txt || '{}');
    var index = {};
    function ajoute(r) {
      if (!r || !r.book_id) return;
      var k = r.book_id + ':' + r.page_id;
      if (!index[k]) index[k] = { book_id: r.book_id, page_id: r.page_id,
        title: r.title || '', author: r.author || '', preview: '', citation: '', text: '' };
      if (r.preview && !index[k].preview) index[k].preview = String(r.preview);
    }
    ((o.layers || []).forEach ? o.layers : []).forEach(function (l) {
      (l.results || []).forEach(ajoute);
    });
    var src = (o.evidence && o.evidence.sources) || [];
    src.forEach(function (s) {
      var k = s.book_id + ':' + s.page_id;
      if (!index[k]) index[k] = { book_id: s.book_id, page_id: s.page_id, title: '', author: '', preview: '', citation: '', text: '' };
      if (s.citation && s.citation.markdown) index[k].citation = s.citation.markdown;
      if (s.text && !index[k].text) index[k].text = String(s.text);
    });
    var livres = Object.keys(index).map(function (k) { return index[k]; });
    _dernier = { question: String(q || ''), livres: livres, total: livres.length, ts: Date.now() };
    ecrireLs(LS_DERNIER, _dernier);
    return _dernier;
  }

  function css() {
    return '.v711-modal{position:fixed;inset:0;z-index:99991;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.62)}'
      + '.v711-modal.on{display:flex}.v711-box{width:min(860px,94vw);max-height:88vh;overflow:auto;background:var(--bg,#111);'
      + 'color:var(--text,#ddd);border:1px solid var(--border,#445);border-radius:12px;padding:18px}'
      + '.v711-box h3{margin:0 0 10px;font-size:16px}.v711-tabs{display:flex;gap:8px;margin-bottom:12px}'
      + '.v711-tabs button{cursor:pointer;padding:6px 12px;border-radius:6px;border:1px solid var(--border,#445);'
      + 'background:var(--bg-dark,#0b0b0b);color:var(--text,#ddd);font-size:12px}'
      + '.v711-tabs button.on{border-color:var(--cyan,#4f8ef7);color:var(--cyan,#4f8ef7)}'
      + '.v711-box input{width:100%;box-sizing:border-box;background:var(--bg-dark,#0b0b0b);color:var(--text,#ddd);'
      + 'border:1px solid var(--border,#445);border-radius:6px;padding:8px;font:13px/1.5 inherit}'
      + '.v711-btns{display:flex;gap:8px;align-items:center;margin:10px 0;flex-wrap:wrap}'
      + '.v711-btns button{cursor:pointer;padding:6px 10px;border-radius:6px;border:1px solid var(--border,#445);'
      + 'background:var(--bg-dark,#0b0b0b);color:var(--text,#ddd);font-size:12px}'
      + '.v711-carte{border:1px solid var(--border,#445);border-radius:8px;padding:10px;margin:8px 0;background:rgba(127,127,127,.06)}'
      + '.v711-carte b{color:var(--cyan,#4f8ef7)}.v711-carte p{margin:6px 0 0;font-size:12px;line-height:1.5;opacity:.85}'
      + '.v711-carte a{color:var(--cyan,#4f8ef7)}.v711-etat{font-size:11px;font-style:italic;opacity:.75}'
      + '.v711-outil{border-left:3px solid var(--cyan,#4f8ef7);padding:6px 10px;margin:8px 0;font-size:12px;line-height:1.5}';
  }

  function construireUI() {
    var hote = document.getElementById('archives-panel');
    if (!hote || document.getElementById('v711-btn')) return;
    try {
      var st = document.createElement('style'); st.id = 'v711-css';
      st.appendChild(document.createTextNode(css())); document.head.appendChild(st);
    } catch (e) {}
    var btn = document.createElement('button');
    btn.id = 'v711-btn'; btn.className = 'btn-ghost';
    btn.textContent = '📚 SHAMELA';
    btn.title = 'MCP Shamela — livres et outils de recherche';
    btn.addEventListener('click', ouvrir);
    hote.appendChild(btn);

    var md = document.createElement('div');
    md.id = 'v711-modal'; md.className = 'v711-modal';
    md.innerHTML = '<div class="v711-box"><h3>📚 المكتبة الشاملة — Shamela</h3>'
      + '<button type="button" id="v711-close" style="float:right">✕</button>'
      + '<div class="v711-tabs"><button type="button" id="v711-tab-livres" class="on">📖 Livres</button>'
      + '<button type="button" id="v711-tab-outils">🧰 Outils MCP</button></div>'
      + '<div id="v711-view-livres"><label>Recherche dans les livres (arabe de préférence)</label>'
      + '<input id="v711-q" placeholder="Ex : الإيمان بالقدر">'
      + '<div class="v711-btns"><button type="button" id="v711-chercher">CHERCHER</button>'
      + '<span class="v711-etat" id="v711-etat">Serveur : ' + ech(URL_MCP) + '</span></div>'
      + '<div id="v711-resultats"></div></div>'
      + '<div id="v711-view-outils" hidden><div class="v711-btns">'
      + '<button type="button" id="v711-recharge">↻ RECHARGER LE CATALOGUE</button></div>'
      + '<div id="v711-outils"><div class="v711-etat">Chargement du catalogue…</div></div></div></div>';
    document.body.appendChild(md);

    function v(id) { return (document.getElementById(id) || {}).value || ''; }
    function etat(t) { var e = document.getElementById('v711-etat'); if (e) e.textContent = t; }
    function onglet(nom) {
      var l = nom === 'livres';
      document.getElementById('v711-view-livres').hidden = !l;
      document.getElementById('v711-view-outils').hidden = l;
      document.getElementById('v711-tab-livres').classList.toggle('on', l);
      document.getElementById('v711-tab-outils').classList.toggle('on', !l);
    }
    document.getElementById('v711-tab-livres').onclick = function () { onglet('livres'); };
    document.getElementById('v711-tab-outils').onclick = function () { onglet('outils'); };
    document.getElementById('v711-close').onclick = function () { md.classList.remove('on'); };
    md.onclick = function (e) { if (e.target === md) md.classList.remove('on'); };

    function lienHtml(s) {
      var m = String(s || '').match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
      if (m) return '<a href="' + ech(m[2]) + '" target="_blank" rel="noopener">' + ech(m[1]) + '</a>';
      return ech(s || '');
    }
    function rendreResultats(r) {
      var box = document.getElementById('v711-resultats');
      if (!box) return;
      if (!r || !r.livres.length) { box.innerHTML = '<div class="v711-etat">Aucun résultat.</div>'; return; }
      box.innerHTML = r.livres.slice(0, 25).map(function (b) {
        var lien = b.citation || ('[Livre ' + b.book_id + '](https://shamela.ws/book/' + b.book_id + '/' + b.page_id + ')');
        return '<div class="v711-carte"><b>' + ech(b.title || ('Livre ' + b.book_id)) + '</b>'
          + (b.author ? ' — ' + ech(b.author) : '')
          + '<div class="v711-etat">Livre ' + b.book_id + ' · page ' + b.page_id + '</div>'
          + '<p>' + ech(tronque(b.preview || b.text, 420)) + '</p>'
          + '<p>' + lienHtml(lien) + '</p></div>';
      }).join('');
    }
    async function chercher() {
      var q = v('v711-q').trim();
      if (!q) { etat('Entre un mot ou une phrase à chercher.'); return; }
      etat('⏳ Recherche…');
      try { var r = await rechercher(q); rendreResultats(r); etat(r.total + ' résultat(s) pour « ' + q + ' »'); }
      catch (e) {
        var m = (e && e.message) || String(e);
        etat('ERREUR : ' + m + (estNatif()
          ? ' — le relais natif n’a pas répondu, vérifie la connexion.'
          : ' — la recherche exige l’APK ou WorkBuddy (CORS sur desktop).'));
      }
    }
    document.getElementById('v711-chercher').onclick = chercher;
    document.getElementById('v711-q').onkeydown = function (e) { if (e.key === 'Enter') chercher(); };

    function rendreOutils(ts) {
      var box = document.getElementById('v711-outils');
      if (!box) return;
      var note = ts.__source === 'serveur'
        ? 'Catalogue à jour depuis ' + ech(URL_MCP)
        : (ts.__avertissement
          ? 'Catalogue intégré — actualisation indisponible (' + ech(tronque(ts.__avertissement, 90)) + ')'
          : 'Catalogue intégré — disponible même sans réseau');
      box.innerHTML = '<div class="v711-etat">' + note + '</div>' + ts.map(function (t) {
        return '<div class="v711-outil"><b>' + ech(t.name) + '</b><br>'
          + ech(tronque(t.description, 320)) + '<br>'
          + '<span class="v711-etat">params : ' + ech((t.params || []).join(', ') || 'aucun') + '</span></div>';
      }).join('');
    }
    async function chargerOutils(force) {
      var box = document.getElementById('v711-outils');
      if (!box) return;
      if (force) box.innerHTML = '<div class="v711-etat">Actualisation du catalogue…</div>';
      try { rendreOutils(await catalogue(!!force)); }
      catch (e) { rendreOutils(baseCatalogue('intégré', (e && e.message) || String(e))); }
    }
    document.getElementById('v711-recharge').onclick = function () { chargerOutils(true); };
    _chargerOutils = chargerOutils;

    var memo = lireLs(LS_DERNIER);
    if (memo) rendreResultats(memo);
    rendreOutils(baseCatalogue('intégré'));
  }
  function ouvrir() {
    construireUI();
    var m = document.getElementById('v711-modal');
    if (m) { m.classList.add('on'); if (_chargerOutils) _chargerOutils(false); }
  }
  function demarrer() { construireUI(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer);
  else setTimeout(demarrer, 0);
  setTimeout(demarrer, 900);

  window.__v711Shamela = {
    version: 711,
    url: URL_MCP,
    rpc: rpc,
    call: call,
    catalogue: catalogue,
    catalogueBase: baseCatalogue,
    rechercher: rechercher,
    ouvrir: ouvrir,
    dernier: function () { return _dernier; }
  };
})();
</script>
