# Sweetspot

A modern dial-in skin for the Decent Espresso DE1, built on [Decaid](https://github.com/decentespresso/decaid).
Every shot is one loop: **pick the coffee → set up → brew → taste → adjust**.

**Working on the code?** Read **[AGENTS.md](AGENTS.md)** first: how it's built, how to test on the demo machine, and how releases work. Look and feel rules are in **[DESIGN.md](DESIGN.md)**.

## What it does

- **Coffee**: a grid of your coffees (search; sort by recent, A–Z or freshest), with days off roast. Picking a coffee loads its last recipe: profile, grind, dose and yield. A new coffee starts empty.
- **Brew setup**: grind, dose and yield on big drum pickers, quick profiles, shot goals taken from the profile, and a readiness check (group temperature, water, scale).
- **Brew**: live pressure, water flow, flow into the cup and temperature, with the previous shot underneath. Shots start from the group head.
- **Taste**: the shot against its goals, a rating suggested from the goals, balance, body, notes, and a dial-in hint ("grind finer → 1.2", with a button to use it). You can save with a rating or save without one, or skip this screen in Settings.
- **Profiles**: a searchable list with a preview. You can make a profile step by step (Fill → Pause → Pour → Finish), with an "In plain words" description, or import one from a 4-letter share code.
- **Shot history**: every shot with its chart and goals, compare two shots, upload to Visualizer, and share a shot's profile as a code.
- **Header**: Tare, Flush, Hot water, Steam. Tap to run, double-tap for settings, and each one lights up whenever the machine is doing it. Steaming opens a live screen with a milk temperature estimate.
- **Settings**:
  - **Machine**: maintenance reminders and cycles (backflush, descale, filter, transport), calibration, sleep and wake times, tablet battery care, scales.
  - **App**: brewing checks, AI bag reading with your own Gemini key, Visualizer, updates.

## Install on the machine

1. In Decaid open the skin selector (Settings → Web Interface → Active Skin, or Launcher → Skins → cogwheel) and choose **Install skin → GitHub Release**.
2. Enter repository `assafey/sweetspot` and file `sweetspot.zip`.

After that it updates itself. Every change merged into `main` (after all tests pass) publishes a release, and Sweetspot installs it while the machine is idle (Settings → App → Updates).

To share profile codes, Sweetspot uses its own small Decaid plugin, **sweetspot-visualizer-plugin**. Sweetspot installs it the first time you tap Share. If Decaid refuses, install it once from Decaid: Settings → Plugins → Install from GitHub release, repository `assafey/sweetspot`, file `sweetspot-visualizer-plugin.zip`.

## Try it without a machine

```bash
./scripts/serve.sh
# open http://localhost:8765/?demo
```

The demo machine simulates a DE1, a scale, coffees, shots and profiles, so every screen works in a normal browser.

## Privacy

The repository is public. Your Gemini key stays on the tablet and goes only to Google. Your Visualizer login is stored by Decaid, encrypted. Neither is ever part of this code.
