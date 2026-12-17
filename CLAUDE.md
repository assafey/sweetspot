# CLAUDE.md

The project guide for all agents is **AGENTS.md**. Read it fully before working; the look and feel rules are in **DESIGN.md**.

@AGENTS.md
@DESIGN.md

## Quick reference

```bash
./scripts/serve.sh                     # then http://localhost:8765/?demo   (?demo&fast, ?demo&kb, ?api=host:8080)
./scripts/test.sh                      # everything CI runs (checks, lint, build, unit, integration, coverage)
./scripts/test.sh --fast               # without integration tests
./scripts/check.sh && npx eslint .     # checks and lint, seconds
./scripts/integration.sh -k profiles   # some integration tests, in parallel slices
node scripts/coverage.mjs --update     # after coverage went up
```

- Tests: unit in `tests/unit/` (node), integration in `tests/integration/` (pytest + Playwright, the `app` fixture). How to add them: AGENTS.md → *Adding tests*.
- Never push to `main`: branch → pull request → CI merges when green and releases (`/ship`).

## Claude Code extras

- Slash commands in `.claude/commands/`:
  - `/test`: the whole test suite, or part of it.
  - `/check`: fast checks.
  - `/smoke`: the demo-machine walk-through with screenshots.
  - `/mock`: mocks on the real app.
  - `/ship`: test → commit → pull request (CI merges when green) → confirm the release.
  - `/release-status`.
- Project skill `.claude/skills/sweetspot-dev/`: the whole workflow (demo testing, mocks, Decaid notes, release). It loads automatically for work in this repo.
- The owner reviews on a phone. Send screenshots or mocks as PNG files, not descriptions.
