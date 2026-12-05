import io, os, re, sys

HTML = r"C:\tmp\theo_repo\THEOLOGICUS.html"
MOD = r"C:\tmp\theo_repo\.workbuddy-ai\artifacts\_v714\module_v714.js"
ANCRE = '<script id="v714-dict">'

with io.open(HTML, "r", encoding="utf-8", newline="") as f:
    s = f.read()
with io.open(MOD, "r", encoding="utf-8", newline="") as f:
    mod = f.read()

print("avant : octets=%d  CRLF=%d  LF_seuls=%d" % (len(s), s.count("\r\n"), s.count("\n") - s.count("\r\n")))

n = s.count(ANCRE)
print("occurrences de l'ancre :", n)
assert n == 1, "ancre non unique"

debut = s.index(ANCRE)
fin = s.index("</script>", debut) + len("</script>")
print("bloc remplace : offsets %d..%d (%d octets)" % (debut, fin, fin - debut))

# Normalisation LITTERALE (pas de regex : un heredoc doublerait les echappements)
mod = mod.replace("\r\n", "\n").replace("\n", "\r\n")
if not mod.endswith("\r\n"):
    mod += "\r\n"

s2 = s[:debut] + mod + s[fin:]

print("apres : octets=%d  CRLF=%d  LF_seuls=%d" % (len(s2), s2.count("\r\n"), s2.count("\n") - s2.count("\r\n")))
assert s2.count("<script") == s.count("<script"), "le nombre de <script a change"
assert s2.count("</script>") == s.count("</script>"), "le nombre de </script> a change"
assert s2.count(ANCRE) == 1

with io.open(HTML, "w", encoding="utf-8", newline="") as f:
    f.write(s2)

# Verite terrain : on relit et on extrait le JS pour node --check
with io.open(HTML, "r", encoding="utf-8", newline="") as f:
    relu = f.read()
d = relu.index(ANCRE); f2 = relu.index("</script>", d)
js = relu[d + len(ANCRE):f2]
with io.open(r"C:\tmp\theo_repo\.workbuddy-ai\artifacts\_v714\_check.js", "w", encoding="utf-8", newline="") as f:
    f.write(js)
print("JS extrait : %d octets" % len(js))
print("VERSION dans le fichier :", re.search(r"var VERSION = (\d+);", js).group(1))
print("dblclick manuel present :", "pointerup" in js and "DELAI_DBL" in js)
print("ok")
