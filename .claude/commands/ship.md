---
description: Test, commit, open a pull request (CI merges it when green and releases) and confirm the release
argument-hint: "<commit subject>"
---
`main` is production: a merge releases to the owner's espresso machine. Nobody pushes to `main` (a ruleset blocks it): every change, docs too, goes through a pull request that CI merges when every check passes.

1. `./scripts/test.sh` (or at least `./scripts/test.sh --fast` plus the integration tests you touched). It must pass. If coverage went up: `node scripts/coverage.mjs --update` and commit `coverage-baseline.json`.
2. For UI work: `/smoke` and look at the screenshots.
3. `git status`. No secrets, no stray files (screenshots, `/tmp` copies).
4. Branch and commit: `git checkout -b claude/<short-name>`, then `git add -A && git commit -m "$ARGUMENTS" -m "<what and why, plain words>"`.
5. `git push -u origin HEAD` and open a pull request to `main` (`gh pr create --fill`, or `gh api repos/assafey/sweetspot/pulls -f title=… -f head=<branch> -f base=main -f body=…` where GraphQL is blocked). CI runs lint, checks, build, unit + integration tests and the coverage ratchet; "CI gate" green → it squash-merges by itself (label `no-auto-merge` holds it back).
6. Watch it: `gh pr checks --watch`. A failure: read the log (`gh run view --log-failed`), fix, push again.
7. After the merge, CI releases from `main` (no second test run). `./scripts/release-status.sh` shows the new tag with both zips (docs/tests-only changes make no release).
8. Tell the owner: the version, what changed, what to try on the machine, and what was only tested in the demo.
