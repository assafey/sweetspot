---
name: sweetspot-dev
description: How to change, test and release the Sweetspot Decent DE1 skin. Use for any work in this repo, including adding or changing screens, Decaid API calls, profiles, Visualizer, mocks, testing on the demo machine, and shipping a release.
---

# Working on Sweetspot

Sweetspot is a skin for Decaid, the app that runs a Decent DE1. It is plain HTML, CSS and JS modules with no build step. A merge to `main` installs itself on the owner's machine. Agents open pull requests; CI tests and merges them.
The full guide is `AGENTS.md`, and the look and feel rules are in `DESIGN.md`. This skill is the short version of the loop.

## The loop

1. **Understand**: read the files for the screen (`js/ui/<screen>.js`), plus `js/controller.js` actions and `js/api.js` endpoints. Check how Decaid behaves in its source (github.com/decentespresso/decaid, `lib/src/services/webserver/`) rather than guessing.
2. **Visual change? Mock first.** Run `/mock`: real screens in `?demo`, proposed parts injected and outlined in amber dashes, sent as PNGs. Wait for the owner's yes.
3. **Build** within the existing patterns:
   - Screen state lives in a module object. `render(el)` builds the HTML and `bind(el)` adds the handlers.
   - **Everything shown must be in the view's `key()`.**
   - Use `backButton()`, `gestures()`, `menuSpot()`, `.btn`/`.btn.primary`, `.srow`, `.pmenu`, and CSS variables only.
   - A new Decaid call goes in `js/api.js` **and** `js/demo.js`.
   - Never store secrets in the repo, the Decaid store or code.
4. **Test on the demo machine** and **add tests** (AGENTS.md → *Adding tests*: unit in `tests/unit/`, integration in `tests/integration/` with the `app` fixture):
   - `./scripts/test.sh` (everything), or `./scripts/test.sh --fast` while you work
   - `./scripts/check.sh`
   - `(./scripts/serve.sh >/tmp/srv.log 2>&1 &) ; sleep 1; python3 scripts/smoke.py [--only steps]`
   - Then **open the screenshots** in `/tmp/sweetspot-smoke/`.
   - For a new flow, write a small Playwright script: start a shot with `api.requestState('espresso')` while `state.view = 'brew'`, and long press by holding the mouse 900 ms.
5. **Ship**: `./scripts/test.sh`, then `/ship "<subject>"` → pull request → CI merges when green → `./scripts/release-status.sh` shows the new tag with both zips.
6. **Report** to the owner in a few lines: the version, what changed, what to try on the machine, and what was only tested in the demo.

## Things that bite

- The screen didn't update → its `key()` is missing the value.
- The demo throws "not a function" → the API call was added to `api.js` but not to `demo.js`.
- A colour shows white → you used an undefined CSS variable. There is no `--red`; use `--coral`. `check.sh` catches this.
- Ratings wipe the Visualizer badge → you didn't merge `annotations.extras` with what's already there.
- Shot data after `pouringDone` isn't real flow.
- Shot time and yield start at the first flow, not at the button: the machine first heats the water while Decaid tares the scale (`preparingForShot`).
- A slow test: wait for the app (`app.settle()`, `app.until()`), never a fixed pause; integration tests must finish within 5 minutes in CI.
- The keyboard must not zoom the app. Text fields go through the keyboard bar (`?kb` to test on a desktop).
- Visualizer UI shows only when `state.vis.connected`.
- `gh` can't change repo settings or create repos from an agent session. Ask the owner.
