# AGENTS.md: working on Sweetspot

This is **the** guide for coding agents and contributors: every instruction for working on this repo is here. Read it fully before changing anything.
- `CLAUDE.md` only points here.
- The look and feel, and how to add new components so they fit in, are in **[DESIGN.md](DESIGN.md)**.
- People start at `README.md`, which links back here.

## Quick reference

```bash
npm install && pip install -r tests/requirements.txt   # once
./scripts/serve.sh                     # then http://localhost:8765/?demo   (?demo&fast, ?demo&kb, ?api=host:8080)
./scripts/test.sh                      # everything CI runs: checks, lint, build, unit, integration, coverage
./scripts/test.sh --fast               # the same without integration tests and coverage
./scripts/check.sh && npx eslint .     # checks and lint, seconds
./scripts/integration.sh -k profiles   # some integration tests, in parallel slices
node scripts/coverage.mjs --update     # after coverage went up
```

- Change something: branch → tests → pull request. CI merges it when green and releases it. Never push to `main`.
- Visual change: mocks first (DESIGN.md §7), then build it the DESIGN.md §8 way.
- New code: tests in `tests/unit/` or `tests/integration/` (see *Adding tests*).

## What this is

Sweetspot is a **skin** for [Decaid](https://github.com/decentespresso/decaid), the app that runs a Decent DE1 espresso machine.
- The skin is a web page shown on the machine's 1280×800 Android tablet.
- It talks to Decaid at `http://localhost:8080`.
- The shot loop is **Coffee → Brew setup → Brew → Taste**. There are also Profiles (a step-by-step editor), Shot history and Settings.
- It is used daily on a real DE1XL. Every pull request merged into `main` ships to that machine within hours.

## Hard rules

1. **The repo is public. Never commit secrets.**
   - The Gemini API key lives only in the tablet's `localStorage` (`sweetspot.geminiKey`) and is sent only to Google.
   - The Visualizer password is typed by the user into the skin and stored by Decaid, encrypted.
   - Never put either in code, the Decaid store or a commit. Never type a password on the user's behalf.
   - `scripts/check.sh` scans for keys.
2. **No build step and no dependencies.** The app is plain HTML, CSS and ES modules, and stays that way. No npm, no bundler, no frameworks.
3. **`main` is production. Always work on a branch and open a pull request**, for every change, docs included. Nobody pushes to `main`, the owner neither (a ruleset blocks it). CI tests the pull request and squash-merges it when the **CI gate** is green; the merge makes a release that tablets install automatically (see *Releases*).
4. **Mocks first for visual changes.** Show the owner PNG mocks and wait for a yes before building UI (DESIGN.md §7, `/mock`). Bug fixes and wording tweaks don't need mocks.
5. **Follow [DESIGN.md](DESIGN.md).** Its rules came from the owner's reviews: one Back button design, one-word hold menus without icons, coral only for destructive items, Visualizer UI only when connected, the keyboard never zooms the app, and so on. New pages, sheets, rows, menus and settings are built as DESIGN.md §8 says.
6. **Every test passes before a pull request.** Run `./scripts/test.sh` (lint, checks, build, unit and integration tests, coverage) and look at the screenshots (see *Testing*). Line coverage may never drop.

## Set up once

- Node 22+, Python 3.10+, Google Chrome (or `python3 -m playwright install chromium`).
- `npm install` (ESLint, the only dev dependency) and `pip install -r tests/requirements.txt` (pytest, Playwright).
- The app itself has no dependencies and no build step: edit a file, reload the page.

## Run it

```bash
./scripts/serve.sh                       # http://localhost:8765
open http://localhost:8765/?demo         # simulated DE1 + scale + data
open "http://localhost:8765/?api=<tablet-ip>:8080"   # a real machine (needs a proxy; see Decaid doc/Skins.md)
```

URL switches:
- `?demo` uses the simulated machine (`js/demo.js`). `?demo&fast` runs it 10× faster.
- `?kb` forces the keyboard bar on a desktop browser.
- `?api=host:port` points at another Decaid.

## Testing: the demo machine

`?demo` swaps the Decaid client for `js/demo.js`. It has the same interface as `js/api.js`, with fake data:
- a DE1 that heats up and pulls realistic ~26 s shots (`?demo&fast`: 10× faster, ~3 s; the tests use it)
- a scale and a tank
- coffees, shot history and 8 real built-in profiles
- the Visualizer plugin, the share plugin, plugin install
- presence/sleep, devices, calibration and settings

Everything you build must work in the demo first. **When you add an API call, add it to `demo.js` too**, with realistic behaviour. Otherwise the demo throws and the smoke test fails.

```bash
./scripts/test.sh                                 # everything CI runs, in order (a few minutes); --fast skips integration
./scripts/integration.sh -k crawl                 # integration tests in slices side by side (SHARDS=n, LIMIT=seconds)
./scripts/check.sh                                # syntax, imports/exports, JSON, secrets, CSS variables (seconds)
./scripts/serve.sh & python3 scripts/smoke.py     # full walk-through in Chrome (~1.5 min), fails on any JS error
python3 scripts/smoke.py --only profiles,editors   # just some steps: load coffee brew taste history profiles editors settings keyboard
```

- `smoke.py` saves a screenshot of every screen to `/tmp/sweetspot-smoke/`. **Open them and look.** Many bugs are layout bugs that only show in a picture, like overlapping text or buttons pushed off-screen.
- Setup, once: `pip install playwright && python3 -m playwright install chromium`, or pass `--chrome /path/to/chrome`.

### The test suite (CI runs all of it on every pull request)

- **Lint**: `npx eslint .` (`eslint.config.js`, ESLint's recommended rules; `npm install` once).
- **Build**: `./scripts/build.sh` builds both release zips and checks them (manifest, every file `index.html` and the modules load, plugin id and version).
- **Unit tests** (`tests/unit/*.test.mjs`, `node --test`): pure modules (profile model, goals, steam, maintenance…), the real Decaid client against a fake `fetch`/WebSocket, Gemini, updates and our Decaid plugin. `tests/unit/setup.mjs` stands in for the browser.
- **Integration tests** (`tests/integration/`, pytest + Playwright in Chrome): the whole app on the fast demo machine, a **crawler** that taps one control of each kind on every screen and sheet (`test_crawl.py`), behaviour tests per feature, and the real client against a fake Decaid (`fake_decaid.py`). External services (Gemini, GitHub, Visualizer) are faked in `conftest.py`. Any page error fails the test. Screenshots go to `/tmp/sweetspot-tests/`.
- **Speed is a requirement: the integration tests must finish within 5 minutes in CI** (`scripts/integration.sh` runs 4 slices side by side and stops at 300 s). Keep tests quick:
  - Wait for the app, never for the clock: `app.settle()` (the page stopped changing), `app.until('state expression')`, `app.wait_view()`. No new fixed `app.wait(…)` unless the app itself waits that long (long press, tap vs double tap, the 1.5 s shot-id lookup).
  - Use the fast demo (`app.open()` does), and put slow work into unit tests where you can.
  - Animations are off in tests. A screen that rewrites itself all the time (even with the same content) slows every test on it, and the tablet too: only touch the page when a value changed.
- **Coverage ratchet**: `scripts/coverage.mjs` turns V8 coverage from both runs into line coverage of `js/**` and the plugin. It must stay at or above `coverage-baseline.json` (0.02 points of slack). When it rises, run `node scripts/coverage.mjs --update` and commit the baseline in the same change. A drop means more tests, never a lower baseline.
- New feature → new tests. Bug fix → a test that fails without the fix. Never skip or weaken a test to get green.

### Adding tests

| What changed | Test it in | How |
| --- | --- | --- |
| Logic without a screen (profile model, goals, dial-in, maintenance, `api.js`, Gemini, updater, plugin) | `tests/unit/<area>.test.mjs` | `node:test` + `assert`. Import the module directly. `helpers.mjs` has `fakeFetch(routes)` and `realProfiles()`; `setup.mjs` fakes `localStorage`, `location`, `navigator`, `requestAnimationFrame`. Use the demo (`client.startDemo()`) for an `api`. Mock time with `Date.now = …` instead of waiting. |
| Anything on a screen, a flow, a gesture | `tests/integration/test_<area>.py` | A function `test_…(app)`. `app.open()` loads the fast demo and waits for it. Then `app.click(sel)`, `app.hold(sel)` (long press), `app.double(sel)`, `app.start_shot()`, `app.shot_to_taste()`, `app.connect_visualizer(auto)`, `app.state('state.view')`, `app.until('expr')`, `app.settle()`, `app.wait_view('taste')`, `app.toast()`, `app.snap('name')`. External services are faked in `conftest.py` (`gemini_key`, `gemini_fails`, …). |
| A new screen or sheet | `tests/integration/test_crawl.py` | Add it to the crawler so every control on it gets tapped once. |
| The real Decaid client (not the demo) | `tests/integration/test_real_client.py` | `FakeDecaid(page).install()` in `fake_decaid.py`; add the REST route or socket message you need. |
| A new Decaid call | `js/demo.js` too | With realistic behaviour, so every test can use it. |

- Run just your test: `python3 -m pytest -q tests/integration/test_x.py -k name` or `node --import ./tests/unit/setup.mjs --test tests/unit/x.test.mjs`.
- Prove a bug-fix test: it must fail without the fix (stash only the app files and run it).
- Then `./scripts/test.sh`. If coverage went up: `node scripts/coverage.mjs --update`, and commit `coverage-baseline.json`.

Ways to drive the demo yourself in Playwright (see `scripts/smoke.py`):
- **Start a shot** the way the group head would:
  ```js
  const s = await import('/js/store.js'); const a = await import('/js/api.js');
  s.state.view = 'brew'; s.emit(); await a.api.requestState('espresso');
  ```
  The shot heats for 3 s, pours for about 26 s (a tenth of that with `?demo&fast`), then the app goes to Taste.
- **Read state**: `import('/js/store.js').then(s => s.state.view)`.
- **Connect Visualizer in the demo**:
  ```js
  await api.enablePlugin('visualizer.reaplugin', true);
  await api.setPluginSettings('visualizer.reaplugin', { Username: 'me', Password: 'x', AutoUpload: false });
  await (await import('/js/controller.js')).loadVisStatus();
  ```
- **Long press**: mouse down, wait 900 ms, mouse up (`gestures()` fires `longPress` after 600 ms). Scroll the row into view first.
- Hide the demo banner in screenshots: `#banner{display:none!important}`.

## Architecture

```
index.html           app shell: #header #view #sheet #drawer #scrim #sleep #banner
css/sweetspot.css    all styles; colour variables at the top
manifest.json        skin manifest (version is stamped by the release workflow)
js/boot.js           entry: the skin (main.js), or the phone's photo page (ui/phone.js) when opened with `?phone=<id>`
js/main.js           view map + render loop, screen fit (zoom), sleep screen, keyboard-bar init
js/store.js          state (one object) + prefs (localStorage); set() / emit() re-render on the next frame
js/controller.js     boot, live streams, shot recording/metrics, all user actions (`actions.*`), Visualizer status/upload
js/api.js            Decaid REST + WebSocket client (every endpoint is listed here)
js/demo.js           the simulated machine, same interface as api.js
js/profilemodel.js   DE1 profile steps ⇄ phases model (Fill/Pause/Pour/Finish); plain-words description; chart timeline (the Profiles preview)
js/quickmodel.js     Quick profiles: Decent's simple Pressure and Flow types ⇄ preinfuse / hold / decline + weight
js/goals.js          shot goals (from profile + user overrides) and the dial-in logic
js/share.js          Visualizer share codes (via our plugin) and import from a code
js/qr.js phonescan.js   the QR code, and Scan the bag with the phone: the tablet's QR opens `/?phone=<id>` on the phone, which leaves its photos in the skin store (`scan-<id>-<n>`) for the tablet to read
js/maint.js maxtime.js scales.js steam.js tank.js updater.js gemini.js saver.js   one feature each (saver.js: the sleep screen; its paintings are css/saver/<theme>/saver-1..5.jpg with themes vangogh, ukiyoe, deco, 16:10, under 600 KB each; a theme shows in Settings only when its images exist)
js/ui/*.js           one file per screen: header, setup (coffee + brew setup), brew, taste, history,
                     profiles, quick (the Quick editor: Decent's simple Pressure and Flow profiles), editor (the Steps editor), steamlive, overlays (menu,
                     sheets and the Settings page), keybar, chart/pchart/dials (drawing)
sweetspot-visualizer-plugin/   our Decaid plugin (gets Visualizer share codes)
scripts/             test.sh, check.sh, build.sh, coverage.mjs, smoke.py, serve.sh, release-status.sh, package.sh
tests/               unit/ (node --test) and integration/ (pytest + Playwright)
.claude/             slash commands and the project skill for Claude Code
```

How a screen works:
- `main.js` has a `VIEWS` map of `{ key, render, patch }`.
- On every `emit()`, if `state.view` or the view's `key()` changed, `render(el)` rebuilds the screen with `innerHTML`. Otherwise `patch(el)` updates live numbers.
- **Put everything a screen shows into its `key()`.** If you forget something, the screen won't refresh. The "Check now stuck on Checking…" bug was this.
- Each module keeps its own small state object (`P` profiles, `Q` quick editor, `E` steps editor, `H` history), and `bind(el)` adds the event handlers after rendering.

Overlays (`js/ui/overlays.js`):
- `openSheet(kind, opts)` → `renderSheet()` → `bindSheet()`.
- Settings is the exception. It is a **page** (`view: 'settings'`) rendered by the same code into `pageEl`.
- `closeAll()` restores the settings context when a sheet closes over it.

Gestures (`js/util.js`):
- `gestures(el, { tap, doubleTap, longPress })`.
- Others: `backButton(attrs, label)`, `menuSpot(row, box)`, `uploadIcon`.

Where data lives:
- **On the machine (Decaid)**: coffees, batches, profiles, shots (and their `annotations`), workflow, machine settings.
- **Decaid's skin store**: `/api/v1/store/sweetspot/<key>` with keys `goals`, `quickProfiles` (the favorites: the six slots on Brew setup; the name stayed so saved data keeps working), `nextGrind`, `maintenance`, `maxTime`.
- **The tablet's `localStorage`**: `prefs` (store.js), `sweetspot.geminiKey`, `sweetspot.coffeeSort`.

## Decaid: things learned the hard way

- **API**: REST under `/api/v1/...` and WebSockets under `/ws/v1/...`. See `js/api.js`. Decaid's source is at github.com/decentespresso/decaid (handlers in `lib/src/services/webserver/`).
- **A shot has stages** (substates): `preparingForShot` → `preinfusion` → `pouring` → `pouringDone`.
  - **`preparingForShot`** (several seconds) heats the water, and **Decaid tares the scale** then. Decaid starts the scale's timer at the first `preinfusion`/`pouring`. So shot time and yield start at the first flow, never at the button press (`recordSample()`, `shotToSeries()`). Counting from the button made the app say 24.5 s and 0.0 g while the scale said 18 s and 32 g. Decaid's stored shots include the heating seconds too.
  - **Shot timing ends at `pouringDone`.** After that the DE1 still reports flow that isn't real, so machine lines stop there. The cup-weight line continues.
  - The demo machine has the same stages, with the same tare (`PREP` in `demo.js`).
- **Shot IDs**: Decaid stores the shot itself, and we look up its ID about 1.5 s after the shot ends (`lastShotId()`).
  - Ratings go into `annotations`. When writing `annotations.extras`, **merge with what's there**: the Visualizer plugin keeps its `visualizerId` there (see `annotate()`).
- **Profiles**:
  - The JSON is DE1 v2: `steps[]` with `pump` (flow|pressure), `transition` (fast|smooth), `exit{type,condition,value}`, `limiter{value,range}`, and so on. Values may be strings.
  - `profilemodel.js` turns 54 of Decaid's 94 built-ins into phases for the Profiles preview and its plain-words text.
  - **Two editors.** A profile whose steps have the shape Decent's own app generates for its simple Pressure or Flow type opens in the **Quick** editor (`quickmodel.js`, `ui/quick.js`). Every other profile opens in the **Steps** editor (`ui/editor.js`). `profileKind()` decides; the list shows a Quick or Steps tag. Every save writes `metadata.editor` (`quick` or `steps`) on the profile record; `steps` wins over the shape, so a Steps profile that has the Quick shape stays in Steps (if Decaid drops the key, the shape decides).
  - **Decaid does not keep the profile `type` field** (its Profile model has no such field, so a stored profile comes back without it). So the shape of the steps decides, never `type`; `type` is only a hint when present (`advanced` is never Quick). The demo drops `type` too, so tests see what the real machine sends. The cost: a Steps profile that happens to have the Quick shape opens in Quick.
  - D-Flow (Damian Brakel's plugin, titles start `D-Flow / `) is a plain advanced profile here, so it opens in Steps.
  - In Quick, the thermometer moves every phase's temperature by the same amount, as in Decent's app (`change_espresso_temperature`).
  - Save updates your own profile; a built-in one saves as your copy; a new one is created.
- **DE1 profiles have no total-time limit.** "Never longer than" is enforced by Sweetspot (store key `maxTime`) and only works while Sweetspot runs.
- **Some calls are privileged** (flow calibration, some plugin management). They can return 401/403, so show the reason.
- **Visualizer**:
  - Decaid's built-in plugin `visualizer.reaplugin` uploads (endpoint `upload {shotId}`), imports share codes (`import {shareCode}`) and checks logins.
  - Visualizer creates **share codes only on its website** (`/shots/<id>/share`), and the browser can't read that reply (CORS). So **`sweetspot-visualizer-plugin`** (`sweetspot-visualizer.reaplugin`, endpoint `share {visualizerId}`) fetches it.
  - Codes last 1–2 h and are reused per shot.
- **Repo settings changes** through `gh` are blocked in agent sessions (HTTP 403), and so is creating repos. Ask the owner.

## Releases

- `.github/workflows/ci.yml`:
  1. **On every pull request**: **what changed** diffs the PR against `main`. **Lint, checks and build** always run. **Unit, integration and coverage** run only when something they cover changed (`manifest.json index.html css js sweetspot-visualizer-plugin tests scripts package*.json eslint.config.js coverage-baseline.json .github/workflows`); a docs-only change (README, AGENTS.md, DESIGN.md, docs/, .claude/) skips them. Then **CI gate**, which passes when the checks passed and the tests passed or were skipped on purpose. If you add a path that the tests depend on, add it to the regex in the `changes` job. The gate is the required check of the `main` ruleset (`.github/rulesets/main.json`: pull requests only, squash, no force push, no bypass for anyone).
  2. **merge when green** (`scripts/auto-merge.sh`, always the copy on `main`): squash-merges the tested commit when the PR's author is the repo owner (Claude's PRs are opened with the owner's account, so they count as the owner's). A PR by anyone else waits for the **owner's approving review of its current commit**; the approval can come before or after CI (job **merge on approval** runs on the review and merges once the CI gate is green; a new push needs a new approval). Never for a draft, a fork, or a PR labelled `no-auto-merge`. Then it starts the release on `main`. The ruleset does not require approvals (the owner can't approve their own PRs): this rule lives in the workflow only.
  3. **Release** (`main` only, no second test run: `main` takes nothing but pull requests that passed): version `<major.minor from manifest.json>.<last tag + 1>`, built with `scripts/build.sh`, published as `vX.Y.N` with `sweetspot.zip`, `sweetspot-skin.zip` (the same file; it sorts first, so Decaid's install with an empty asset name picks the skin and not the plugin) and `sweetspot-visualizer-plugin.zip`. If no app file (`manifest.json index.html css js sweetspot-visualizer-plugin`) changed since the last tag, nothing is released.
- If any check fails, nothing is merged or released.
- The tablet checks GitHub every 3 h and installs the update while idle on the Coffee screen, if **Update automatically** is on. Otherwise it waits for Settings → App → Updates → Install.
- `./scripts/release-status.sh` shows the latest release, its files and the last workflow runs. **After the merge, confirm the new tag exists.**

Commit like this. Write a short subject in the imperative, then a body that explains what and why:

```bash
git checkout -b claude/<short-name>
git add -A && git commit -m "Short imperative subject" -m "What changed and why, in plain words."
git push -u origin HEAD
gh api repos/assafey/sweetspot/pulls -f title='…' -f head="$(git branch --show-current)" -f base=main -f body='…'   # or gh pr create --fill
```

## Tools for agents

Claude Code reads `CLAUDE.md`, which loads this file and DESIGN.md. The same steps work in any agent.
- Slash commands in `.claude/commands/`:
  - `/test`: the test suite, or part of it.
  - `/check`: the fast checks.
  - `/smoke`: the walk-through with screenshots.
  - `/mock`: mocks on the real app.
  - `/ship`: test → commit → pull request → confirm the release.
  - `/release-status`: the latest release and CI runs.
- Skill `.claude/skills/sweetspot-dev/`: the short version of this guide.

## Definition of done

- [ ] `./scripts/test.sh` passes: lint, checks, build, unit and integration tests, coverage not lower (baseline raised if it went up).
- [ ] New behaviour has tests; a bug fix has a test that fails without it.
- [ ] `python3 scripts/smoke.py` passes and you looked at the screenshots of the screens you touched.
- [ ] New API calls are in `api.js` **and** `demo.js`.
- [ ] Anything the screen shows is in its `key()`.
- [ ] UI follows DESIGN.md, and mocks were approved for visual changes.
- [ ] No secrets. Visualizer UI hidden when it isn't connected.
- [ ] The PR merged by itself, and the release tag exists, and you told the owner the version and what to try on the machine.

## Talking to the owner

- The owner reads on a phone and tests on the real machine. Keep updates short and use plain words.
- Say which version to install and what to check.
- Say clearly what was tested only in the demo and not on the real DE1.
- Send screenshots or mocks as PNG files.
