#!/usr/bin/env python3
# Vérifie que les correctifs v723 (réponse vide) et v724 (clignotement de la
# bulle) sont bien DANS l'artefact livré, pas seulement dans le dépôt.
# On lit l'APK publié (assets/public/index.html) et le dossier Windows.
import io, json, os, subprocess, sys, tempfile, zipfile

RACINE = r"C:\tmp\theo_repo"

def sh(cmd):
    r = subprocess.run(cmd, shell=True, capture_output=True, text=True, encoding="utf-8", errors="replace")
    return r.returncode, (r.stdout or "") + (r.stderr or "")

MARQUES = [
    ("v724 · bulle opaque (plus de backdrop-filter)",
     "background:rgba(13,22,38,.97);color:#eaf4ff;border:1px solid rgba(var(--accent-rgb),.3)", True),
    ("v724 · survol sans scale (anneau inset)",
     "box-shadow:inset 0 0 0 1px rgba(var(--accent-rgb),.5)", True),
    ("v724 · entrée en opacité seule",
     "@keyframes atcPop{from{opacity:0}to{opacity:1}}", True),
    ("v724 · plus de scale(1.18) sur les actions de la bulle",
     "#atc-bubble .atc-act:hover,#atc-bubble .atc-share:hover{opacity:1;background:rgba(var(--accent-rgb),.18);transform:scale(1.18)}", False),
    # l'apostrophe est échappée dans le JS injecté : ancrer sans elle.
    ("v723 · second appel en texte étiqueté",
     "rien renvoyé (deux tentatives)", True),
    ("v723 · module de fiche en version 723",
     "var VERSION = 723;", True),
]

def verifie(nom, texte):
    print("── " + nom)
    ko = 0
    for libelle, motif, attendu in MARQUES:
        present = motif in texte
        bon = (present == attendu)
        if not bon: ko += 1
        print(("   [OK]    " if bon else "   [ECHEC] ") + libelle +
              ("" if bon else "  (présent=%s, attendu=%s)" % (present, attendu)))
    return ko

total_ko = 0

# 1) le fichier du dépôt (source de la release Windows)
p_html = os.path.join(RACINE, "THEOLOGICUS.html")
total_ko += verifie("dépôt : THEOLOGICUS.html", io.open(p_html, encoding="utf-8", errors="replace").read())

# 2) l'APK publié
rc, out = sh('gh release list --limit 1 --json tagName -R jelliel/THEOLOGICUS')
tag = ""
try:
    tag = json.loads(out)[0]["tagName"]
except Exception:
    print("!! tag de release introuvable : " + out[:200])
print("\nDernière release : " + (tag or "?"))
if tag:
    tmp = tempfile.mkdtemp(prefix="theoapk_")
    rc, out = sh('gh release download %s -R jelliel/THEOLOGICUS -p "*.apk" -D "%s" --clobber' % (tag, tmp))
    apks = [f for f in os.listdir(tmp) if f.endswith(".apk")]
    # l'APK de RELEASE d'abord : c'est celui que l'utilisateur installe.
    apks.sort(key=lambda f: (0 if "release" in f.lower() else 1, f))
    if not apks:
        print("   !! aucun APK téléchargé : " + out[:200])
        total_ko += 1
    else:
        chemin = os.path.join(tmp, apks[0])
        print("   APK : %s (%.1f Mo)" % (apks[0], os.path.getsize(chemin) / 1048576))
        with zipfile.ZipFile(chemin) as z:
            noms = [n for n in z.namelist() if n.endswith("public/index.html")]
            if not noms:
                print("   !! assets/public/index.html absent de l'APK")
                total_ko += 1
            else:
                html = z.read(noms[0]).decode("utf-8", "replace")
                total_ko += verifie("APK " + tag + " : " + noms[0], html)
                vt = [n for n in z.namelist() if n.endswith("public/version.txt")]
                if vt:
                    print("   version.txt = " + z.read(vt[0]).decode("utf-8", "replace").strip())

# 3) la charge Windows LIVRÉE. `dist/` en local n'est PAS mis à jour par la CI
#    (elle le fabrique dans le runner) : le vérifier ici ne prouverait rien.
if tag:
    tmpz = tempfile.mkdtemp(prefix="theozip_")
    rc, out = sh('gh release download %s -R jelliel/THEOLOGICUS -p "THEOLOGICUS-portable-win64.zip" -D "%s" --clobber' % (tag, tmpz))
    zips = [f for f in os.listdir(tmpz) if f.endswith(".zip")]
    if not zips:
        print("   !! archive Windows non téléchargée : " + out[:200])
        total_ko += 1
    else:
        with zipfile.ZipFile(os.path.join(tmpz, zips[0])) as z:
            dedans = [n for n in z.namelist() if n.endswith("THEOLOGICUS.html")]
            if not dedans:
                print("   !! THEOLOGICUS.html absent de l'archive Windows")
                total_ko += 1
            else:
                total_ko += verifie("Windows portable : " + dedans[0],
                                    z.read(dedans[0]).decode("utf-8", "replace"))

print("\nRESULTAT : " + ("TOUT PRÉSENT" if total_ko == 0 else "%d MANQUE(S)" % total_ko))
sys.exit(1 if total_ko else 0)
