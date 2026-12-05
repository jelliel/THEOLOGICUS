
/* ═══ v714 / v718 — FICHE DE DICTIONNAIRE AU MOT ═══
   Déclencheurs : DOUBLE-CLIC (détecté à la main, cf. v718) et bouton 🧠 de la
   bulle de sélection existante. Fiche FLOTTANTE près du mot, jamais SUR le mot.
   Source : LOCAL d'abord (glossaire v44, cache arabe v713), IA en repli pour
   TOUTES les langues. Aucun bouton ajouté à .header-controls.

   v718 — trois défauts mesurés en session réelle (pas en banc synthétique) :
   1. `dblclick` n'est PAS émis par tous les hôtes (WebView Android, certaines
      fenêtres pywebview). Le double-clic est donc détecté à la main sur
      `pointerup` : deux appuis rapprochés dans le temps ET dans l'espace.
      `dblclick` reste branché en secours, avec un garde anti-doublon.
   2. La fiche se posait SUR le mot (hauteur bornée à 74vh, puis `top` rabattu
      vers le haut) : tout double-clic suivant sur ce mot tombait sur la fiche
      et ne faisait plus rien. Elle se place désormais sous le mot, ou au-dessus
      s'il n'y a pas la place, avec une hauteur maximale calculée pour tenir.
   3. `motDepuisElement` renvoyait le PREMIER mot d'un élément (« Le » pour un
      paragraphe). Il refuse maintenant tout élément de plus d'un mot. */
(function () {
  'use strict';
  var VERSION = 723;
  var LS_CACHE = 'theo_v714_dict';
  var CACHE = {};
  try { CACHE = JSON.parse(localStorage.getItem(LS_CACHE) || '{}') || {}; } catch (e) { CACHE = {}; }
  var token = 0;
  var EN_COURS = {};        // déduplication : survol + clic + double-clic = 1 appel
  var PREFETCH = { timer: null, mot: '' };
  var ARABE = /[\u0600-\u06FF]/;
  /* v717 — élargi après le faux positif « ARCHIVES » : les libellés
     d'interface ne sont pas toujours dans un <button> sémantique. */
  /* 🔴 v721 — NE JAMAIS filtrer par SOUS-CHAÎNE de classe ici.
     `[class*="tab"]` correspondait à `.has-table` (« has-tab-le ») : toute
     réponse contenant un TABLEAU devenait une zone interdite, et le clic sur
     un mot y était refusé. Mesuré sur `div.message.assistant.has-table` →
     `matches('[class*="tab"]') === true`. Même piège latent avec
     `[class*="nav"]` et `.canvas`.
     On s'appuie donc sur la SÉMANTIQUE : les onglets, menus et barres sont des
     `<button>`, des `<a>` ou portent `role="tab|menu|navigation"` — tous déjà
     couverts par `[role]`. */
  var INTERDIT = 'a,button,input,textarea,select,[contenteditable="true"],[role],' +
    '#atc-bubble,#v714-card,#theo-lex-modal,.v713-modal,.v711-modal,' +
    '#archives-panel,#v159-media-panel,' +
    '[data-tab],[data-no-dict],' +
    /* v719 — le libellé « 📚 Lexique : » qui précède une pastille de glossaire
       est un nœud texte d'UN mot : il se définissait lui-même (« Lexique »).
       La pastille elle-même reste cliquable. */
    '.theo-lex-t,' +
    /* v720 — panneaux modaux plein écran. Mesuré : survoler une option de la
       PALETTE DE COMMANDES (#v535-panel) déclenchait le préchargement, donc un
       appel réseau par option, et l'interface clignotait (backdrop-filter +
       repaint). Un modal n'est jamais une zone de lecture : on l'exclut. */
    '#v535-panel,#v507-diag,#v180-gs,#v506-syn,[aria-modal="true"]';
  /* v719 — fenêtre du double-clic manuel. 700 ms : le réglage système de
     Windows vaut 500 ms par défaut et peut monter à 900 ; à 450 ms on
     refusait des doubles-clics parfaitement valides pour l'OS. 8 px couvre
     le tremblement de la souris entre deux appuis. */
  var DELAI_DBL = 700, TOLERANCE_PX = 8;
  var CLIC = { t: 0, x: 0, y: 0, mot: '', fait: 0, appuis: 0 };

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
    if (k.length > 500) k.slice(0, k.length - 500).forEach(function (x) { delete CACHE[x]; });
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

  function regexMot() {
    try { return /[^\s\p{P}\p{S}]+/u; }
    catch (e) { return /[\w\u0600-\u06FF\u0590-\u05FF\u0370-\u03FF'-]+/; }
  }
  function motAuPoint(x, y) {
    try {
      var r = document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
      if (!r || !r.startContainer || r.startContainer.nodeType !== 3) return '';
      var t = String(r.startContainer.textContent || ''), p = r.startOffset;
      var motRe = regexMot();
      var avant = t.slice(0, p).match(new RegExp(motRe.source + '$', motRe.flags));
      var apres = t.slice(p).match(new RegExp('^' + motRe.source, motRe.flags));
      return String(((avant ? avant[0] : '') + (apres ? apres[0] : '')) || '').trim();
    } catch (e) { return ''; }
  }
  function motDepuisElement(el) {
    /* Repli WebView / overlay : caretRangeFromPoint peut pointer ailleurs.
       On ne prend que les elements a UN seul noeud texte ET a UN seul mot.
       v718 — avant, on renvoyait `m[0]`, c.-a-d. le PREMIER mot du paragraphe
       (« Le » au lieu de « kenosis »). Un element de plusieurs mots ne dit
       rien du mot designe : on refuse. */
    try {
      if (!el || !el.childNodes || el.childNodes.length !== 1 || el.firstChild.nodeType !== 3) return '';
      var t = String(el.firstChild.textContent || '').trim();
      if (!t) return '';
      var re = regexMot();
      var tous = t.match(new RegExp(re.source, re.flags + 'g')) || [];
      return tous.length === 1 ? tous[0] : '';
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

  /* v722 — le modèle ne répond pas toujours en JSON (mesuré chez
     l'utilisateur : fiche « ⚠ réponse IA non JSON »). Une fiche doit TOUJOURS
     montrer quelque chose : on répare ce qui est réparable, puis on retombe sur
     le texte brut au lieu d'une erreur. */
  function sansFence(txt) {
    return String(txt == null ? '' : txt).trim()
      .replace(/^```[a-zA-Z0-9_-]*\s*/, '').replace(/```\s*$/, '').trim();
  }
  /* Répare les deux fautes les plus fréquentes des modèles : virgule traînante
     et retour à la ligne NON ÉCHAPPÉ à l'intérieur d'une chaîne. */
  function reparerJson(corps) {
    var out = '', dans = false, echap = false;
    for (var i = 0; i < corps.length; i++) {
      var ch = corps.charAt(i);
      if (dans) {
        if (echap) { out += ch; echap = false; continue; }
        if (ch === '\\') { out += ch; echap = true; continue; }
        if (ch === '"') { dans = false; out += ch; continue; }
        if (ch === '\n') { out += '\\n'; continue; }
        if (ch === '\r') { continue; }
        if (ch === '\t') { out += '\\t'; continue; }
        out += ch; continue;
      }
      if (ch === '"') { dans = true; out += ch; continue; }
      out += ch;
    }
    return out.replace(/,\s*([}\]])/g, '$1');
  }
  function extraireJson(txt) {
    var s = sansFence(txt);
    var a = s.indexOf('{'), b = s.lastIndexOf('}');
    if (a < 0 || b <= a) throw new Error('pas de JSON');
    var corps = s.slice(a, b + 1);
    try { return JSON.parse(corps); } catch (e) {}
    try { return JSON.parse(reparerJson(corps)); } catch (e2) {}
    throw new Error('JSON illisible');
  }

  function sansAccent(x) {
    try { return String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
    catch (e) { return String(x || '').toLowerCase(); }
  }
  function nettoieTexte(txt) {
    return sansFence(txt)
      /* Retire l'amorce du type « Voici la définition : » (elle n'apporte rien). */
      .replace(/^(voici|r[ée]ponse|r[ée]sultat|d[ée]finition)[^:\n]{0,40}:\s*/i, '')
      /* Léger nettoyage markdown : la fiche est du texte, pas du HTML. */
      .replace(/\*\*/g, '').replace(/^#{1,6}\s*/gm, '').replace(/^\s*[-*]\s+/gm, '· ')
      .replace(/\n{3,}/g, '\n\n').trim();
  }
  /* Lit un texte étiqueté « Définition : … » en champs de fiche. */
  function extraireChamps(txt) {
    var out = {}, m;
    var re = /(d[ée]finition|[ée]tymologie|langue|racine|usage|r[ée]f[ée]rences|translitt[ée]ration)\s*:\s*([^\n]+)/gi;
    while ((m = re.exec(String(txt || '')))) {
      var k = sansAccent(m[1]).replace(/[^a-z]/g, '');
      out[k] = (out[k] ? out[k] + ' ' : '') + m[2].trim();
    }
    return { definition: out.definition || '', etymologie: out.etymologie || '',
      langue: out.langue || '', racine: out.racine || '', usage: out.usage || '',
      references: out.references || '', translitteration: out.translitteration || '' };
  }
  async function demandeIA(cfg, prompt, maxTokens) {
    var brut = await window.callLLM(cfg, [{ role: 'user', content: prompt }],
      { temperature: 0.1, max_tokens: maxTokens });
    return (brut && typeof brut === 'object') ? JSON.stringify(brut) : String(brut == null ? '' : brut).trim();
  }

  async function aiEntry(mot) {
    var cfg = cfgActif();
    if (!cfg || !cfg.apiKey) throw new Error('Aucun modèle IA configuré');
    var prompt = 'Pour le mot ou expression « ' + mot + ' », identifie la langue et réponds UNIQUEMENT en JSON avec ' +
      'les clés : langue, forme, translitteration, definition, etymologie, racine, usage, references. ' +
      'Sois précis, concis, et signale une incertitude dans definition si besoin. ' +
      'Ne mets aucun commentaire hors JSON.';
    /* v716 — réponse courte et bornée : on veut 8 champs JSON, pas une
       dissertation. max_tokens évite que le modèle remplisse son budget. */
    /* v723 — trois tentatives, de la plus riche à la plus modeste.
       Vécu : « ⚠ réponse vide ». `callLLM` renvoie bien une chaîne ; c'est le
       MODÈLE qui n'a rien rendu — un modèle de raisonnement consomme les 320
       jetons en réflexion et rend un contenu vide. On redemande alors en texte
       étiqueté, avec plus de budget, avant d'abandonner. */
    var t1 = await demandeIA(cfg, prompt, 320);
    var o = null;
    if (t1) { try { o = extraireJson(t1); } catch (e) { o = null; } }
    if (Array.isArray(o)) o = o[0];
    DIAGN.ia = { json: !!(o && typeof o === 'object'), taille: t1.length, debut: t1.slice(0, 90) };
    if (o && typeof o === 'object' && (o.definition || o.forme || o.etymologie)) {
      return {
        mot: mot, langue: o.langue || '', forme: o.forme || mot,
        translitteration: o.translitteration || '', definition: o.definition || '',
        etymologie: o.etymologie || '', racine: o.racine || '',
        usage: o.usage || '', references: o.references || '', source: 'ia'
      };
    }
    /* Repli 1 : le modèle a répondu en prose. On affiche sa réponse telle
       quelle plutôt qu'une erreur — c'est ce que l'utilisateur est venu
       chercher. */
    var prose = nettoieTexte(t1);
    if (prose) {
      return { mot: mot, langue: '', forme: mot, translitteration: '', definition: prose,
        etymologie: '', racine: '', usage: '', references: '', source: 'ia · texte' };
    }
    /* Repli 2 : réponse vide (ou illisible). Demande minimale, texte étiqueté,
       budget plus large — un modèle de raisonnement a besoin de place. */
    var t2 = await demandeIA(cfg,
      'Définis le mot « ' + mot + ' » en français. Réponds en 4 lignes maximum, au format exact :\n'
      + 'Définition : ...\nÉtymologie : ...\nLangue : ...\nRacine : ...\nAucun commentaire, aucun raisonnement.',
      600);
    DIAGN.ia = { json: false, taille: t2.length, debut: t2.slice(0, 90) };
    var ch = extraireChamps(t2);
    if (ch.definition || ch.etymologie) {
      ch.mot = mot; ch.forme = mot; ch.source = 'ia · texte';
      return ch;
    }
    var prose2 = nettoieTexte(t2);
    if (prose2) {
      return { mot: mot, langue: '', forme: mot, translitteration: '', definition: prose2,
        etymologie: '', racine: '', usage: '', references: '', source: 'ia · texte' };
    }
    throw new Error('Le modèle n\'a rien renvoyé (deux tentatives). Choisissez un modèle plus direct, sans raisonnement, dans PARAMÈTRES.');
  }

  function entry(mot) {
    var m = String(mot || '').trim();
    if (!m) return Promise.reject(new Error('Mot vide'));
    var k = cle(m);
    /* Survol, clic et double-clic peuvent viser le même mot dans la même
       seconde : une seule requête, plusieurs await dessus. */
    if (EN_COURS[k]) return EN_COURS[k];
    var p = (async function () {
      var cache = cacheGet(m);
      if (cache) { cache.source = 'cache'; return cache; }
      var local = localEntry(m);
      if (local) return local;
      var ai = await aiEntry(m);
      cachePut(m, ai);
      return ai;
    })();
    EN_COURS[k] = p;
    /* 🔴 `p.finally()` crée une PROMESSE DÉRIVÉE qui rejette elle aussi :
       même avec un catch sur p, ce dérivé non attrapé levait « Aucun modèle
       IA configuré » dans TOUS les bancs. then(onOk, onErr) ne dérive rien. */
    try { p.then(function () { delete EN_COURS[k]; }, function () { delete EN_COURS[k]; }); } catch (e) {}
    return p;
  }
  function prefetch(mot) {
    var m = String(mot || '').trim();
    if (m.length < 3 || cacheGet(m) || localEntry(m)) return;
    PREFETCH.mot = m;
    clearTimeout(PREFETCH.timer);
    PREFETCH.timer = setTimeout(function () {
      /* Le préchargement est best-effort : sans clé IA, entry() REJETTE.
         Un catch est obligatoire sinon chaque survol pollue les bancs
         d'erreurs JS non gérées (CI v716 rouge sur 5 shards). */
      try {
        var p = entry(m);
        if (p && typeof p.catch === 'function') p.catch(function () {});
      } catch (e) {}
    }, 120);
  }

  function css() {
    /* Surface PROPRE : les jetons de thème de l'app sont incohérents d'un
       thème à l'autre (v130/v131). On pose une paire fond/texte fixe, mesurée
       à 14:1, au lieu d'emprunter --bg-panel/--text. */
    return '#v714-card{position:fixed;z-index:99993;display:none;width:min(440px,92vw);max-height:74vh;overflow:auto;'
      + 'background:#0b1626;color:#eaf4ff;border:1px solid #4f8ef7;'
      + 'border-radius:12px;padding:0 14px 14px;font-size:13px;line-height:1.65;box-shadow:0 18px 50px rgba(0,0,0,.65)}'
      + '#v714-card.on{display:block}#v714-card h4{margin:0 0 8px;font-size:16px;color:#8fc0ff}'
      + '#v714-card .v714-head{position:sticky;top:0;display:flex;align-items:center;gap:8px;cursor:grab;'
      + 'background:#0b1626;padding:10px 0 8px;border-bottom:1px solid #2f4b70;margin:0 -14px 10px;padding-left:14px;padding-right:14px}'
      + '#v714-card .v714-head:active{cursor:grabbing}#v714-card .v714-grip{font-size:16px;color:#8fc0ff}'
      + '#v714-card .v714-src{font-size:10px;text-transform:uppercase;letter-spacing:1px;color:#9fc5f5}'
      + '#v714-card .v714-lbl{display:block;margin-top:9px;font-size:10px;text-transform:uppercase;letter-spacing:1px;color:#9fc5f5}'
      + '#v714-card .v714-close{margin-left:auto;cursor:pointer;background:#1b2d45;color:#ffffff;'
      + 'border:1px solid #6c9bd4;border-radius:6px;width:30px;height:30px;font-size:15px;line-height:1}'
      + '#v714-card .v714-close:hover{background:#274268}'
      + '#v714-card .v714-acts{display:flex;gap:6px;margin-top:12px;flex-wrap:wrap}'
      + '#v714-card .v714-acts button{cursor:pointer;font-size:11px;padding:5px 9px;border-radius:6px;'
      + 'border:1px solid #4f8ef7;background:#132744;color:#eaf4ff}';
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

    /* Déplacement par la barre supérieure seulement : le corps reste
       sélectionnable. Position mémorisée pour la session suivante. */
    var glisser = null;
    c.addEventListener('pointerdown', function (e) {
      var tete = e.target && e.target.closest ? e.target.closest('.v714-head') : null;
      if (!tete || (e.target.closest && e.target.closest('button'))) return;
      var r = c.getBoundingClientRect();
      glisser = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      try { c.setPointerCapture(e.pointerId); } catch (e2) {}
    });
    c.addEventListener('pointermove', function (e) {
      if (!glisser) return;
      c.style.left = Math.max(8, Math.min(e.clientX - glisser.dx, window.innerWidth - c.offsetWidth - 8)) + 'px';
      c.style.top = Math.max(8, Math.min(e.clientY - glisser.dy, window.innerHeight - c.offsetHeight - 8)) + 'px';
    });
    function finGlisser() {
      if (!glisser) return;
      glisser = null;
      try { localStorage.setItem('theo_v714_pos', JSON.stringify({ x: parseFloat(c.style.left), y: parseFloat(c.style.top) })); } catch (e2) {}
    }
    c.addEventListener('pointerup', finGlisser);
    c.addEventListener('pointercancel', finGlisser);

    /* Clic hors fiche : fermer SANS rouvrir une autre fiche sur le même clic. */
    document.addEventListener('pointerdown', function (e) {
      if (!c.classList.contains('on') || c.contains(e.target)) return;
      close();
      window.__v714IgnoreClick = true;
      /* Un pointerdown sans click (annulation tactile) ne doit pas laisser
         le garde allumé indéfiniment. */
      clearTimeout(window.__v714IgnoreT);
      window.__v714IgnoreT = setTimeout(function () { window.__v714IgnoreClick = false; }, 600);
    }, true);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); }, true);
    return c;
  }
  function close() {
    var c = document.getElementById('v714-card');
    if (c) c.classList.remove('on');
  }

  /* v718 — la fiche ne doit JAMAIS recouvrir le mot qu'elle explique.
     On mesure la place réelle au-dessous puis au-dessus, et on borne la
     hauteur à l'espace disponible : le panneau défile, il ne déborde pas. */
  function placer(c, rect) {
    var marge = 10;
    var w = c.offsetWidth || 440;
    /* Hauteur RÉELLE du contenu : `offsetHeight` reste plafonné par le
       max-height posé au tour précédent (carte « ⏳ Fiche… » courte). La carte
       grandissait alors APRÈS coup et repassait par-dessus le mot (mesuré :
       mot 691-709, carte 460-886). `scrollHeight` ignore ce plafond. */
    var h = Math.max(c.scrollHeight || 0, c.offsetHeight || 0);
    var x = rect && typeof rect.left === 'number' ? rect.left : 40;
    var yHaut = rect && typeof rect.top === 'number' ? rect.top : 80;
    var hMot = rect && typeof rect.height === 'number' && rect.height > 0 ? rect.height : 18;
    var sousLeMot = yHaut + hMot + marge;
    var dispoBas = window.innerHeight - sousLeMot - marge;
    var dispoHaut = yHaut - marge - marge;
    var top, dispo;
    if (dispoBas >= h || dispoBas >= dispoHaut) { top = sousLeMot; dispo = dispoBas; }
    else { dispo = dispoHaut; top = Math.max(marge, yHaut - marge - Math.min(h, dispoHaut)); }
    c.style.maxHeight = Math.max(90, Math.min(Math.round(window.innerHeight * 0.74), dispo)) + 'px';
    c.style.left = Math.max(marge, Math.min(x, window.innerWidth - w - marge)) + 'px';
    /* Pas de rabattement vers le haut : il replaçait la carte sur le mot. */
    c.style.top = Math.max(marge, top) + 'px';
  }
  function rendre(e, mot, rect) {
    var c = assure();
    c.dataset.mot = mot;
    c.dataset.texte = [mot, e.definition, e.etymologie].filter(Boolean).join('\n');
    var h = '<div class="v714-head"><span class="v714-grip" title="Glisser pour déplacer">⠿</span>'
      + '<span class="v714-src">' + ech(e.source || '') + '</span>'
      + '<button type="button" class="v714-close" data-act="close" title="Fermer">✕</button></div>'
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
    /* v718 — la bulle de sélection se posait sur le mot et masquait la fiche
       (ou l'inverse) : une seule des deux surfaces à la fois. Le hide
       immédiat ne suffit pas : `detectSelectionAndShow` de l'app se
       redéclenche 180 ms (mouseup) et 220 ms (selectionchange) APRÈS le
       geste. On repasse donc deux fois, sans jamais toucher à la bulle
       ensuite (une nouvelle sélection la fait revenir normalement). */
    function masquerBulle() {
      try { if (window.__atcBubble && window.__atcBubble.hide) window.__atcBubble.hide(); } catch (e) {}
    }
    masquerBulle();
    setTimeout(masquerBulle, 280);
    setTimeout(masquerBulle, 560);
    var c = assure();
    c.dataset.mot = m;
    c.innerHTML = '<div class="v714-head"><span class="v714-grip">⠿</span>'
      + '<button type="button" class="v714-close" data-act="close" title="Fermer">✕</button></div>'
      + '<div>⏳ Fiche…</div>';
    c.classList.add('on'); placer(c, rect);
    var local = localEntry(m);
    if (local) { if (mon === token) rendre(local, m, rect); return local; }
    try {
      var e = await entry(m);
      if (mon === token) rendre(e, m, rect);
      return e;
    } catch (err) {
      if (mon === token) c.innerHTML = '<div class="v714-head"><span class="v714-grip">⠿</span>'
        + '<button type="button" class="v714-close" data-act="close" title="Fermer">✕</button></div>⚠ ' + ech((err && err.message) || err);
      return null;
    }
  }

  /* Rectangle du mot : la sélection si elle porte bien sur un mot, sinon une
     petite boîte autour du point cliqué (pour que `placer` sache se décaler). */
  function rectDuMot(x, y) {
    try {
      var sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.rangeCount) {
        var r = sel.getRangeAt(0).getBoundingClientRect();
        if (r && r.width > 0) return { left: r.left, top: r.top, width: r.width, height: r.height };
      }
    } catch (e) {}
    return { left: x - 14, top: y - 10, width: 28, height: 20 };
  }
  function declencher(mot, x, y, origine) {
    var m = String(mot || '').trim();
    if (m.length < 2) return;
    CLIC.fait = Date.now();
    DIAGN.ouvertures++;
    DIAGN.chemin = origine || '';
    DIAGN.mot = m;
    DIAGN.quand = Date.now();
    majDiag();
    ouvrirMot(m, rectDuMot(x, y));
  }

  /* ═══ v719 — SURFACE DE DIAGNOSTIC ═══
     « Le double-clic ne fait rien » ne se diagnostique pas à distance sans
     savoir si les appuis ARRIVENT au module. Ce bloc, dans le panneau 🩺
     existant (aucun bouton ajouté en haut), dit : version du module, nombre
     d'appuis vus, dernier mot, dernier chemin de déclenchement. */
  var DIAGN = { vus: 0, appuis: 0, refuses: 0, zone: '', mot: '', quand: 0, ouvertures: 0, chemin: '' };
  var JOURNAL = [];
  function journaliser(type, mot, zone, origine) {
    try {
      JOURNAL.push({ type: type, mot: mot || '', zone: zone || '', origine: origine || '' });
      if (JOURNAL.length > 6) JOURNAL.shift();
    } catch (e) {}
  }
  function decrireZone(el) {
    try {
      var z = el && el.closest ? el.closest(INTERDIT) : null;
      if (!z) return '';
      return (z.tagName || '?').toLowerCase() + (z.id ? '#' + z.id : '')
        + (typeof z.className === 'string' && z.className ? '.' + z.className.split(' ').filter(Boolean).join('.') : '');
    } catch (e) { return ''; }
  }

  function dLigne(bon, nom, detail) {
    return '<div class="d-l ' + (bon ? 'ok' : 'ko') + '"><span class="d-ic">' + (bon ? '✅' : '❌') + '</span>'
      + '<span class="d-n">' + nom + '</span><span class="d-d">' + String(detail == null ? '' : detail) + '</span></div>';
  }
  function majDiag() {
    try {
      var p = document.getElementById('v507-diag');
      if (!p || !p.classList.contains('open')) return;
      var b = p.querySelector('.b');
      if (!b) return;
      var bloc = p.querySelector('#v714-diag');
      if (!bloc) {
        bloc = document.createElement('div');
        bloc.id = 'v714-diag';
        /* EN HAUT, juste sous « Dernière sonde » : sinon il faut faire
           défiler le panneau pour le trouver. */
        var contenu = p.querySelector('#v507-c');
        if (contenu && contenu.parentNode) contenu.parentNode.insertBefore(bloc, contenu);
        else b.appendChild(bloc);
      }
      var c = document.getElementById('v714-card');
      var depuis = DIAGN.quand ? Math.round((Date.now() - DIAGN.quand) / 1000) + ' s' : '—';
      bloc.innerHTML = '<h4>Dictionnaire au double-clic</h4>'
        + dLigne(true, 'Module', 'v' + VERSION + ' armé · fenêtre ' + DELAI_DBL + ' ms / ' + TOLERANCE_PX + ' px')
        + dLigne(DIAGN.vus > 0, 'Appuis reçus', DIAGN.vus + (DIAGN.vus ? '' : ' — aucun clic n\'atteint le module'))
        + (DIAGN.refuses ? dLigne(false, 'Refusés (zone interdite)', DIAGN.refuses + ' · dernier : ' + DIAGN.zone) : '')
        + dLigne(!!DIAGN.ouvertures, 'Dernière ouverture', DIAGN.ouvertures
          ? '« ' + DIAGN.mot + ' » via ' + DIAGN.chemin + ' · il y a ' + depuis
          : 'aucune — la détection n\'a pas conclu')
        + dLigne(!!(c && c.classList.contains('on')), 'Fiche', c && c.classList.contains('on') ? 'ouverte' : 'fermée')
        + dLigne(true, 'Cache', Object.keys(CACHE).length + ' entrée(s)')
        + (DIAGN.ia ? dLigne(DIAGN.ia.json, 'Dernière réponse IA',
            (DIAGN.ia.json ? 'JSON' : 'prose (repli texte)') + ' · ' + DIAGN.ia.taille + ' car. · « ' + DIAGN.ia.debut + '… »') : '')
        + (JOURNAL.length ? '<h4>Derniers gestes</h4>' + JOURNAL.slice(-4).map(function (j) {
            return dLigne(j.type === 'paire', j.type, (j.mot || j.zone || '—') + (j.origine ? ' · ' + j.origine : ''));
          }).join('') : '');
    } catch (e) {}
  }
  function brancherDiag() {
    try {
      if (!window.__v507Diag || window.__v507Diag.__v714) return;
      var vrai = window.__v507Diag.ouvrir;
      window.__v507Diag.ouvrir = function () {
        var r = vrai.apply(this, arguments);
        setTimeout(majDiag, 700); setTimeout(majDiag, 1800);
        return r;
      };
      window.__v507Diag.__v714 = true;
    } catch (e) {}
  }

  function installer() {
    if (window.__v714Installe) return;
    window.__v714Installe = true;
    brancherDiag();
    /* Le raccourci Ctrl+Alt+D appelle `ouvrir` en interne : on couvre aussi
       l'ouverture par le bouton et par le clavier. */
    document.addEventListener('click', function (e) {
      if (e.target && e.target.closest && e.target.closest('#open-diag')) {
        setTimeout(majDiag, 700); setTimeout(majDiag, 1800);
      }
    }, true);
    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.altKey && (e.key === 'd' || e.key === 'D')) {
        setTimeout(majDiag, 700); setTimeout(majDiag, 1800);
      }
    }, true);
    /* Préchauffage : sur desktop le survol précède toujours le clic. Le mot
       est déjà en cache quand la fiche s'ouvre -> affichage immédiat. */
    document.addEventListener('mouseover', function (e) {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      if (zoneInterdite(e.target)) return;
      /* v718 — on ne saute le préchargement que si la sélection porte SUR la
         zone survolée (l'utilisateur est en train de sélectionner). Une
         sélection laissée ailleurs (clic précédent sur un bouton, par ex.)
         ne doit pas interdire tout préchargement de la page. */
      var sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.rangeCount) {
        try { if (sel.getRangeAt(0).intersectsNode(e.target)) return; } catch (x) {}
      }
      /* v718 — dans un vrai paragraphe, `motDepuisElement` refuse (plus d'un
         mot) : c'est le CARET sous le curseur qui donne le mot survolé. Sans
         ce repli, le préchargement ne se déclenchait jamais sur du texte
         réel — donc jamais la définition « tout de suite ». */
      var mot = motAuPoint(e.clientX, e.clientY) || motDepuisElement(e.target);
      if (mot) prefetch(mot);
    }, false);
    /* v717 — CLIC SIMPLE SUPPRIMÉ. Il ouvrait la fiche sur des libellés
       d'interface (« ARCHIVES ») dont le nœud texte est isolé. Les audits
       fiables de tous les contrôles cliquables seraient fragiles : on garde
       uniquement le double-clic et le bouton 🧠 de la bulle.
       v718 — le double-clic est DÉTECTÉ À LA MAIN, parce que l'événement
       `dblclick` n'arrive pas dans tous les hôtes.
       v719 — trois corrections de robustesse, mesurées :
       · le seuil de 450 ms était PLUS SERRÉ que le réglage système de Windows
         (500 ms par défaut, réglable jusqu'à 900 ms) : un double-clic un peu
         lent ne formait aucune paire. On passe à 700 ms, et on horodate avec
         `event.timeStamp` (instant de l'ENTRÉE) et non `Date.now()` (instant
         de TRAITEMENT — l'app est lourde, l'écart fausse la mesure).
       · un même appui arrive DEUX fois (pointerup puis mouseup) : sans
         dédoublonnage, un seul clic en compterait deux et ouvrirait la fiche.
       · troisième chemin indépendant : `click` avec `detail >= 2`, le compteur
         natif du navigateur. Il ne dépend ni de `dblclick` ni des pointeurs. */

    function horodatage(e) {
      var t = e && e.timeStamp;
      return (typeof t === 'number' && t > 0) ? t : Date.now();
    }
    /* v720 — APPARIEMENT PAR CANAL.
       Un clic physique produit jusqu'à trois événements (pointerup, mouseup,
       click). Les apparier entre eux ferait un « double-clic » avec un seul
       clic ; et un simple drapeau anti-doublon ne se réinitialise plus quand
       les `down` manquent (mesuré : deux `click` ne formaient jamais de paire).
       Chaque canal garde donc son propre dernier appui : deux `pointerup`
       forment une paire, deux `mouseup` aussi, deux `click` aussi — et jamais
       un `mouseup` avec un `click`. Aucun horodatage de dédoublonnage n'est
       nécessaire. */
    var CANAUX = {};
    function surAppui(e, canal) {
      if (e.button !== undefined && e.button !== null && e.button > 0) return;  /* pas clic droit/milieu */
      /* Tactile : l'app a déjà son double-tap (« encadrer la sélection »).
         On ne le lui vole pas ; la fiche reste au double-clic souris/pen. */
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      var estClic = (canal === 'clic');
      if (estClic) DIAGN.vus++;            /* un par clic physique */
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      if (zoneInterdite(e.target)) {
        if (estClic) {
          DIAGN.refuses++; DIAGN.zone = decrireZone(e.target);
          journaliser('refus', '', DIAGN.zone, canal); majDiag();
        }
        return;
      }
      var c = CANAUX[canal] || (CANAUX[canal] = { t: 0, x: 0, y: 0, mot: '' });
      var t = horodatage(e);
      var proche = (t - c.t) <= DELAI_DBL &&
        Math.abs(e.clientX - c.x) <= TOLERANCE_PX &&
        Math.abs(e.clientY - c.y) <= TOLERANCE_PX;
      if (proche && c.mot) {
        c.t = 0;                            /* la paire est consommée */
        if (estClic) DIAGN.appuis++;
        journaliser('paire', c.mot, '', canal);
        declencher(c.mot, e.clientX, e.clientY, 'double-appui/' + canal);
        return;
      }
      c.t = t; c.x = e.clientX; c.y = e.clientY;
      c.mot = motAuPoint(e.clientX, e.clientY) || motDepuisElement(e.target);
      if (estClic) { DIAGN.appuis++; journaliser('appui', c.mot, '', canal); }
    }
    document.addEventListener('pointerup', function (e) { surAppui(e, 'pointerup'); }, true);
    document.addEventListener('mouseup', function (e) { surAppui(e, 'mouseup'); }, true);
    /* v720 — `click` est une source de PREMIER RANG, pas un secours. C'est le
       seul événement dont on sait qu'il arrive partout : l'ancien déclencheur
       « clic simple » (v716) fonctionnait chez l'utilisateur alors que
       `dblclick`, `pointerup` et `mouseup` pouvaient être avalés par WebView2
       (le code de l'app documente le cas de `mouseup`). Deux `click`
       rapprochés forment donc une paire, sans dépendre de `detail`. */
    document.addEventListener('click', function (e) { surAppui(e, 'clic'); }, true);

    /* Secours — compteur natif : si un seul `click` arrive mais porte
       detail >= 2, le premier a été avalé ; on ouvre quand même. */
    document.addEventListener('click', function (e) {
      if (!e.detail || e.detail < 2) return;
      if (Date.now() - CLIC.fait < 600) return;      /* déjà ouvert */
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      if (zoneInterdite(e.target)) return;
      var mot = motAuPoint(e.clientX, e.clientY) || motDepuisElement(e.target);
      if (mot && mot.length >= 2) declencher(mot, e.clientX, e.clientY, 'click.detail');
    }, true);

    /* Chemin 4 — l'événement natif, s'il est émis : la sélection y est plus
       fiable sur les mots composés. Jamais juste après un autre chemin. */
    document.addEventListener('dblclick', function (e) {
      if (Date.now() - CLIC.fait < 600) return;      /* déjà traité */
      if (zoneInterdite(e.target)) return;
      var sel = window.getSelection(), mot = '';
      try {
        var s = sel && String(sel).trim();
        if (s && s.length <= 40 && !/\s/.test(s)) mot = s;
      } catch (err) {}
      mot = mot || motDepuisElement(e.target) || motAuPoint(e.clientX, e.clientY);
      if (mot && mot.length >= 2) declencher(mot, e.clientX, e.clientY, 'dblclick');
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
    prefetch: prefetch,
    enCours: function () { return Object.keys(EN_COURS).length; },
    cache: function () { return CACHE; },
    /* v718 — exposé pour le banc : l'état de la détection manuelle. */
    etatClic: function () { return { t: CLIC.t, mot: CLIC.mot, fait: CLIC.fait, appuis: CLIC.appuis }; },
    diag: function () { return Object.assign({ version: VERSION, fenetre: DELAI_DBL, tolerance: TOLERANCE_PX }, DIAGN); }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installer);
  else setTimeout(installer, 0);
  setTimeout(installer, 900);
})();
