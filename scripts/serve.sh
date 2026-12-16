#!/usr/bin/env bash
# Serve the skin locally. Open http://localhost:${PORT:-8765}/?demo for the
# simulated machine, or ?api=<tablet-ip>:8080 for a real one (see AGENTS.md).
cd "$(dirname "$0")/.." && exec python3 -m http.server "${PORT:-8765}"
