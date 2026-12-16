#!/usr/bin/env bash
# Fast checks before every commit (also run by the release workflow; a
# failure means no release). No dependencies beyond node and python3.
#   ./scripts/check.sh
set -euo pipefail
cd "$(dirname "$0")/.."
fail=0

echo "• JavaScript syntax"
for f in js/*.js js/ui/*.js sweetspot-visualizer-plugin/plugin.js; do
  node --check "$f" 2>/dev/null || { echo "  ✗ $f"; node --check "$f" || true; fail=1; }
done

echo "• JSON files"
for f in manifest.json sweetspot-visualizer-plugin/manifest.json; do
  python3 -m json.tool "$f" >/dev/null || { echo "  ✗ $f"; fail=1; }
done

echo "• Imports resolve"
python3 - <<'PY' || fail=1
import re, os, sys
bad = []
for root in ('js', 'js/ui'):
    for name in os.listdir(root):
        if not name.endswith('.js'): continue
        path = os.path.join(root, name)
        src = open(path, encoding='utf-8').read()
        for m in re.finditer(r"""(?:import|from)\s*['"](\.{1,2}/[^'"]+)['"]""", src):
            target = os.path.normpath(os.path.join(root, m.group(1)))
            if not os.path.exists(target): bad.append(f"{path} → {m.group(1)}")
        # named imports exist in the target module
        for m in re.finditer(r"import\s*\{([^}]*)\}\s*from\s*['\"](\.{1,2}/[^'\"]+)['\"]", src):
            target = os.path.normpath(os.path.join(root, m.group(2)))
            if not os.path.exists(target): continue
            tsrc = open(target, encoding='utf-8').read()
            for n in [x.strip().split(' as ')[0] for x in m.group(1).split(',') if x.strip()]:
                if not re.search(r"export\s+(?:async\s+)?(?:function\*?|const|let|class)\s+" + re.escape(n) + r"\b", tsrc) and not re.search(r"export\s*\{[^}]*\b" + re.escape(n) + r"\b", tsrc):
                    bad.append(f"{path}: '{n}' is not exported by {m.group(2)}")
for b in bad: print("  ✗", b)
sys.exit(1 if bad else 0)
PY

echo "• No secrets (the repo is public)"
if git grep -nE "AIza[0-9A-Za-z_-]{30,}|ghp_[0-9A-Za-z]{30,}|sk-[A-Za-z0-9]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY" -- . ':!scripts/check.sh' >/dev/null 2>&1; then
  git grep -nE "AIza[0-9A-Za-z_-]{30,}|ghp_[0-9A-Za-z]{30,}|sk-[A-Za-z0-9]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY" -- . ':!scripts/check.sh'; fail=1
fi

echo "• CSS colour variables are defined"
python3 - <<'PY' || fail=1
import re, glob, sys
css = open('css/sweetspot.css', encoding='utf-8').read()
defined = set(re.findall(r'(--[\w-]+)\s*:', css))
used = set()
for f in ['css/sweetspot.css', *glob.glob('js/**/*.js', recursive=True)]:
    used |= set(re.findall(r'var\((--[\w-]+)\s*\)', open(f, encoding='utf-8').read()))  # var(--x, fallback) is allowed
missing = sorted(used - defined)
for m in missing: print("  ✗ undefined", m)
sys.exit(1 if missing else 0)
PY

[ $fail -eq 0 ] && echo "✓ all checks passed" || { echo "✗ checks failed"; exit 1; }
