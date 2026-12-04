<script id="v712-autotune">
/* ═══ v712 — AUTO TUNE + RELAIS CONDITIONNEL ═══
   Adaptations REIMPLEMENTÉES de deux idées de G0DM0D3 (AGPL) :
   · classifier le contexte pour borner temperature/top_p/max_tokens ;
   · ne relancer un second fournisseur QUE si la première réponse est faible.

   🔴 Pas une copie : aucun regex, prompt, score ou table AGPL n'est repris.
   🔴 Pas de course parallèle : callLLM n'expose pas d'AbortController, trois
      appels simultanés consommeraient 3× les tokens sans pouvoir être annulés.
   🔴 Aucun UI : rien n'est ajouté à .header-controls (v597/v598 préservés).
   🔴 Défaut conservateur : un seul appel tant que la réponse est utilisable. */
(function () {
  'use strict';

  var VERSION = 712;
  var PARAMS = {
    exegese:    { temperature: 0.25, top_p: 0.90, max_tokens: 1800 },
    citation:   { temperature: 0.15, top_p: 0.85, max_tokens: 1400 },
    analytique: { temperature: 0.35, top_p: 0.92, max_tokens: 2200 },
    traduction: { temperature: 0.20, top_p: 0.90, max_tokens: 1600 },
    pastoral:   { temperature: 0.45, top_p: 0.95, max_tokens: 1200 },
    creatif:    { temperature: 0.70, top_p: 0.97, max_tokens: 2000 }
  };
  /* Ordre = départage en cas d'égalité. Specificité avant généralité. */
  var REGLES = [
    { nom: 'traduction', re: /tradui|traduire|traduction|version|arabe|hébreu|hebreu|grec|syriaque|latin/i },
    { nom: 'citation', re: /shamela|boukhari|bukhari|muslim|tafsir|hadith|source|référence|reference|citation|livre\s*\d+/i },
    { nom: 'exegese', re: /exégèse|exegese|interpr[eè]te|commentaire|quran|coran|bible|évangile|evangile|sourate|p[eè]re/i },
    { nom: 'pastoral', re: /conseil|pri[eè]re|consolation|douleur|triste|angoiss|famille|mariage|pardon|esp[eè]rance/i },
    { nom: 'creatif', re: /histoire|po[eè]me|imagina|cr[eé]atif|personnage|m[eé]taphore|roman/i },
    { nom: 'analytique', re: /analyse|compare|diff[eé]rence|pourquoi|comment|argument|th[eè]se|preuve|logique|structure/i }
  ];

  var stats = { classes: {}, appels: 0, relaisTentes: 0, relaisOK: 0 };
  function resetStats() { stats = { classes: {}, appels: 0, relaisTentes: 0, relaisOK: 0 }; }

  function dernierUtilisateur(messages) {
    var ms = Array.isArray(messages) ? messages : [];
    for (var i = ms.length - 1; i >= 0; i--) {
      if (ms[i] && ms[i].role === 'user') return String(ms[i].content == null ? '' : ms[i].content);
    }
    return '';
  }

  function classer(texte) {
    var s = String(texte == null ? '' : texte).toLowerCase();
    var gagnant = 'analytique', meilleur = 0;
    for (var i = 0; i < REGLES.length; i++) {
      var n = 0;
      try { n = (s.match(new RegExp(REGLES[i].re.source, 'gi')) || []).length; } catch (e) { n = 0; }
      if (n > meilleur) { meilleur = n; gagnant = REGLES[i].nom; }
    }
    return gagnant;
  }

  function appliquer(messages, opts) {
    var o = {};
    if (opts && typeof opts === 'object') {
      for (var k in opts) { if (Object.prototype.hasOwnProperty.call(opts, k)) o[k] = opts[k]; }
    }
    var contexte = classer(dernierUtilisateur(messages));
    var p = PARAMS[contexte];
    /* Un appelant explicite garde la main : on ne remplace jamais sa valeur. */
    if (o.temperature === undefined) o.temperature = p.temperature;
    if (o.top_p === undefined) o.top_p = p.top_p;
    if (o.max_tokens === undefined) o.max_tokens = p.max_tokens;
    o.__v712Contexte = contexte;
    stats.classes[contexte] = (stats.classes[contexte] || 0) + 1;
    return o;
  }

  var REFUS = /^(je ne peux|je ne peux pas|je suis désolé|désolé|i cannot|i can't|sorry|as an ai)/i;
  var REFERENCE = /(https?:\/\/|shamela\.ws|book\/\d|[0-9\u0660-\u0669]+[:\.][0-9\u0660-\u0669]+|s\.?\s?\d|p\.?\s?\d|سورة|س \(ح)/i;

  function faible(reponse) {
    var s = String(reponse == null ? '' : reponse).trim();
    if (s.length < 80) return true;
    /* Une réponse longue qui cite n'est PAS faible, même si elle commence
       par une formule de prudence : le critère est l'UTILITÉ, pas le ton. */
    return REFUS.test(s) && !REFERENCE.test(s);
  }

  /* Fournit un second cfg seulement si l'app en connaît un autre avec clé. */
  function configsPour(cfg) {
    var out = [cfg];
    try {
      var semis = window.__v712Relay && window.__v712Relay.configs;
      if (Array.isArray(semis) && semis.length) {
        semis.forEach(function (c) { if (c && out.indexOf(c) < 0) out.push(c); });
        return out;
      }
    } catch (e) {}
    try {
      if (typeof PROVIDERS !== 'undefined' && PROVIDERS && typeof state !== 'undefined' && state && state.keys && cfg) {
        var courant = cfg.providerId || cfg.prov || '';
        for (var i = 0; i < PROVIDERS.length; i++) {
          var p = PROVIDERS[i];
          if (!p || p.id === courant || !state.keys[p.id]) continue;
          var m = (p.models && p.models[0]) || '';
          if (!m) continue;
          out.push({
            endpoint: String(p.base || '').replace(/\/$/, '') + '/chat/completions',
            model: m, apiKey: String(state.keys[p.id] || ''),
            format: p.format || 'chat-completions', providerId: p.id
          });
          break;
        }
      }
    } catch (e2) {}
    return out;
  }

  /* Pur, testable : `call` est injecté, aucun réseau dans le banc. */
  async function decisive(call, configs, messages, opts, ctx) {
    var liste = (configs && configs.length) ? configs : [null];
    var dernier = '';
    for (var i = 0; i < liste.length; i++) {
      dernier = await call.call(ctx, liste[i], messages, opts);
      stats.appels++;
      if (!faible(dernier)) {
        if (i > 0) stats.relaisOK++;
        return { texte: dernier, tentatives: i + 1, relais: i > 0, faible: false };
      }
    }
    if (liste.length > 1) stats.relaisTentes++;
    return { texte: dernier, tentatives: liste.length, relais: liste.length > 1, faible: true };
  }

  function copierProprietes(src, dst) {
    try {
      for (var k in src) { if (Object.prototype.hasOwnProperty.call(src, k)) dst[k] = src[k]; }
    } catch (e) {}
  }

  var installe = false;
  function installer() {
    if (installe) return;
    var orig = window.callLLM;
    if (typeof orig === 'function') {
      var enveloppe = async function (cfg, messages, opts) {
        var o = appliquer(messages, opts);
        /* v712b — OPT-IN. Le banc v461 a mesuré que les appels OCR/traduction
           sont courts par nature : un relais automatique doublait les appels
           internes (2→4). Le relais n'est donc ACTIF que si l'appelant le
           demande explicitement. Le chat streaming n'est pas concerné. */
        var relais = (window.__v712Relay && window.__v712Relay.enabled === false) || o.relay !== true;
        if (relais) return orig.call(this, cfg, messages, o);
        var r = await decisive(orig, configsPour(cfg), messages, o, this);
        return r.texte;
      };
      copierProprietes(orig, enveloppe);
      enveloppe.__v712 = true;
      window.callLLM = enveloppe;
    }
    var origS = window.callLLMStream;
    if (typeof origS === 'function') {
      var stream = async function (cfg, messages, opts, onChunk) {
        return origS.call(this, cfg, messages, appliquer(messages, opts), onChunk);
      };
      copierProprietes(origS, stream);
      stream.__v712 = true;
      window.callLLMStream = stream;
    }
    installe = true;
  }

  window.__v712Relay = { enabled: true, configs: null, optIn: true };
  window.__v712AutoTune = {
    version: VERSION,
    classer: classer,
    appliquer: appliquer,
    faible: faible,
    decisive: decisive,
    configsPour: configsPour,
    installer: installer,
    stats: function () { return stats; },
    resetStats: resetStats,
    params: PARAMS
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installer);
  else setTimeout(installer, 0);
  setTimeout(installer, 400);
})();
</script>
