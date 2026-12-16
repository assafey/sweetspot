---
description: Check, commit, push to main (= release to the machine) and confirm the release
argument-hint: "<commit subject>"
---
Pushing to `main` releases to the owner's espresso machine. Only ship work that passed the checks.

1. `./scripts/check.sh`. It must pass.
2. If app files changed since the last smoke run: `/smoke` (at least the steps you touched) and look at the screenshots.
3. `git status`. Make sure no secrets and no stray files (screenshots, `/tmp` copies) are staged.
4. Commit: subject "$ARGUMENTS" (imperative, short), and a body that explains what changed and why in plain words.
   `git add -A && git commit -m "<subject>" -m "<body>"`
5. `git push origin main`, wait about 60 s, then `./scripts/release-status.sh`. Confirm a new tag with both `sweetspot.zip` and `sweetspot-visualizer-plugin.zip`, unless the change was docs-only, which doesn't release.
6. Tell the owner: the version, what changed, and what to try on the machine. Say what was only tested in the demo.
