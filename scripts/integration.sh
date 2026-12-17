#!/usr/bin/env bash
# Runs the integration tests in N slices side by side (one Chrome each) and fails
# if any slice fails or the whole run takes longer than the limit.
#   ./scripts/integration.sh            N = number of CPUs, limit 5 minutes
#   SHARDS=2 LIMIT=600 ./scripts/integration.sh
#   ./scripts/integration.sh -k crawl   extra arguments go to pytest
set -uo pipefail
cd "$(dirname "$0")/.."
N="${SHARDS:-$(nproc 2>/dev/null || echo 2)}"
LIMIT="${LIMIT:-300}"
LOGS="${TMPDIR:-/tmp}/sweetspot-integration"
rm -rf "$LOGS" && mkdir -p "$LOGS"

start=$(date +%s)
pids=()
for k in $(seq 1 "$N"); do
  timeout "$LIMIT" python3 -m pytest -q -p no:cacheprovider --shard="$k/$N" "$@" tests/integration >"$LOGS/shard-$k.log" 2>&1 &
  pids+=($!)
done

fail=0
for k in $(seq 1 "$N"); do
  wait "${pids[$((k-1))]}"; rc=$?
  last=$(grep -E "passed|failed|error|no tests ran" "$LOGS/shard-$k.log" | tail -1)
  if [ $rc -eq 124 ]; then echo "✗ slice $k/$N: stopped after ${LIMIT}s (too slow)"; fail=1
  elif [ $rc -ne 0 ] && [ $rc -ne 5 ]; then echo "✗ slice $k/$N: $last"; fail=1
  else echo "✓ slice $k/$N: $last"; fi
done
secs=$(( $(date +%s) - start ))

if [ $fail -ne 0 ]; then
  for k in $(seq 1 "$N"); do
    grep -qE "failed|error|Error" "$LOGS/shard-$k.log" && { echo; echo "━━ slice $k"; grep -vE "^\.+ *\[|^$" "$LOGS/shard-$k.log" | tail -60; }
  done
  echo; echo "✗ integration tests failed (${secs}s)"; exit 1
fi
echo "✓ integration tests passed in ${secs}s ($N slices)"
