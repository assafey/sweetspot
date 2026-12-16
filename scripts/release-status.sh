#!/usr/bin/env bash
# Latest release, its files, and whether it matches the last commit on main.
#   ./scripts/release-status.sh
set -euo pipefail
repo=assafey/sweetspot
gh api "repos/$repo/releases/latest" --jq '"latest: \(.tag_name)  (\(.published_at))\nfiles:  \([.assets[].name] | join(", "))\ncommit: \(.target_commitish)"'
echo "main:   $(git rev-parse HEAD)"
echo "runs:"
gh api "repos/$repo/actions/runs?per_page=3" --jq '.workflow_runs[] | "  \(.status)/\(.conclusion // "-")  \(.head_sha[0:7])  \(.display_title)"'
