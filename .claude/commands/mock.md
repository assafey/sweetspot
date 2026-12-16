---
description: Make PNG mocks of a proposed UI change on the real app (demo mode) for the owner to approve
argument-hint: "<what to mock>"
---
Mock: $ARGUMENTS

Mocks are made on the **real app**, not drawn from scratch, so they match exactly:
1. Read DESIGN.md. The mock must follow it.
2. Write a Playwright script (see `scripts/smoke.py` for setup and helpers):
   - Open `http://localhost:8765/?demo` and hide `#banner`.
   - Go to the screen. Use the menu, or drive state with `import('/js/store.js')`. To get the Taste screen, start a demo shot.
   - Inject the proposed HTML/CSS with `page.evaluate`, using the app's real classes (`.btn`, `.btn.primary`, `.srow`, `.pmenu`, `.card`…) and CSS variables.
   - Outline every new or changed part with `outline:2px dashed #F5A524; outline-offset:4px`.
   - Save one PNG per state, for example connected / not connected or before / after.
3. Open each PNG and check it. Fix overflow or overlap and re-shoot. Keep the real layout: if something doesn't fit, rethink where it goes.
4. Send the PNGs to the owner (SendUserFile). In a few short lines per image, say what changed and any trade-off. Then **wait for approval before building**.
