---
description: Show the latest release, its files and recent workflow runs
---
Run `./scripts/release-status.sh` and summarise: the latest tag, whether it matches `HEAD`, and whether the last run failed. If it failed, use `gh api repos/assafey/sweetspot/actions/runs/<id>/logs` or the jobs endpoint to see why.
