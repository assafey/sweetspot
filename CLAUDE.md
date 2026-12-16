# CLAUDE.md

The project guide for all agents is **AGENTS.md**. Read it fully before working; the look and feel rules are in **DESIGN.md**.

@AGENTS.md
@DESIGN.md

## Claude Code extras

- Slash commands in `.claude/commands/`:
  - `/check`: fast checks.
  - `/smoke`: the demo-machine walk-through with screenshots.
  - `/mock`: mocks on the real app.
  - `/ship`: test → commit → pull request (CI merges when green) → confirm the release.
  - `/release-status`.
- Project skill `.claude/skills/sweetspot-dev/`: the whole workflow (demo testing, mocks, Decaid notes, release). It loads automatically for work in this repo.
- The owner reviews on a phone. Send screenshots or mocks as PNG files, not descriptions.
