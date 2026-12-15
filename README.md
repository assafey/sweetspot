# Sweetspot

A modern dial-in skin for the Decent Espresso DE1, built on [Decaid](https://github.com/decentespresso/decaid).
Every shot follows one loop: **pick the coffee → brew → taste → adjust**.

- **1 · Coffee**: choose the bag (with days off roast), grind, dose, target yield and one of up to six quick profiles. *Continue to brew* stays locked until the group head is at least 80°, the tank has at least 300 ml and the scale is connected (all adjustable).
- **2 · Brew**: live pressure, water flow, cup flow (from the scale) and temperature, with the previous shot dashed underneath. Shots start from the group head.
- **3 · Taste**: shot summary vs the previous shot, a rating, sour↔bitter balance, body and notes, plus a hint for the next shot. Saved to the shot in Decaid.
- **Header, always there**: Tare, Flush, Hot water, Steam. *Tap* runs it right where you are; *double-tap* opens its settings. Steam settings include an estimate of milk temperature over time.

Design mockups: <https://claude.ai/artifact/5xK2mFa8tChBRV2iHYRid7>

## Run it

No build step and no dependencies: plain HTML, CSS and JavaScript modules.

**Try it in a browser with a simulated machine**

```bash
python3 -m http.server 8000
# open http://localhost:8000/?demo
```

In demo mode the Brew screen has a *Simulate a shot* button.

**On the tablet**: install it in Decaid as a skin.

1. `./scripts/package.sh` builds `dist/sweetspot-v<version>.zip`.
2. Copy the zip to the tablet. In Decaid open **Launcher → Skins → cogwheel → Install skin → ZIP file**.

Decaid's *Install from GitHub* only works with public repositories, so while this repo is private use the ZIP.

**While developing on a computer**: Decaid's *Live-edit from folder…* can serve this folder directly. To point a local copy at the machine, add `?api=<tablet-ip>:8080`. Decaid only accepts browser requests from its own origins, so that works through a proxy (see Decaid's `doc/Skins.md`, *Connect to Gateway During Development*).

## How it talks to the machine

Everything goes through Decaid's API on port 8080 (`js/api.js`):

| What | Endpoint |
| --- | --- |
| Live machine data | `ws /ws/v1/machine/snapshot` |
| Scale weight | `ws /ws/v1/scale/snapshot` |
| Tank level (mm, converted to ml in `js/tank.js`) | `ws /ws/v1/machine/waterLevels` |
| Workflow changes from other apps | `ws /ws/v1/app/events` |
| Start / stop flush, hot water, steam | `PUT /api/v1/machine/state/{flush,hotWater,steam,idle}` |
| Tare | `PUT /api/v1/scale/tare` |
| Grind, dose, yield, coffee, profile, steam / hot water / flush settings | `GET` / `PUT /api/v1/workflow` |
| Coffees and roast dates | `/api/v1/beans`, `/api/v1/beans/{id}/batches` |
| Profiles | `GET /api/v1/profiles` |
| Tasting notes | `PUT /api/v1/shots/{id}` (`annotations`) |
| Quick profile slots | `/api/v1/store/sweetspot/quickProfiles` |

Skin preferences (thresholds, chart lines, milk defaults) are kept in the tablet's browser storage.

## Project layout

```
index.html            app shell
css/sweetspot.css     all styles
js/main.js            render loop
js/controller.js      machine data, shot recording, actions
js/api.js             Decaid REST + WebSocket client
js/demo.js            simulated machine (?demo)
js/steam.js           milk temperature estimate
js/tank.js            tank mm → ml
js/ui/*.js            header, the three steps, chart, menus and sheets
docs/ROADMAP.md       what's next
```
