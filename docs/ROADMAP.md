# Roadmap

## v0.1 (this version)
- Shot flow: Coffee → Brew → Taste, with readiness lock
- Header: Tare, Flush, Hot water, Steam (tap = run, double-tap = settings)
- Flush, Hot water and Steam settings, with the milk temperature estimate
- Up to six quick profiles (long-press a slot to change it)
- Add a coffee with roast date
- Previous shot overlay, tasting notes saved to the shot
- Demo machine for working without a DE1

## To check on the real machine
- Tank ml: the DE1 reports mm. `js/tank.js` uses the de1app table. If the reading differs from the old skin, adjust *Tank level correction* in Sweetspot settings.
- Water temperature chip uses `mixTemperature`.
- Cup flow is calculated from the scale (slope over the last 1.2 s).
- Single taps on Flush / Hot water / Steam wait ~0.26 s to tell them apart from a double-tap.

## v0.2
- Per-coffee memory: last grind / dose / yield / time on each coffee card, restored when you pick it
- Shot history with compare
- Profile editor (step timeline, goal, temperature, exit conditions, limits)

## v0.3
- Full settings: scale and connections, calibration, maintenance, power and wake schedule, display, Visualizer upload, updates
- Live milk thermometer line on the steam chart (if a sensor is connected)
- Hebrew / RTL option
