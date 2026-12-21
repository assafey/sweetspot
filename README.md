# Sweetspot

A modern dial-in skin for the Decent Espresso DE1, built on [Decaid](https://github.com/decentespresso/decaid).
Every shot is one loop: **pick the coffee → set up → brew → taste → adjust**.

**Working on the code?** See *Develop* below, then **[AGENTS.md](AGENTS.md)**, the full guide (also for coding agents): how it's built, how to test, how releases work. **[DESIGN.md](DESIGN.md)** has the look and feel and how to add new components.

## Screens

Real screenshots of the app on the demo machine, at the tablet's 1280×800.

| Coffee | Brew setup |
| --- | --- |
| ![Coffee: pick a coffee](docs/screenshots/1-coffee.png) | ![Brew setup: grind, dose, yield and profile](docs/screenshots/2-brew-setup.png) |

| Brew | Taste |
| --- | --- |
| ![Brew: live pressure, flow and weight](docs/screenshots/3-brew.png) | ![Taste: the shot against its goals, with a dial-in hint](docs/screenshots/4-taste.png) |

![Profile editor: D-Flow with Fill, Pause, Pour and Finish](docs/screenshots/5-profile-editor.png)

## What it does

- **Coffee**: a grid of your coffees (search; sort by recent, A–Z or freshest), with days off roast. Picking a coffee loads its last recipe: profile, grind, dose and yield. A new coffee starts empty.
- **Brew setup**: grind, dose and yield on big drum pickers, favorite profiles, shot goals taken from the profile, and a readiness check (group temperature, water, scale).
- **Brew**: live pressure, water flow, flow into the cup and temperature, with the previous shot underneath. Shots start from the group head.
- **Taste**: the shot against its goals, a rating suggested from the goals, balance, body, notes, and a dial-in hint ("grind finer → 1.2", with a button to use it). You can save with a rating or save without one, or skip this screen in Settings.
- **Profiles**: a searchable list with a preview. Hold a profile to hide it (it stays on the machine and in your history); the Hidden tab brings it back. You can make a profile step by step (Fill → Pause → Pour → Finish), with an "In plain words" description, or import one from a 4-letter share code.
- **Shot history**: every shot with its chart and goals, compare two shots, upload to Visualizer, and share a shot's profile as a code.
- **Header**: Tare, Flush, Hot water, Steam. Tap to run, double-tap for settings, and each one lights up whenever the machine is doing it. Steaming opens a live screen with a milk temperature estimate, and the steam settings have a switch to turn the steam heater off.
- **Settings**:
  - **Machine**: maintenance reminders and cycles (backflush, descale, filter, transport), calibration, sleep and wake times, tablet battery care, scales.
  - **App**: brewing checks, °C/°F, a screen saver (paintings or a clock) while the machine sleeps, AI bag reading with your own Gemini key, Visualizer, updates.

## Install on the machine

1. In Decaid open the skin selector (Settings → Web Interface → Active Skin, or Launcher → Skins → cogwheel) and choose **Install skin → GitHub Release**.
2. Enter repository `assafey/sweetspot`. The asset name can stay empty (or use `sweetspot.zip`).

After that it updates itself. Every change merged into `main` (after all tests pass) publishes a release, and Sweetspot installs it while the machine is idle (Settings → App → Updates).

To share profile codes, Sweetspot uses its own small Decaid plugin, **sweetspot-visualizer-plugin**. Sweetspot installs it the first time you tap Share. If Decaid refuses, install it once from Decaid: Settings → Plugins → Install from GitHub release, repository `assafey/sweetspot`, file `sweetspot-visualizer-plugin.zip`.

## Try it without a machine

```bash
./scripts/serve.sh
# open http://localhost:8765/?demo
```

The demo machine simulates a DE1, a scale, coffees, shots and profiles, so every screen works in a normal browser.

## Develop

The app is plain HTML, CSS and JavaScript modules: no build step, no frameworks, no runtime dependencies. The tools below are only for checks and tests. The full guide (architecture, Decaid notes, conventions) is **[AGENTS.md](AGENTS.md)**; look and feel rules are in **[DESIGN.md](DESIGN.md)**.

### Set up once

- Node 22+ and Python 3.10+, and Google Chrome (or Playwright's Chromium).
- `npm install` (ESLint only)
- `pip install -r tests/requirements.txt` (pytest and Playwright). Without Chrome: `python3 -m playwright install chromium`.

### Run it

| Address | What |
| --- | --- |
| `./scripts/serve.sh` → `http://localhost:8765/?demo` | the demo machine |
| `?demo&fast` | the demo machine 10× faster (what the tests use) |
| `?demo&kb` | the on-screen keyboard bar on a desktop browser |
| `?api=<tablet-ip>:8080` | a real machine's Decaid (needs a proxy, see Decaid's `doc/Skins.md`) |

### Check and test

| Command | What it does | Time |
| --- | --- | --- |
| `./scripts/test.sh` | **everything CI runs**, in order: checks, lint, build, unit, integration, coverage | ~3–5 min |
| `./scripts/test.sh --fast` | all of it except the integration tests and coverage | ~30 s |
| `./scripts/check.sh` | JS syntax, imports/exports, JSON, secrets, CSS variables | seconds |
| `npx eslint .` | lint (`eslint.config.js`) | seconds |
| `./scripts/build.sh` | builds and checks both release zips into `dist/` | seconds |
| `npm run test:unit` | unit tests, `tests/unit/*.test.mjs` (node's own test runner) | ~20 s |
| `./scripts/integration.sh` | integration tests in Chrome, in slices side by side; `-k name` for some; `SHARDS=n`, `LIMIT=seconds` | ~2–4 min |
| `python3 -m pytest tests/integration/test_profiles.py` | one integration file | |
| `node scripts/coverage.mjs` | line coverage of the last run (`--check` against the baseline, `--update` to raise it) | |
| `python3 scripts/smoke.py` | a walk through every screen with screenshots in `/tmp/sweetspot-smoke/` | ~1.5 min |

### Add tests

- **Unit tests** (`tests/unit/<area>.test.mjs`, `node:test`) for logic without a screen: profile model, goals, dial-in, the Decaid client, plugins. `tests/unit/setup.mjs` stands in for the browser, `helpers.mjs` has a fake `fetch` and real profiles.
- **Integration tests** (`tests/integration/test_<area>.py`, pytest) for anything you can see or tap. Each test gets `app`, the app in Chrome on the fast demo machine, with helpers such as `app.open()`, `app.click()`, `app.hold()`, `app.start_shot()`, `app.shot_to_taste()`, `app.state('state.view')`, `app.until(...)`, `app.settle()` and `app.snap()` (see `conftest.py`). Any JavaScript error fails the test.
- New behaviour gets a test; a bug fix gets a test that fails without the fix. Tests must stay quick: wait for the app (`settle`, `until`), never for the clock.
- **Coverage never drops**: line coverage (now about 98%) must stay at or above `coverage-baseline.json`. When it goes up, run `node scripts/coverage.mjs --update` and commit the baseline.

### Change and release

- **Never push to `main`.** Make a branch, commit, push it and open a pull request. CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs every check above on the pull request (the integration tests must finish within 5 minutes). When all pass it merges the pull request by itself and publishes a release (`vX.Y.N`), which the machine installs. A pull request labelled `no-auto-merge` waits for a person.
- Visual changes start with mocks for the owner, and new pages, sheets, rows, menus and settings are built the way [DESIGN.md](DESIGN.md) §8 describes.
- `./scripts/release-status.sh` shows the latest release and CI runs.

## Privacy

The repository is public. Your Gemini key stays on the tablet and goes only to Google. Your Visualizer login is stored by Decaid, encrypted. Neither is ever part of this code.
