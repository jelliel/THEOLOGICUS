import os
R = r'C:\tmp\theo_repo'
HTML = os.path.join(R, 'THEOLOGICUS.html')
MOD = os.path.join(R, '.workbuddy-ai', 'artifacts', '_v711', 'module_v711.js')
BAK = os.path.join(R, '.workbuddy-ai', 'artifacts', '_v711', 'THEOLOGICUS_pre_v711.html')
SMOKE = os.path.join(R, 'tools', 'ci_smoke.js')
src = open(HTML, 'rb').read()
if not os.path.exists(BAK):
    open(BAK, 'wb').write(src)
s = src.replace(b'\r\n', b'\n')
module = open(MOD, 'rb').read().replace(b'\r\n', b'\n')
if not module.endswith(b'\n'):
    module += b'\n'
i = s.rfind(b'</body>')
assert i > 0 and b'id="v711-shamela"' not in s
s = (s[:i] + module + s[i:]).replace(b'\n', b'\r\n')
open(HTML, 'wb').write(s)
t = s.decode('utf-8')
print('modules:', t.count('<script id='), '| v711:', t.count('id="v711-shamela"'),
      '| CRLF:', s.count(b'\r\n'), '| LF isoles:', s.count(b'\n') - s.count(b'\r\n'))
sm = open(SMOKE, 'r', encoding='utf-8', newline='').read()
old = 'const MODULES_ATTENDUS = 148; // v710 — +1 (v710-fluide) //'
new = 'const MODULES_ATTENDUS = 149; // v711 — +1 (v711-shamela) //'
assert old in sm
open(SMOKE, 'w', encoding='utf-8', newline='').write(sm.replace(old, new))
print('ci_smoke.js: 148 -> 149')
