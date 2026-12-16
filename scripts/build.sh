#!/usr/bin/env bash
# Builds and validates the two release files:
#   dist/sweetspot.zip                      the skin (manifest.json + index.html at the root)
#   dist/sweetspot-visualizer-plugin.zip    our Decaid plugin
# VERSION=0.1.52 ./scripts/build.sh stamps that version into both (the release does this).
# Fails if a file the app loads is missing or a zip is not what Decaid expects.
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION="${VERSION:-$(python3 -c "import json;print(json.load(open('manifest.json'))['version'])")}"
rm -rf dist && mkdir -p dist/skin dist/plugin

# the skin
cp -r manifest.json index.html css js dist/skin/
python3 - "$VERSION" <<'PY'
import json, sys
p = 'dist/skin/manifest.json'
m = json.load(open(p)); m['version'] = sys.argv[1]
json.dump(m, open(p, 'w'), indent=2)
PY
(cd dist/skin && zip -qr ../sweetspot.zip .)

# the plugin
cp sweetspot-visualizer-plugin/manifest.json sweetspot-visualizer-plugin/plugin.js dist/plugin/
python3 - "$VERSION" <<'PY'
import json, re, sys
v = sys.argv[1]
p = 'dist/plugin/manifest.json'
m = json.load(open(p)); m['version'] = v
json.dump(m, open(p, 'w'), indent=2)
src = open('dist/plugin/plugin.js').read()
src = re.sub(r'version: "[^"]*"', f'version: "{v}"', src)
open('dist/plugin/plugin.js', 'w').write(src)
PY
(cd dist/plugin && zip -qr ../sweetspot-visualizer-plugin.zip .)

# validate
python3 - "$VERSION" <<'PY'
import json, os, re, sys, zipfile
v, bad = sys.argv[1], []

def need(cond, msg):
    if not cond: bad.append(msg)

z = zipfile.ZipFile('dist/sweetspot.zip'); names = set(z.namelist())
m = json.loads(z.read('manifest.json'))
for k in ('id', 'name', 'description', 'version'):
    need(m.get(k), f'skin manifest has no {k}')
need(m.get('version') == v, f'skin version is {m.get("version")}, expected {v}')
need('index.html' in names, 'index.html is not at the root of sweetspot.zip')
html = z.read('index.html').decode()
for ref in re.findall(r'(?:src|href)="([^"#?:]+)"', html):
    need(ref.lstrip('./') in names, f'index.html loads {ref}, which is not in the zip')
# every relative import of every module is in the zip
for n in [n for n in names if n.endswith('.js')]:
    src = z.read(n).decode()
    for imp in re.findall(r"""(?:import|from)\s*\(?\s*['"](\.{1,2}/[^'"]+)['"]""", src):
        target = os.path.normpath(os.path.join(os.path.dirname(n), imp))
        need(target in names, f'{n} imports {imp}, which is not in the zip')
need(not any(n.startswith(('tests/', 'scripts/', '.')) for n in names), 'sweetspot.zip holds dev files')

zp = zipfile.ZipFile('dist/sweetspot-visualizer-plugin.zip'); pn = set(zp.namelist())
need(pn == {'manifest.json', 'plugin.js'}, f'plugin zip holds {sorted(pn)}')
pm = json.loads(zp.read('manifest.json'))
need(pm.get('id') == 'sweetspot-visualizer.reaplugin', f'plugin id is {pm.get("id")}')
need(pm.get('version') == v, f'plugin version is {pm.get("version")}, expected {v}')
need(f'version: "{v}"' in zp.read('plugin.js').decode(), 'plugin.js version was not stamped')

for b in bad: print('  ✗', b)
if bad: sys.exit(1)
print(f'✓ built v{v}: dist/sweetspot.zip ({len(names)} files), dist/sweetspot-visualizer-plugin.zip')
PY
rm -rf dist/skin dist/plugin
