<script id="v713-arabe">
/* ═══ v713 — ONGLET ARABE : TRADUCTEUR + DICTIONNAIRE ═══
   Reprend la logique du fichier « Traducteur & Dictionnaire Arabe » fourni,
   SANS CDN externe et SANS MyMemory :
   · translittération embarquée (FR / EN) ;
   · 🌐 LOCAL  → LibreTranslate déjà intégré (__LT + mémoire __theoTM) ;
   · ✨ IA     → modèle actif via callLLM, même cache de traduction ;
   · dictionnaire → API optionnelle, repli IA structuré.
   🔴 Aucun bouton dans .header-controls (v597/v598). */
(function () {
  'use strict';
  var VERSION = 713;
  var MAX_WORDS = 30;
  var LS_DICT = 'theo_v713_dict';
  var DICT = {};
  try { DICT = JSON.parse(localStorage.getItem(LS_DICT) || '{}') || {}; } catch (e) { DICT = {}; }
  var LANGS = { fr: 'français', en: 'anglais', es: 'espagnol', de: 'allemand' };

  var MAP_FR = {
    'ا':'a','أ':'a','إ':'i','آ':'â','ب':'b','ت':'t','ث':'th','ج':'dj','ح':'ḥ','خ':'kh',
    'د':'d','ذ':'dh','ر':'r','ز':'z','س':'s','ش':'ch','ص':'ṣ','ض':'ḍ','ط':'ṭ','ظ':'ẓ',
    'ع':'ʿ','غ':'gh','ف':'f','ق':'q','ك':'k','ل':'l','م':'m','ن':'n','ه':'h','و':'ou',
    'ي':'y','ى':'â','ة':'a','ء':'ʾ','ئ':'ʾ','ؤ':'ʾ','َ':'a','ُ':'ou','ِ':'i','ّ':'(double)','ْ':''
  };
  var MAP_EN = {
    'ا':'a','أ':'a','إ':'i','آ':'ā','ب':'b','ت':'t','ث':'th','ج':'j','ح':'ḥ','خ':'kh',
    'د':'d','ذ':'dh','ر':'r','ز':'z','س':'s','ش':'sh','ص':'ṣ','ض':'ḍ','ط':'ṭ','ظ':'ẓ',
    'ع':'ʿ','غ':'gh','ف':'f','ق':'q','ك':'k','ل':'l','م':'m','ن':'n','ه':'h','و':'u',
    'ي':'y','ى':'ā','ة':'a','ء':'ʾ','ئ':'ʾ','ؤ':'ʾ','َ':'a','ُ':'u','ِ':'i','ّ':'(double)','ْ':''
  };

  function ech(x) {
    return String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function translit(word, style) {
    var s = String(word == null ? '' : word);
    if (s && typeof window.transliterateArabic === 'function') {
      try { var r = window.transliterateArabic(s, style === 'en' ? 'en' : 'fr'); if (r && r !== s) return String(r); } catch (e) {}
    }
    var map = style === 'en' ? MAP_EN : MAP_FR, out = '';
    for (var i = 0; i < s.length; i++) out += map[s.charAt(i)] || s.charAt(i);
    return out;
  }
  function splitWords(text) {
    return String(text == null ? '' : text)
      .replace(/[.,!?;:()\[\]{}"']/g, ' ')
      .replace(/[،؛؟]/g, ' ')
      .replace(/\s+/g, ' ').trim().split(' ').filter(function (w) { return w.length > 0; });
  }
  function tmGet(text, lang) {
    try { return (window.__theoTM && window.__theoTM.get(text, lang)) || null; } catch (e) { return null; }
  }
  function tmPut(text, lang, value) {
    try { if (window.__theoTM) window.__theoTM.put(text, lang, value); } catch (e) {}
  }
  function cfgActif() {
    try {
      if (typeof resolveModelConfig === 'function' && typeof state !== 'undefined' && state) {
        return resolveModelConfig(state.model);
      }
    } catch (e) {}
    return null;
  }
  function nomLangue(code) { return LANGS[code] || String(code || 'français'); }

  async function traduireLocal(text, cible) {
    var t = tmGet(text, cible);
    if (t) return t;
    if (!window.__LT || typeof window.__LT.resolve !== 'function') throw new Error('LibreTranslate indisponible');
    var ep = await window.__LT.resolve();
    if (!ep) throw new Error('LibreTranslate non démarré');
    var r = await fetch(String(ep).replace(/\/$/, '') + '/translate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: text, source: 'auto', target: cible, format: 'text' })
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    var d = await r.json();
    var out = String((d && d.translatedText) || '').trim();
    if (!out) throw new Error('traduction vide');
    tmPut(text, cible, out);
    return out;
  }

  async function traduireIA(text, cible) {
    var t = tmGet(text, cible);
    if (t) return t;
    var cfg = cfgActif();
    if (!cfg || !cfg.apiKey) throw new Error('Aucun modèle IA configuré');
    var prompt = 'Traduis en ' + nomLangue(cible) + ' ce texte arabe. ' +
      'Conserve intégralement le sens, les noms propres et les références. ' +
      'Rends uniquement la traduction, sans commentaire.\n\n' + text;
    var out = String(await window.callLLM(cfg, [{ role: 'user', content: prompt }], { temperature: 0.2 }) || '').trim();
    if (out.indexOf('```') === 0) out = out.replace(/^```[a-z]*\n?/, '').replace(/```$/, '').trim();
    if (!out) throw new Error('traduction IA vide');
    tmPut(text, cible, out);
    return out;
  }

  function extraireJson(txt) {
    var s = String(txt || '').trim().replace(/^```[a-z]*\n?/, '').replace(/```$/, '').trim();
    var a = s.indexOf('{'), b = s.lastIndexOf('}');
    if (a < 0 || b <= a) throw new Error('réponse IA non JSON');
    return JSON.parse(s.slice(a, b + 1));
  }

  async function dictionnaire(query, apiUrl) {
    var q = String(query || '').trim();
    if (!q) throw new Error('Mot vide');
    var cle = 'ar|' + q;
    if (DICT[cle]) return DICT[cle];
    var base = String(apiUrl || '').trim().replace(/\/$/, '');
    if (base) {
      try {
        var r = await fetch(base + '/lookup?q=' + encodeURIComponent(q), { signal: AbortSignal.timeout(8000) });
        if (r.ok) {
          var j = await r.json();
          var entree = { source: 'api', brut: j, racine: j.root || '—', sens: [] };
          var list = j.entries || j.results || (Array.isArray(j) ? j : [j]);
          (list || []).slice(0, 10).forEach(function (e) {
            (e.senses || e.meanings || e.translations || []).forEach(function (s) {
              entree.sens.push({ fr: s.english || s.translation || s.def || s.gloss || '—',
                pos: s.pos || s.part_of_speech || '' });
            });
          });
          DICT[cle] = entree;
          try { localStorage.setItem(LS_DICT, JSON.stringify(DICT)); } catch (e2) {}
          return entree;
        }
      } catch (e) { /* repli IA */ }
    }
    var cfg = cfgActif();
    if (!cfg || !cfg.apiKey) throw new Error('API dictionnaire injoignable et aucun modèle IA configuré');
    var prompt = 'Tu es lexicographe arabe. Pour le mot ' + q + ', réponds UNIQUEMENT en JSON : ' +
      '{"racine":"...","sens":[{"fr":"...","pos":"...","exemple":"..."}],"note":"..."}. ' +
      'Donne 1 à 5 sens, en français, sans commentaire hors JSON.';
    var txt = String(await window.callLLM(cfg, [{ role: 'user', content: prompt }], { temperature: 0.15 }) || '');
    var o = extraireJson(txt);
    var sortie = { source: 'ia', racine: o.racine || '—', sens: Array.isArray(o.sens) ? o.sens : [], note: o.note || '' };
    DICT[cle] = sortie;
    try { localStorage.setItem(LS_DICT, JSON.stringify(DICT)); } catch (e3) {}
    return sortie;
  }

  function css() {
    return '.v713-modal{position:fixed;inset:0;z-index:99992;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.62)}'
      + '.v713-modal.on{display:flex}.v713-box{width:min(900px,94vw);max-height:88vh;overflow:auto;background:var(--bg,#111);'
      + 'color:var(--text,#ddd);border:1px solid var(--border,#445);border-radius:12px;padding:18px}'
      + '.v713-box h3{margin:0 0 10px;font-size:16px}.v713-tabs{display:flex;gap:8px;margin-bottom:12px}'
      + '.v713-tabs button{cursor:pointer;padding:6px 12px;border-radius:6px;border:1px solid var(--border,#445);'
      + 'background:var(--bg-dark,#0b0b0b);color:var(--text,#ddd);font-size:12px}'
      + '.v713-tabs button.on{border-color:var(--cyan,#4f8ef7);color:var(--cyan,#4f8ef7)}'
      + '.v713-zone{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0}'
      + '.v713-zone label{font-size:12px;opacity:.85}.v713-zone select,.v713-zone input,.v713-box textarea{'
      + 'background:var(--bg-dark,#0b0b0b);color:var(--text,#ddd);border:1px solid var(--border,#445);'
      + 'border-radius:6px;padding:7px;font:13px/1.5 inherit}'
      + '.v713-box textarea{width:100%;box-sizing:border-box;min-height:100px;direction:rtl}'
      + '.v713-box button.action{cursor:pointer;padding:7px 12px;border-radius:6px;border:1px solid var(--border,#445);'
      + 'background:var(--bg-dark,#0b0b0b);color:var(--text,#ddd);font-size:12px}'
      + '.v713-etat{font-size:11px;font-style:italic;opacity:.75}'
      + '.v713-table{width:100%;border-collapse:collapse;font-size:12px;margin-top:10px}'
      + '.v713-table th,.v713-table td{border-bottom:1px solid var(--border,#445);padding:8px;text-align:left}'
      + '.v713-ar{font-size:18px;direction:rtl;text-align:right}.v713-tr{font-family:var(--font-mono,monospace);color:var(--cyan,#4f8ef7)}'
      + '.v713-carte{border:1px solid var(--border,#445);border-radius:8px;padding:10px;margin:8px 0;font-size:12px;line-height:1.6}'
      + '.v713-carte b{color:var(--cyan,#4f8ef7)}';
  }

  function construireUI() {
    var hote = document.getElementById('archives-panel');
    if (!hote || document.getElementById('v713-btn')) return;
    try {
      var st = document.createElement('style'); st.id = 'v713-css';
      st.appendChild(document.createTextNode(css())); document.head.appendChild(st);
    } catch (e) {}
    var btn = document.createElement('button');
    btn.id = 'v713-btn'; btn.className = 'btn-ghost'; btn.textContent = '🔤 ARABE';
    btn.title = 'Traducteur arabe mot à mot, translittération et dictionnaire IA';
    btn.addEventListener('click', ouvrir); hote.appendChild(btn);

    var md = document.createElement('div');
    md.id = 'v713-modal'; md.className = 'v713-modal';
    md.innerHTML = '<div class="v713-box"><h3>🔤 arabe — traducteur &amp; dictionnaire</h3>'
      + '<button type="button" id="v713-close" style="float:right">✕</button>'
      + '<div class="v713-tabs"><button type="button" id="v713-tab-words" class="on">📖 Mot à mot</button>'
      + '<button type="button" id="v713-tab-dict">📚 Dictionnaire</button></div>'
      + '<div id="v713-view-words">'
      + '<div class="v713-zone"><label>Cible</label><select id="v713-target">'
      + '<option value="fr" selected>Français</option><option value="en">English</option>'
      + '<option value="es">Español</option><option value="de">Deutsch</option></select>'
      + '<label>Translittération</label><select id="v713-style">'
      + '<option value="fr" selected>Français (ch, ou, dj)</option><option value="en">English (sh, u, j)</option>'
      + '</select></div>'
      + '<textarea id="v713-input" dir="rtl" lang="ar" placeholder="اكتب أو الصق النص العربي هنا...">مرحبا بالعالم، كيف حالكم اليوم؟</textarea>'
      + '<div class="v713-zone"><button type="button" class="action" id="v713-local">🌐 LOCAL</button>'
      + '<button type="button" class="action" id="v713-ia">✨ IA</button>'
      + '<button type="button" class="action" id="v713-clear">Effacer</button>'
      + '<span class="v713-etat" id="v713-status">Prêt</span></div>'
      + '<div id="v713-results"></div></div>'
      + '<div id="v713-view-dict" hidden><div class="v713-zone">'
      + '<input id="v713-dict-q" dir="rtl" lang="ar" placeholder="Mot arabe..." style="flex:1;min-width:220px">'
      + '<button type="button" class="action" id="v713-dict-go">🔍 Chercher</button></div>'
      + '<div class="v713-zone"><label>API optionnelle</label>'
      + '<input id="v713-dict-api" placeholder="http://localhost:8000 (vide = IA)" value="" style="flex:1;min-width:220px">'
      + '</div><div id="v713-dict-results"></div></div></div>';
    document.body.appendChild(md);

    function v(id) { return (document.getElementById(id) || {}).value || ''; }
    function etat(t) { var e = document.getElementById('v713-status'); if (e) e.textContent = t; }
    function onglet(nom) {
      var mots = nom === 'words';
      document.getElementById('v713-view-words').hidden = !mots;
      document.getElementById('v713-view-dict').hidden = mots;
      document.getElementById('v713-tab-words').classList.toggle('on', mots);
      document.getElementById('v713-tab-dict').classList.toggle('on', !mots);
    }
    document.getElementById('v713-tab-words').onclick = function () { onglet('words'); };
    document.getElementById('v713-tab-dict').onclick = function () { onglet('dict'); };
    document.getElementById('v713-close').onclick = function () { md.classList.remove('on'); };
    md.onclick = function (e) { if (e.target === md) md.classList.remove('on'); };

    function rendreMots(lignes) {
      var box = document.getElementById('v713-results');
      if (!lignes.length) { box.innerHTML = '<div class="v713-etat">Aucun résultat.</div>'; return; }
      var h = '<table class="v713-table"><thead><tr><th>Arabe</th><th>Translittération</th><th>Traduction</th></tr></thead><tbody>';
      lignes.forEach(function (r) {
        h += '<tr><td class="v713-ar">' + ech(r.arabe) + '</td><td class="v713-tr">' + ech(r.translit)
          + '</td><td>' + ech(r.traduction) + '</td></tr>';
      });
      document.getElementById('v713-results').innerHTML = h + '</tbody></table>';
    }
    async function traduire(moteur) {
      var brut = v('v713-input').trim(), cible = v('v713-target') || 'fr', style = v('v713-style') || 'fr';
      if (!brut) { etat('Saisis du texte arabe.'); return; }
      var mots = splitWords(brut).slice(0, MAX_WORDS);
      if (!mots.length) { etat('Aucun mot arabe détecté.'); return; }
      etat('⏳ ' + mots.length + ' mot(s)…');
      var lignes = [];
      for (var i = 0; i < mots.length; i++) {
        var traduit = '—';
        try { traduit = await (moteur === 'ia' ? traduireIA(mots[i], cible) : traduireLocal(mots[i], cible)); }
        catch (e) { traduit = '⚠ ' + ((e && e.message) || 'erreur'); }
        lignes.push({ arabe: mots[i], translit: translit(mots[i], style), traduction: traduit });
        rendreMots(lignes);
        etat((i + 1) + '/' + mots.length + ' mot(s)');
      }
      etat('✅ ' + lignes.length + ' mot(s)');
    }
    document.getElementById('v713-local').onclick = function () { traduire('local'); };
    document.getElementById('v713-ia').onclick = function () { traduire('ia'); };
    document.getElementById('v713-clear').onclick = function () {
      document.getElementById('v713-input').value = '';
      document.getElementById('v713-results').innerHTML = '';
      etat('Prêt');
    };

    async function chercher() {
      var q = v('v713-dict-q').trim();
      if (!q) return;
      var box = document.getElementById('v713-dict-results');
      box.innerHTML = '<div class="v713-etat">⏳ Recherche…</div>';
      try {
        var d = await dictionnaire(q, v('v713-dict-api'));
        var h = '<div class="v713-carte"><b>' + ech(q) + '</b> · racine : ' + ech(d.racine || '—')
          + ' <span class="v713-etat">(' + ech(d.source || '') + ')</span>';
        (d.sens || []).forEach(function (s) {
          h += '<div>' + ech(s.fr || '—') + (s.pos ? ' <i>(' + ech(s.pos) + ')</i>' : '')
            + (s.exemple ? '<div class="v713-etat">' + ech(s.exemple) + '</div>' : '') + '</div>';
        });
        if (d.note) h += '<div class="v713-etat">' + ech(d.note) + '</div>';
        box.innerHTML = h + '</div>';
      } catch (e) {
        box.innerHTML = '<div class="v713-etat">⚠ ' + ech((e && e.message) || e) + '</div>';
      }
    }
    document.getElementById('v713-dict-go').onclick = chercher;
    document.getElementById('v713-dict-q').onkeydown = function (e) { if (e.key === 'Enter') chercher(); };
  }

  function ouvrir() {
    construireUI();
    var m = document.getElementById('v713-modal');
    if (m) m.classList.add('on');
  }
  function demarrer() { construireUI(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer);
  else setTimeout(demarrer, 0);
  setTimeout(demarrer, 900);

  window.__v713Arabe = {
    version: VERSION,
    translit: translit,
    splitWords: splitWords,
    traduireLocal: traduireLocal,
    traduireIA: traduireIA,
    dictionnaire: dictionnaire,
    ouvrir: ouvrir,
    maxWords: MAX_WORDS
  };
})();
</script>
