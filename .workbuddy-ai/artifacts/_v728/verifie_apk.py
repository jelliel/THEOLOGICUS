# -*- coding: utf-8 -*-
"""Vérifie que tradition/ est RÉELLEMENT dans l'APK publié — pas seulement
dans le dépôt. C'est la distinction qui compte : v728 corrige une omission
silencieuse, donc seule la charge utile livrée fait preuve.

Contrôles :
  1. tradition/ présent dans l'APK
  2. les 8 fichiers racine attendus (cph, sefaria, valtorta, hcf, doctrines…)
  3. les 10 sous-dossiers (qtafsir, cc, talmud, …)
  4. tradition/cache ABSENT (il ne doit jamais voyager)
  5. les autres corpus toujours là (non-régression)
  6. version.txt cohérent avec le tag

Usage : python .workbuddy-ai/artifacts/_v728/verifie_apk.py [tag]
"""
import os
import subprocess
import sys
import tempfile
import zipfile

RACINE = os.path.dirname(os.path.abspath(__file__))
# Remonter jusqu'au dépôt : la profondeur des dossiers d'artefacts a changé
# plusieurs fois, et un nombre de dirname() figé casse silencieusement (gh
# échoue alors sur « not a git repository », et le tag vide est repris tel quel).
for _ in range(8):
    if os.path.isdir(os.path.join(RACINE, ".git")):
        break
    RACINE = os.path.dirname(RACINE)
else:
    print("!! racine du dépôt introuvable depuis " + __file__)
    sys.exit(1)

FICHIERS = ["cph.json", "cph_idx.json", "sefaria_idx.json", "sefaria_lib.json",
            "valtorta.json", "valtorta_text.json", "valtorta_sec.json",
            "hcf_idx.json", "beliefmap.json", "doctrines.json", "ta_sujets.json"]
SOUS_DOSSIERS = ["qtafsir", "cc", "talmud", "mishnah", "philo", "yerushalmi",
                 "qwbw", "qhadith", "asbab", "cec"]
AUTRES_CORPUS = ["bible", "quran", "tafsir", "libs", "summa", "fathers", "denzinger",
                 "biblelt", "syriaque"]


def sh(cmd):
    r = subprocess.run(cmd, shell=True, capture_output=True, text=True, cwd=RACINE)
    return r.returncode, (r.stdout or "") + (r.stderr or "")


def main():
    tag = sys.argv[1] if len(sys.argv) > 1 else ""
    if not tag:
        rc, out = sh('gh release list --limit 1 --json tagName -q ".[0].tagName"')
        tag = out.strip()
    if not tag:
        print("!! aucun tag de release trouvé")
        return 1
    print("release : " + tag)

    tmp = tempfile.mkdtemp(prefix="theo_apk_")
    rc, out = sh('gh release download %s -p "app-release.apk" -D "%s" --clobber' % (tag, tmp))
    apks = [f for f in os.listdir(tmp) if f.endswith(".apk")]
    if not apks:
        print("!! APK non téléchargé : " + out[:300])
        return 1
    chemin = os.path.join(tmp, apks[0])
    print("APK : %s (%.1f Mo)" % (apks[0], os.path.getsize(chemin) / 1048576))

    z = zipfile.ZipFile(chemin)
    noms = z.namelist()
    ko = 0

    def verifie(nom, bon, detail=""):
        nonlocal ko
        if not bon:
            ko += 1
        print(("   [OK]    " if bon else "   [ECHEC] ") + nom + ((" — " + detail) if detail else ""))

    tr = [n for n in noms if "/tradition/" in n or n.startswith("tradition/")]
    verifie("tradition/ présent dans l'APK", len(tr) > 0, "%d entrées" % len(tr))

    def a_fichier(nom):
        return any(n.endswith("/tradition/" + nom) or n == "tradition/" + nom for n in noms)

    manquants = [f for f in FICHIERS if not a_fichier(f)]
    verifie("fichiers racine (%d)" % len(FICHIERS), not manquants, "manquants : %s" % manquants)

    for d in SOUS_DOSSIERS:
        n = len([x for x in noms if ("/tradition/%s/" % d) in x or x.startswith("tradition/%s/" % d)])
        verifie("sous-dossier %s/" % d, n > 0, "%d fichiers" % n)

    cache = [n for n in noms if "/tradition/cache/" in n or n.startswith("tradition/cache/")]
    verifie("tradition/cache ABSENT", len(cache) == 0, "%d entrées" % len(cache))

    absents = [c for c in AUTRES_CORPUS
               if not any(("/%s/" % c) in n or n.startswith(c + "/") for n in noms)]
    verifie("autres corpus toujours présents (%d)" % len(AUTRES_CORPUS), not absents,
            "absents : %s" % absents)

    vt = [n for n in noms if n.endswith("public/version.txt")]
    if vt:
        v = z.read(vt[0]).decode("utf-8", "replace").strip()
        verifie("version.txt cohérent avec le tag", v in tag, "%s vs %s" % (v, tag))
    else:
        verifie("version.txt présent", False)

    print()
    print("RESULTAT : " + ("TOUT PRÉSENT" if ko == 0 else "%d MANQUE(S)" % ko))
    return 0 if ko == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
