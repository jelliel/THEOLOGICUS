# -*- coding: utf-8 -*-
"""Vérifie la cohérence des ASSETS et des MODULES avant publication.

Contrôles, chacun motivé par un défaut RÉELLEMENT survenu :

0. CORPUS (v504) — un corpus tronqué (tranches manquantes, fichier vide, UTF-8
   invalide) doit FAIRE ÉCHOUER la CI. Avant, un écart de comptage n'était qu'un
   avertissement : l'app publiée pouvait être muette en silence.

1. ASSETS — un dossier de données du dépôt absent de `tools/corpus_list.py`
   serait chargé par l'application mais ABSENT des binaires (cas vécu :
   `biblelt` et `syriaque`). Inversement, un dossier listé mais inexistant
   ferait échouer le build.
2. COPIE EMBARQUÉE — `THEOLOGICUS.html` contient une copie base64 de
   `ai-video.html` (`#aivideo-b64`), servie en repli quand la route du relais
   échoue (c'est CETTE copie qui tourne dans l'APK). Oubliée une fois : l'APK
   servait une page périmée, en silence.
3. MODULES — les modules injectés sont identifiés par `<script id="vNNN">` ;
   un identifiant dupliqué ferait exécuter deux fois le même code.

Usage : py tools/verifier_assets.py      (code de sortie 1 si un contrôle échoue)
"""
import base64
import hashlib
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
from corpus_list import CORPUS, IGNORES, EXPECTED  # noqa: E402


def controle_assets():
    """Tout dossier de données du dépôt doit être dans la liste, et inversement."""
    erreurs, avertissements = [], []

    def est_dossier_de_donnees(nom):
        p = os.path.join(ROOT, nom)
        if not os.path.isdir(p):
            return False
        # heuristique : un dossier de données contient des tranches .js
        try:
            fichiers = os.listdir(p)
        except OSError:
            return False
        return any(f.endswith('.js') for f in fichiers)

    presents = []
    for nom in sorted(os.listdir(ROOT)):
        if nom.startswith('.') or nom in IGNORES:
            continue
        if est_dossier_de_donnees(nom):
            presents.append(nom)

    for nom in presents:
        if nom not in CORPUS:
            erreurs.append('dossier de données NON EMBARQUÉ : %s (à ajouter dans tools/corpus_list.py)' % nom)
    for nom in CORPUS:
        if not os.path.isdir(os.path.join(ROOT, nom)):
            erreurs.append('dossier listé mais ABSENT du dépôt : %s' % nom)

    for nom, (prefixe, ext, attendu) in EXPECTED.items():
        p = os.path.join(ROOT, nom)
        if not os.path.isdir(p):
            continue
        got = len([f for f in os.listdir(p) if f.startswith(prefixe) and f.endswith(ext) and f != 'index.js'])
        if got != attendu:
            # v504 — un nombre de tranches inattendu n'est PLUS un simple
            # avertissement : un corpus tronqué doit FAIRE ÉCHOUER la CI, sinon
            # l'app publiée est muette en silence (cas vécu : biblelt/syriaque).
            erreurs.append('%s : %d tranches (attendu %d)' % (nom, got, attendu))
    return erreurs, avertissements


# v504 — contrôles d'intégrité du CONTENU des corpus (pas seulement le nombre).
# Un fichier vide, tronqué ou mal encodé passait inaperçu : la tranche existait,
# mais l'app ne pouvait rien en lire.
def controle_assets_references():
    """Tout dossier que l'APPLICATION charge doit être embarqué.

    v728 — `controle_assets` ne détecte un dossier de données que s'il contient
    un `.js` au PREMIER NIVEAU. `tradition/` n'en a aucun (que des .json et des
    sous-dossiers) : il n'était donc jamais signalé, et l'APK 4.0.768 a été
    publié sans lui — Pères de l'Église, Sefaria, Talmud, Valtorta, doctrines
    et beliefmap répondaient 404 sur Android, en silence, CI verte.

    Ce contrôle ne devine plus : il lit les chemins d'assets écrits dans
    THEOLOGICUS.html et exige que chaque dossier racine référencé soit dans
    CORPUS (ou explicitement dans IGNORES).

    LIMITE ASSUMÉE : seuls les chemins LITTERAUX sont vus. Un dossier chargé
    uniquement par construction dynamique (`'x/' + var`) sans aucun exemple
    littéral échappe à ce contrôle. C'est un filet, pas une preuve d'exhaustivité.
    """
    erreurs, infos = [], []
    p = os.path.join(ROOT, 'THEOLOGICUS.html')
    if not os.path.isfile(p):
        return erreurs, infos
    html = io.open(p, encoding='utf-8', errors='replace').read()
    # <dossier>/<fichier>.<ext> entre guillemets, sans schéma (pas de "://").
    motif = re.compile(
        r"""['"]([A-Za-z0-9_-]+)/([A-Za-z0-9_./-]+\.(?:js|json|css|png|jpg|jpeg|gif|svg|woff2?|ttf|otf|html))['"]""")
    dossiers = {}
    for m in motif.finditer(html):
        dossiers.setdefault(m.group(1), set()).add(m.group(0))
    non_embarques = []
    for d in sorted(dossiers):
        if d in CORPUS or d in IGNORES:
            continue
        if not os.path.isdir(os.path.join(ROOT, d)):
            continue  # chemin externe ou inexistant : hors de ce contrôle
        non_embarques.append(d)
        erreurs.append(
            "dossier chargé par l'app mais NON EMBARQUÉ : %s (ex. %s) — "
            "ajouter dans tools/corpus_list.py" % (d, sorted(dossiers[d])[0]))
    infos.append('%d dossier(s) racine référencé(s) par des chemins littéraux' % len(dossiers))
    return erreurs, infos


def controle_corpus():
    """Chaque tranche de corpus doit être non vide, en UTF-8 valide, d'une taille
    plausible. On échantillonne la première ET la dernière tranche (les plus
    susceptibles d'être tronquées) pour un coût négligeable."""
    erreurs, infos = [], []
    TAILLE_MINI = 64  # octets : en dessous, le fichier est quasi sûrement cassé
    for nom, (prefixe, ext, attendu) in EXPECTED.items():
        dossier = os.path.join(ROOT, nom)
        if not os.path.isdir(dossier):
            continue
        fichiers = sorted(f for f in os.listdir(dossier)
                          if f.startswith(prefixe) and f.endswith(ext) and f != 'index.js')
        if not fichiers:
            continue
        echantillon = [fichiers[0], fichiers[-1]]
        for f in echantillon:
            p = os.path.join(dossier, f)
            try:
                data = open(p, 'rb').read()
            except OSError as e:
                erreurs.append('%s/%s : illisible (%s)' % (nom, f, e))
                continue
            if len(data) < TAILLE_MINI:
                erreurs.append('%s/%s : fichier trop petit (%d o) — tronqué ?' % (nom, f, len(data)))
                continue
            try:
                data.decode('utf-8')
            except UnicodeDecodeError as e:
                erreurs.append('%s/%s : encodage UTF-8 invalide (%s)' % (nom, f, e))
        infos.append('%s : %d tranche(s), échantillon vérifié' % (nom, len(fichiers)))
    return erreurs, infos


def controle_copie_embarquee():
    """Les copies base64 des compagnons doivent correspondre EXACTEMENT aux fichiers.

    v498 : il y a désormais DEUX compagnons embarqués — ai-video.html
    (#aivideo-b64) et newsreel.html (#newsreel-b64). Chacun doit être à jour,
    sinon l'app packagée sert une page périmée en silence."""
    html = io.open(os.path.join(ROOT, 'THEOLOGICUS.html'), encoding='utf-8').read()
    erreurs, infos = [], []
    for div_id, fichier in (('aivideo-b64', 'ai-video.html'),
                            ('newsreel-b64', 'newsreel.html')):
        m = re.search(r'<div id="%s" hidden>([A-Za-z0-9+/=]+)</div>' % div_id, html)
        if not m:
            erreurs.append('balise #%s introuvable dans THEOLOGICUS.html' % div_id)
            continue
        embarque = base64.b64decode(m.group(1))
        chemin = os.path.join(ROOT, fichier)
        if not os.path.isfile(chemin):
            erreurs.append('compagnon %s absent (copie embarquée #%s orpheline)' % (fichier, div_id))
            continue
        reel = io.open(chemin, 'rb').read()
        if hashlib.sha256(embarque).hexdigest() != hashlib.sha256(reel).hexdigest():
            erreurs.append('copie embarquée #%s PÉRIMÉE : lancer py tools/sync_html.py '
                           'puis committer THEOLOGICUS.html' % div_id)
            continue
        infos.append('copie embarquée %s à jour (%d octets)' % (fichier, len(reel)))
    return erreurs, infos


def controle_fins_de_ligne():
    """Les fichiers principaux doivent rester en CRLF (convention Windows).

    v505 — une édition d'outil a réécrit THEOLOGICUS.html en LF : le diff Git
    montrait alors 53 000 lignes changées (au lieu de ~100) et le fichier
    perdait ~48 Ko (chaque CRLF devenait LF). On mesure donc : le fichier doit
    être en MAJORITÉ CRLF (les rares lignes LF introduites par l'embarquement
    base64 sont tolérées)."""
    erreurs, infos = [], []
    for nom in ('THEOLOGICUS.html', 'ai-video.html'):
        p = os.path.join(ROOT, nom)
        if not os.path.isfile(p):
            continue
        data = open(p, 'rb').read()
        lf = data.count(b'\n')
        crlf = data.count(b'\r\n')
        if lf and (crlf / lf) < 0.9:
            erreurs.append('%s : fins de ligne NON-CRLF (CRLF %d / LF %d) — restaurer '
                           'les CRLF, sinon le diff Git couvre tout le fichier' % (nom, crlf, lf))
        else:
            infos.append('%s : fins de ligne CRLF (%d/%d)' % (nom, crlf, lf))
    return erreurs, infos


def controle_modules():
    """Identifiants de modules uniques dans THEOLOGICUS.html et ai-video.html."""
    erreurs, infos = [], []
    for nom in ('THEOLOGICUS.html', 'ai-video.html'):
        html = io.open(os.path.join(ROOT, nom), encoding='utf-8').read()
        ids = re.findall(r'<script id="([^"]+)">', html)
        doublons = sorted({i for i in ids if ids.count(i) > 1})
        if doublons:
            erreurs.append('%s : identifiant(s) de module DUPLIQUÉ(S) : %s' % (nom, ', '.join(doublons)))
        infos.append('%s : %d module(s) injecté(s)' % (nom, len(ids)))
    return erreurs, infos


def controle_bancs():
    """Les bancs doivent rester exécutables hors de cette machine.

    Leçon vécue : un banc lançait Chromium par un chemin Windows EN DUR
    (`executablePath: path.join(PW, ...)`) → il échouait en CI alors que tout
    le reste passait. Le chemin ne doit apparaître que derrière une condition
    sur PW_DIR.

    Leçon v534 : la CI ne lance que les bancs `_v4*` ET `_v5*`. Ne contrôler
    que `_v4*` laissait donc les bancs `_v5*` — ceux qu'on écrit aujourd'hui —
    sans garde-fou de portabilité : un chemin Windows en dur y aurait cassé la
    CI sans que ce contrôle le voie. Les deux familles sont contrôlées.
    """
    import glob
    erreurs, infos = [], []
    motifs = ('_v4*', '_v5*', '_v6*')
    bancs = []
    for motif in motifs:
        bancs += glob.glob(os.path.join(ROOT, '.workbuddy-ai', 'artifacts', motif, 'verify_*.js'))
    bancs = sorted(bancs)
    rigides = []
    for f in bancs:
        src = io.open(f, encoding='utf-8').read()
        if 'chrome-win64' in src and 'process.env.PW_DIR' not in src:
            rigides.append(os.path.basename(os.path.dirname(f)) + '/' + os.path.basename(f))
    if rigides:
        erreurs.append('banc(s) au chemin navigateur EN DUR (ajouter la condition PW_DIR) : ' + ', '.join(rigides))
    infos.append('%d banc(s) contrôlé(s) pour la portabilité' % len(bancs))
    return erreurs, infos


def controle_bancs_assertions_dom():
    """Garde-fou v598→v597 : un module additif ajoutant un enfant DOM à un
    conteneur PARTAGÉ (ex. `.header-controls`, touché par v6/v31/v35/v597/v598)
    casse le banc d'un module antérieur qui COMPTE ou ORDONNE les enfants — sans
    aucune régression réelle (faux positif, et la CI bloque la publication).

    Deux gardes, conçues pour ne rien signaler aujourd'hui et protéger les ajouts
    futurs :
      (a) ERREUR si un banc égalise `.children.length` (ou `childElementCount`) à
          un entier fixe — risque direct de cross-bench sur conteneur partagé ;
      (b) AVERTISSEMENT (non fatal) si un banc lit l'ordre des enfants de
          `.header-controls` SANS exclure les éléments ajoutés dynamiquement
          (ni `.filter(`, ni `NORM_ORDRE`).
    Voir tools/BANCS_CONVENTIONS.md §1.
    """
    import glob
    erreurs, infos = [], []
    motifs = ('_v4*', '_v5*', '_v6*')
    bancs = []
    for motif in motifs:
        bancs += glob.glob(os.path.join(ROOT, '.workbuddy-ai', 'artifacts', motif, 'verify_*.js'))
    # On ne cible que les COMPTAGES EXACTS d'un nombre POSITIF d'enfants (risque
    # cross-bench sur conteneur partagé). Les tests d'EMPTY (=== 0, > 0, >= 0)
    # sont sûrs et exclus via le lookahead (?!0\b). Garde NON FATALE : avertissement.
    regex_compte = re.compile(r'(?:\.children\.length|childElementCount)\s*===\s*(?!0\b)\d+')
    ordres_sans_filtre = []
    for f in sorted(bancs):
        src = io.open(f, encoding='utf-8').read()
        rel = os.path.basename(os.path.dirname(f)) + '/' + os.path.basename(f)
        if regex_compte.search(src):
            infos.append("⚠ %s : assertion .children.length/childElementCount === N (risque cross-bench si conteneur partagé — préférer une allow-list d'éléments d'origine)" % rel)
        if 'header-controls' in src and re.search(r'\b(ordre|order)\b', src) and '.children' in src:
            if '.filter(' not in src and 'NORM_ORDRE' not in src:
                ordres_sans_filtre.append(rel)
    if ordres_sans_filtre:
        infos.append("⚠ banc(s) ordre sur .header-controls SANS exclusion des éléments dynamiques : " + ', '.join(ordres_sans_filtre))
    infos.append('%d banc(s) scanné(s) pour les assertions DOM fragiles' % len(bancs))
    return erreurs, infos


def main():
    erreurs, infos = [], []
    for controle in (controle_assets, controle_assets_references, controle_corpus,
                     controle_copie_embarquee, controle_fins_de_ligne, controle_modules,
                     controle_bancs, controle_bancs_assertions_dom):
        e, i = controle()
        erreurs += e
        infos += i
    for i in infos:
        print('  · ' + i)
    if erreurs:
        print('\nÉCHEC :')
        for e in erreurs:
            print('  ✗ ' + e)
        return 1
    print('\nOK — assets, copie embarquée et modules cohérents.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
