# Sweetspot design

The look and feel rules for Sweetspot. Read this before changing or adding any screen.
These rules come from decisions the owner made while reviewing mocks. Don't change one without asking.

- §1–6 describe the look and feel: who it's for, layout, colour, type, components and behaviour.
- §7 is the process: mocks first.
- §8 says exactly how to add a page, a sheet, a list, a hold menu, a setting or a live value so it fits in.

## 1. What it is, and who it's for

- A dial-in companion for one Decent DE1XL. It runs on the machine's 1280×800 landscape tablet, at arm's length, often with wet hands.
- Every shot is one loop: **Coffee → Brew setup → Brew → Taste**, then adjust.
- Big numbers, few words. If something is important while brewing, you should be able to read it from a step away.
- Calm and warm. A dark espresso-brown base, cream for actions, and colour only when it means something.

## 2. Layout

- Everything is designed at **1280×800** and scaled with CSS `zoom` (`fitToScreen` in `js/main.js`). Never design for other sizes.
- The on-screen keyboard must **never** shrink or zoom the app. Typing happens in the **keyboard bar** at the top (`js/ui/keybar.js`). It holds a large copy of the field, plus Clear and Done.
- **Top bar** (28 px): the date and clock at the **top right**, for example "Wednesday, 16 December, 2026 · 21:34". The middle is left free for the system's three-dot handle.
- **Header**:
  - Left: menu, then Tare, Flush, Hot water, Steam. Each lights up white while the machine runs it, even when it was started from the group head. Tap runs it; double-tap opens its settings.
  - Centre, under the camera: the **4-icon step selector**. The icons are a bean, sliders, a cup, and a star pyramid (three stacked stars) for Taste.
  - Right: status chips for Group, Water, Tank and Scale.
- **Pages, not modals, for whole features.** Profiles, Shot history, Settings and the profile editor are full pages.
  - Modals are for one quick decision or a single value: pickers, confirmations, a share code, "New profile".
- **Menu pages start with the Back button** at the top left, next to the page title: `‹ Back`, created by `backButton()` in `js/util.js`. It is the same design as Brew's "Back to brew setup". Never use Close, Done, ✕ or ← for leaving a page.
- **Two-column pages**: a list on the left (about 400 px) and the detail on the right.

## 3. Colour

All colours are CSS variables in `css/sweetspot.css`. Use only the variables, and never a new hex value without a reason. `scripts/check.sh` fails if a variable you use isn't defined.

| Variable | Use |
| --- | --- |
| `--bg`, `--bg-deep` | Page background |
| `--surface`, `--surface-2`, `--surface-3` | Cards, list rows, secondary buttons (from darker to lighter) |
| `--line`, `--line-2` | Dividers, outlines |
| `--text`, `--text-2`, `--muted`, `--faint` | Text: main, secondary, hints, the least important |
| `--cream` | Primary actions, the selected item's border, the active step |
| `--ink` | Text on cream |
| `--green` | Pressure line; goal met; "ok" |
| `--blue` | Water-flow line |
| `--amber` | Your overrides of a profile value; goals missed; dial-in hints; things to look at |
| `--coral` | Errors and **destructive** text (Delete, Confirm). It's the only "red": there is no `--red` |
| purple `#A78BFA` | Pause / bloom phase |
| teal `#5fd0c4` | Visualizer, and only Visualizer |

Charts use the same colours everywhere:
- pressure: green
- water flow: blue
- flow into the cup: yellow-orange
- temperature: red-pink, on the right-hand scale
- phases: Fill blue, Pause purple, Pour green, Finish amber

- **Temperatures** are stored and sent in °C. Show them with `tdeg()` / `tv()` / `tunit()` from `js/util.js` so Settings → App → Display can switch to °F. Not yet converted: the profile editors, and the steam screen and sheet (they stay °C).

## 4. Type

- **Geist** for text and **Geist Mono** (`.mono`, tabular numbers) for every number the user reads or sets.
- Sizes:
  - Page titles: 32 px, bold.
  - Picker values: 88–96 px mono.
  - Tile values: about 30 px mono.
  - Body: 15 px.
  - Secondary lines: 12–13 px muted.
- **Sentence case** everywhere. No ALL CAPS except the small section labels (`.sgroup` / `.label`).

## 5. Components

- **Buttons**:
  - `.btn` is the secondary button (surface-3). `.btn.primary` is cream with ink text, and there is one per area.
  - Heights are 48–56 px, and tap targets are never under 44 px.
  - Labels say what will happen: "Save with rating", "Save without rating", "Use grind 1.2 next".
- **Lists** (coffees, shots, profiles, settings sections):
  - Each row is a card on `--surface`: a bold title line and a muted detail line.
  - The **selected row has a 1.5 px cream border**.
  - Small tags sit on the right of the row (Built-in, ★, V).
- **Hold menus** (long press a row):
  - Plain **one-word** items in white: Share, Delete, Edit, Duplicate, Pin.
  - **No icons, no explanations, no title line.**
  - Destructive items are coral. Tapping Delete turns it into a coral **Confirm** instead of opening a dialog.
  - The menu opens just under the held row (`menuSpot()`).
- **Settings**:
  - A page with a **two-icon toggle** in the selector style: a gear for Machine and a phone for App.
  - Each section is its own **list-style tab** on the left (title + one short line). Rows sit on the right.
  - Toggles turn on and off. Numbers use − / + steppers.
  - Section names are short: Maintenance, Calibration, Sleep and wake, Battery, Scale / Brewing, AI, Visualizer, Updates.
- **Value pickers** (grind, dose, target yield):
  - All three use the same vertical **drum**, with the value huge on the left.
  - There are ± 0.1 nudge buttons and quick chips ("Back to 1.4", ratios, "Profile 36.0").
  - Markers on the drum: amber for "before" or "profile", green for "hint" or "scale".
  - Grind: up is coarser, and it goes down to −10.
- **Goals**:
  - Shown as goal cards: a green ✓ when the goal is met, an amber ↓/↑ when it's missed.
  - Values the user overrode are amber and have Reset.
- **Charts**:
  - A **profile chart** is one continuous target line. It is green where the pump holds a pressure, blue where it holds a flow, and purple dashed for a bloom.
  - Steps join each other: a solid riser for a jump, and a thin grey dashed riser where control switches between pressure and flow.
  - Caps are dotted lines.
  - No floating, disconnected pieces.
- **Toasts**: one short sentence at the bottom, for example "Shot saved with rating" or "Uploaded to Visualizer ✓".
- **Empty, loading and error states** say what to do next in one line, for example: "Turn on Visualizer in Settings → App → Visualizer first."

## 6. Behaviour

- **The machine is the source of truth.**
  - Buttons light up for whatever the machine is doing, wherever it was started.
  - The Brew screen locks only once a shot is running from the group head.
- **Nothing is saved behind the user's back.**
  - A suggested rating is pre-selected but only saved on Save.
  - Settings that live on the machine say so: "Machine · saved on the machine".
- **Show features only when they can work.**
  - Visualizer (Upload, Share, V badges, "+ uploads to Visualizer") appears **only when Visualizer is connected**.
  - Things that can't run are hidden, not greyed out with an explanation.
- **Plain words over jargon.**
  - The profile editor speaks in phases (Fill → Pause → Pour → Finish) and generates an "In plain words" sentence.
  - Raw DE1 steps are an "Advanced" escape hatch.
- **Keep the list where it was.** Tapping a row never scrolls the list. Jump only to show something new (just saved or duplicated).
- **Gestures**: tap selects; double-tap opens (profile → editor; header button → its settings); long press opens the hold menu. Every gesture also has a visible way in.

## 7. Process: mocks first

- For anything visual, **show mocks and get a yes before building.** The owner reviews on the phone, so send PNGs.
- Make mocks on the **real app in demo mode**: open the screen, inject the proposed HTML with Playwright, and outline every new or changed part with an **amber dashed outline** (`outline: 2px dashed #F5A524`). See the `/mock` command.
- After building, check the real screen with `scripts/smoke.py` screenshots before shipping.

## 8. Adding to the app

Use what is already there. A new piece should look as if it had always been part of Sweetspot: same classes, same helpers, same words. If something new is really needed, mock it first (§7) and add it here once the owner approves it.

### Before you start

1. Decide what it is:
   - A **whole feature** → a page (§2).
   - **One quick decision or one value** → a modal sheet.
   - **A setting** → a row in a Settings section.
   - **A live number** → a tile on the Brew screen, updated in `patch()`.
2. Find the closest existing example and copy its structure (listed below).
3. Mock it on the real app (`/mock`) and wait for a yes.

### A new page

Example: `js/ui/history.js` or `js/ui/profiles.js`.

1. Make `js/ui/<page>.js` with:
   - a small state object (`const X = { … }`),
   - `xKey()`: everything the page shows, as one string,
   - `renderX(el)`: builds the HTML,
   - `bind(el)`: adds the handlers.
2. Register it in `VIEWS` in `js/main.js` as `{ key, render, patch }`. Use `patch: () => {}` unless something on it changes live.
3. Open it with `set({ view: '<page>' })`, usually from the menu in `overlays.js`.
4. Layout:
   - The top row is `backButton('data-<page>="close"')`, then the title (32 px, bold).
   - A list page has the list on the left (~400 px) and the detail on the right.
5. Add it to the crawler in `tests/integration/test_crawl.py`, and write behaviour tests (AGENTS.md → *Adding tests*).

### A modal sheet

Example: `newProfile` or `shareShot` in `js/ui/overlays.js`.

1. In `openSheet(kind, opts)`: set the sheet's `draft` (its own values).
2. In `renderSheet()`: write its HTML.
   - `head(title, sub)` gives the title and the ✕.
   - The body follows.
   - `foot(info, 'Save')` gives **Cancel** and one cream primary button. The button label says what happens.
3. In `bindSheet()`: add the handlers. `data-x` closes the sheet, `data-save` saves.
4. A sheet is for **one** decision or value. If it grows tabs or long lists, it should be a page.

### A list and its rows

- Each row is a card on `--surface`: a bold title line and a muted detail line (`.faint`, 12–13 px).
- Small tags sit on the right of the row (`.tag`).
- The selected row gets `.on`: the 1.5 px cream border.
- Gestures go through `gestures(row, { tap, doubleTap, longPress })` from `js/util.js`:
  - **tap** selects,
  - **double tap** opens,
  - **long press** opens the hold menu.
- Never scroll the list when a row is tapped.

### A hold menu

Example: `.pmenu` in `profiles.js` and `history.js`.

```html
<div class="pscrim" data-p="scrim"></div>
<div class="pmenu" style="top:…px;left:…px">   <!-- position from menuSpot(row, box) -->
  <button data-m="share">Share</button>
  <button class="danger" data-m="del">Delete</button>   <!-- tapped once: becomes <button class="danger" data-m="delyes">Confirm</button> -->
</div>
```

- Items are one word each, white, with no icons, no title and no explanation.
- Only destructive items are `.danger` (coral).
- Hiding is not destructive: **Hide** is white, and a hidden profile shows up under the **Hidden** tab (only while something is hidden), where its hold menu is just **Show**.
- Delete turns into Confirm instead of opening a dialog.

### A setting

Example: the Settings page in `overlays.js`, `renderSheet()` with `kind === 'settings'`.

- Put the setting in the section it belongs to: Machine or App, then a section such as Brewing, AI or Updates.
- Each setting is a row: `row(title, oneLineDescription, control)`.
- Controls:
  - `tog('prefKey')` for on/off,
  - `num('prefKey', value, unit)` for numbers (− / + steppers).
- Small sub-headings use `sub('LABEL')` (`.sgroup`, the only place for caps).
- Where a value is stored:
  - In the app: add it with its default to `prefs` in `js/store.js`.
  - On the machine: its description ends with "saved on the machine".
- A new section is a new tab in the left list. Give it a short name and one short line.

### Buttons, numbers and words

- **Buttons**:
  - `.btn` is the secondary button; `.btn.primary` is cream, with one per area.
  - Height is 48–56 px; nothing tappable is under 44 px.
  - Labels say what will happen ("Save with rating", "Use grind 1.2 next").
- **Numbers**:
  - Every number the user reads or sets is `.mono` and goes through `fx(n, decimals)`.
  - Units sit in a `<small>` after the number.
- **Values the user picks** (grind, dose, yield and the like) use the drum picker pattern of `grindDial` / `doseDrum`, never a text field.
- **Text the user types** goes through the keyboard bar automatically: any `<input>` or `<textarea>` works. Check it with `?demo&kb`.
- **Colours** come only from the CSS variables in §3, used for what they mean.
  - A new colour needs a reason and a new variable at the top of `css/sweetspot.css`.
  - `check.sh` fails on undefined variables.
- **Icons**:
  - Take them from `icon` in `js/util.js`: line icons, 24 px grid, `stroke="currentColor"`, 2–2.2 stroke.
  - Add new ones there in the same style.
- **Words**:
  - Use sentence case and plain words, and keep them short.
  - Toasts are one sentence (`toast('Shot saved with rating')`).
  - Empty and error states say what to do next.
- **User text** always goes through `esc()` before it is put into HTML.

### Live and machine-driven parts

- Anything that changes while the screen is open (machine numbers, the clock, a shot) is updated in the view's `patch(el)`, not by a re-render.
- `patch` runs 10 times a second: only write to the page when the value changed (`if (n._html !== html) …`).
- Anything else the screen shows must be in its `key()`, or the screen won't refresh.
- Things that can't work right now are hidden, not greyed out. For example, Visualizer appears only when `state.vis.connected`.

### Done means

- [ ] It matches a mock the owner approved.
- [ ] It uses the helpers and classes above, and no new colours, fonts or sizes.
- [ ] It is in the crawler and has behaviour tests, and `./scripts/test.sh` passes.
- [ ] You looked at its screenshot at 1280×800 (`/tmp/sweetspot-tests/` or `python3 scripts/smoke.py`): nothing overlaps, and nothing is cut off or pushed off-screen.
