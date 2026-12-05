<script id="v714-dict">
/* ═══ v714 — FICHE DE DICTIONNAIRE AU MOT ═══
   Déclencheurs : clic simple sur un mot, double-clic, et bouton 🧠 de la
   bulle de sélection existante. Fiche FLOTTANTE près du mot.
   Source : LOCAL d'abord (glossaire v44, cache arabe v713), IA en repli pour
   TOUTES les langues. Aucun bouton ajouté à .header-controls. */
(function () {
  'use strict';
  var VERSION = 714;
  var LS_CACHE = 'theo_v714_dict';
  var CACHE = {};
  try { CACHE = JSON.parse(localStorage.getItem(LS_CACHE) || '{}') || {}; } catch (e) { CACHE = {}; }
  var token = 0;
  var ARABE = /[\u0600-\u06FF]/;
  var INTERDIT = 'a,button,input,textarea,select,[contenteditable="true"],#atc-bubble,#v714-card,#theo-lex-modal,.v713-modal,.v711-modal,[data-no-dict]';

  function ech(x) {
    return String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function cle(mot) { return String(mot || '').trim().toLocaleLowerCase(); }
  /* Copies défensives : sans elles, `cache.source='cache'` sur la 2e
     consultation modifiait l'objet renvoyé par la 1re (même référence). */
  function cacheGet(mot) { var e = CACHE[cle(mot)]; return e ? Object.assign({}, e) : null; }
  function cachePut(mot, entree) {
    CACHE[cle(mot)] = Object.assign({}, entree);
    var k = Object.keys(CACHE);
    if (k.length > 200) k.slice(0, k.length - 200).forEach(function (x) { delete CACHE[x]; });
    try { localStorage.setItem(LS_CACHE, JSON.stringify(CACHE)); } catch (e) {}
  }
  function cfgActif() {
    try {
      if (typeof resolveModelConfig === 'function' && typeof state !== 'undefined' && state) {
        return resolveModelConfig(state.model);
      }
    } catch (e) {}
    return null;
  }

  function motAuPoint(x, y) {
    try {
      var r = document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
      if (!r || !r.startContainer || r.startContainer.nodeType !== 3) return '';
      var t = String(r.startContainer.textContent || ''), p = r.startOffset;
      var motRe;
      try { motRe = /[^\s\p{P}\p{S}]+/u; }
      catch (e) { motRe = /[\w\u0600-\u06FF\u0590-\u05FF\u0370-\u03FF'-]+/; }
      var avant = t.slice(0, p).match(new RegExp(motRe.source + '$', motRe.flags));
      var apres = t.slice(p).match(new RegExp('^' + motRe.source, motRe.flags));
      return String(((avant ? avant[0] : '') + (apres ? apres[0] : '')) || '').trim();
    } catch (e) { return ''; }
  }
  function regexMot() {
    try { return /[^\s\p{P}\p{S}]+/u; }
    catch (e) { return /[\w\u0600-\u06FF\u0590-\u05FF\u0370-\u03FF'-]+/; }
  }
  function motDepuisElement(el) {
    /* Repli WebView / overlay : caretRangeFromPoint peut pointer ailleurs.
       On ne prend que les elements a UN seul noeud texte (mot isole). */
    try {
      if (!el || !el.childNodes || el.childNodes.length !== 1 || el.firstChild.nodeType !== 3) return '';
      var m = String(el.firstChild.textContent || '').trim().match(regexMot());
      return m ? m[0] : '';
    } catch (e) { return ''; }
  }
  function zoneInterdite(el) {
    return !!(el && el.closest && el.closest(INTERDIT));
  }

  function localEntry(mot) {
    var g = null;
    try { if (typeof window.__theoLexEntry === 'function') g = window.__theoLexEntry(mot); } catch (e) {}
    if (g) {
      g.definition = g.definition || g.def || '';
      g.source = 'local';
      return g;
    }
    try {
      var d = JSON.parse(localStorage.getItem('theo_v713_dict') || '{}');
      var e2 = d['ar|' + mot];
      if (e2) {
        return { mot: mot, langue: 'arabe', definition: (e2.sens || []).map(function (s) { return s.fr; }).join(' · '),
          racine: e2.racine || '', etymologie: '', references: '', source: 'local-arabe' };
      }
    } catch (e3) {}
    return null;
  }

  function extraireJson(txt) {
    var s = String(txt || '').trim().replace(/^```[a-z]*\n?/, '').replace(/```$/, '').trim();
    var a = s.indexOf('{'), b = s.lastIndexOf('}');
    if (a < 0 || b <= a) throw new Error('réponse IA non JSON');
    return JSON.parse(s.slice(a, b + 1));
  }

  async function aiEntry(mot) {
    var cfg = cfgActif();
    if (!cfg || !cfg.apiKey) throw new Error('Aucun modèle IA configuré');
    var prompt = 'Pour le mot ou expression « ' + mot + ' », identifie la langue et réponds UNIQUEMENT en JSON avec ' +
      'les clés : langue, forme, translitteration, definition, etymologie, racine, usage, references. ' +
      'Sois précis, concis, et signale une incertitude dans definition si besoin. ' +
      'Ne mets aucun commentaire hors JSON.';
    var txt = String(await window.callLLM(cfg, [{ role: 'user', content: prompt }], { temperature: 0.15 }) || '');
    var o = extraireJson(txt);
    return {
      mot: mot, langue: o.langue || '', forme: o.forme || mot,
      translitteration: o.translitteration || '', definition: o.definition || '',
      etymologie: o.etymologie || '', racine: o.racine || '',
      usage: o.usage || '', references: o.references || '', source: 'ia'
    };
  }

  async function entry(mot) {
    var m = String(mot || '').trim();
    if (!m) throw new Error('Mot vide');
    var cache = cacheGet(m);
    if (cache) { cache.source = 'cache'; return cache; }
    var local = localEntry(m);
    if (local) return local;
    var ai = await aiEntry(m);
    cachePut(m, ai);
    return ai;
  }

  function css() {
    return '#v714-card{position:fixed;z-index:99993;display:none;width:min(420px,92vw);max-height:70vh;overflow:auto;'
      + 'background:var(--bg-panel,var(--bg,#141a24));color:var(--text,#e8eefc);border:1px solid rgba(79,142,247,.4);'
      + 'border-radius:12px;padding:12px 14px;font-size:12.5px;line-height:1.6;box-shadow:0 14px 44px rgba(0,0,0,.5)}'
      + '#v714-card.on{display:block}#v714-card h4{margin:0 28px 6px 0;font-size:15px;color:var(--cyan,#4f8ef7)}'
      + '#v714-card .v714-src{font-size:10px;text-transform:uppercase;letter-spacing:1px;opacity:.65}'
      + '#v714-card .v714-lbl{display:block;margin-top:8px;font-size:10px;text-transform:uppercase;letter-spacing:1px;opacity:.6}'
      + '#v714-card .v714-close{position:absolute;right:8px;top:8px;cursor:pointer;background:transparent;'
      + 'border:1px solid var(--border,#445);color:inherit;border-radius:6px;width:24px;height:24px}'
      + '#v714-card .v714-acts{display:flex;gap:6px;margin-top:10px;flex-wrap:wrap}'
      + '#v714-card .v714-acts button{cursor:pointer;font-size:11px;padding:4px 8px;border-radius:6px;'
      + 'border:1px solid var(--border,#445);background:var(--bg-dark,#0b0b0b);color:inherit}';
  }
  function assure() {
    var c = document.getElementById('v714-card');
    if (c) return c;
    try {
      var st = document.createElement('style'); st.id = 'v714-css';
      st.appendChild(document.createTextNode(css())); document.head.appendChild(st);
    } catch (e) {}
    c = document.createElement('div'); c.id = 'v714-card';
    document.body.appendChild(c);
    c.addEventListener('mousedown', function (e) { e.stopPropagation(); });
    c.addEventListener('mouseup', function (e) { e.stopPropagation(); });
    c.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('button') : null;
      if (!b) return;
      e.stopPropagation();
      if (b.dataset.act === 'close') { close(); return; }
      if (b.dataset.act === 'copy') {
        try { navigator.clipboard.writeText(c.dataset.texte || ''); } catch (e2) {}
        return;
      }
      if (b.dataset.act === 'arabe' && window.__v713Arabe) {
        window.__v713Arabe.ouvrir();
        var inp = document.getElementById('v713-input');
        if (inp) inp.value = c.dataset.mot || '';
      }
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); }, true);
    return c;
  }
  function close() {
    var c = document.getElementById('v714-card');
    if (c) c.classList.remove('on');
  }
  function placer(c, rect) {
    var x = rect && typeof rect.left === 'number' ? rect.left : 40;
    var y = rect && typeof rect.top === 'number' ? rect.top : 80;
    c.style.left = Math.max(8, Math.min(x, window.innerWidth - c.offsetWidth - 8)) + 'px';
    c.style.top = Math.max(8, Math.min(y + 18, window.innerHeight - c.offsetHeight - 8)) + 'px';
  }
  function rendre(e, mot, rect) {
    var c = assure();
    c.dataset.mot = mot;
    c.dataset.texte = [mot, e.definition, e.etymologie].filter(Boolean).join('\n');
    var h = '<button type="button" class="v714-close" data-act="close">✕</button>'
      + '<div class="v714-src">' + ech(e.source || '') + '</div>'
      + '<h4>' + ech(mot) + '</h4>'
      + (e.langue ? '<div>' + ech(e.langue) + (e.forme && e.forme !== mot ? ' · ' + ech(e.forme) : '') + '</div>' : '');
    function champ(label, valeur) {
      if (!valeur) return '';
      return '<span class="v714-lbl">' + label + '</span><div>' + ech(valeur) + '</div>';
    }
    h += champ('Définition', e.definition) + champ('Étymologie', e.etymologie)
      + champ('Racine', e.racine) + champ('Translittération', e.translitteration)
      + champ('Usage', e.usage) + champ('Références', e.references);
    h += '<div class="v714-acts"><button type="button" data-act="copy">📋 Copier</button>';
    if (ARABE.test(mot)) h += '<button type="button" data-act="arabe">🔤 Onglet arabe</button>';
    h += '</div>';
    c.innerHTML = h;
    c.classList.add('on');
    placer(c, rect);
  }

  async function ouvrirMot(mot, rect) {
    var m = String(mot || '').trim();
    if (!m) return;
    var mon = ++token;
    var c = assure();
    c.dataset.mot = m;
    c.innerHTML = '<button type="button" class="v714-close" data-act="close">✕</button><div class="v714-etat">⏳ Fiche…</div>';
    c.classList.add('on'); placer(c, rect);
    var local = localEntry(m);
    if (local) { if (mon === token) rendre(local, m, rect); return local; }
    try {
      var e = await entry(m);
      if (mon === token) rendre(e, m, rect);
      return e;
    } catch (err) {
      if (mon === token) c.innerHTML = '<button type="button" class="v714-close" data-act="close">✕</button>⚠ ' + ech((err && err.message) || err);
      return null;
    }
  }

  function installer() {
    if (window.__v714Installe) return;
    window.__v714Installe = true;
    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      if (zoneInterdite(e.target)) return;
      var sel = window.getSelection();
      if (sel && !sel.isCollapsed && String(sel).trim()) return;
      var mot = motDepuisElement(e.target) || motAuPoint(e.clientX, e.clientY);
      if (mot && mot.length >= 2) ouvrirMot(mot, { left: e.clientX, top: e.clientY });
    }, false);
    document.addEventListener('dblclick', function (e) {
      if (zoneInterdite(e.target)) return;
      var sel = window.getSelection(), mot = '';
      try {
        var s = sel && String(sel).trim();
        if (s && s.length <= 40 && !/\s/.test(s)) mot = s;
      } catch (err) {}
      mot = mot || motDepuisElement(e.target) || motAuPoint(e.clientX, e.clientY);
      if (mot && mot.length >= 2) ouvrirMot(mot, { left: e.clientX, top: e.clientY });
    }, false);
  }

  window.__v714Dict = {
    version: VERSION,
    entry: entry,
    localEntry: localEntry,
    aiEntry: aiEntry,
    open: ouvrirMot,
    close: close,
    motAuPoint: motAuPoint,
    motDepuisElement: motDepuisElement,
    cache: function () { return CACHE; }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installer);
  else setTimeout(installer, 0);
  setTimeout(installer, 900);
})();
</script>
