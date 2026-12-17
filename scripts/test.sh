#!/usr/bin/env bash
# Everything CI runs before a merge, in the same order. Any failure stops it.
#   ./scripts/test.sh            all steps
#   ./scripts/test.sh --fast     no integration tests (coverage is not checked then)
# Needs node 22+, python3 with pytest + playwright, and Chrome (see AGENTS.md).
set -euo pipefail
cd "$(dirname "$0")/.."
FAST=0; [ "${1:-}" = "--fast" ] && FAST=1

step() { printf '\n━━ %s\n' "$1"; }

step "Checks (syntax, imports, JSON, secrets, CSS variables)"
./scripts/check.sh

step "Lint (ESLint)"
if [ -x node_modules/.bin/eslint ]; then node_modules/.bin/eslint .
elif command -v eslint >/dev/null; then eslint .
else echo "ESLint is not installed: run 'npm install' (CI always runs it)"; [ -n "${CI:-}" ] && exit 1; fi

step "Build (release zips)"
./scripts/build.sh

rm -rf .coverage coverage
step "Unit tests"
NODE_V8_COVERAGE=.coverage/v8 node --import ./tests/unit/setup.mjs --test --test-force-exit tests/unit/*.test.mjs

[ $FAST = 1 ] && { echo; echo "✓ fast checks passed (integration tests and coverage skipped)"; exit 0; }

step "Integration tests (Chrome, demo machine and fake Decaid; slices side by side, 5 min limit)"
./scripts/integration.sh

step "Line coverage (must not drop below coverage-baseline.json)"
node scripts/coverage.mjs --check

echo; echo "✓ all tests and checks passed"
