---
description: Run the test suite (everything CI runs), or part of it
argument-hint: "[fast | unit | integration [-k name] | lint | coverage]"
---
Run what `$ARGUMENTS` asks for; with no argument, run everything:

- (none): `./scripts/test.sh`: checks, lint, build, unit, integration (parallel slices, 5 min limit), coverage.
- `fast`: `./scripts/test.sh --fast` (no integration, no coverage).
- `unit`: `npm run test:unit`
- `integration`: `./scripts/integration.sh` plus any pytest arguments, e.g. `-k profiles`.
- `lint`: `./scripts/check.sh && npx eslint .`
- `coverage`: `node scripts/coverage.mjs` (after a full run); `--update` when it went up.

On a failure: read the error, open the screenshots in `/tmp/sweetspot-tests/` and the slice logs in `/tmp/sweetspot-integration/`, fix the cause, and rerun just that test (`python3 -m pytest -q tests/integration/test_x.py -k name`). Never skip or weaken a test.
