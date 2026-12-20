---
description: Walk through the whole app on the demo machine in Chrome and look at the screenshots
argument-hint: "[steps, e.g. taste,profiles]"
---
1. Start the server in the same command as the test: `(./scripts/serve.sh >/tmp/srv.log 2>&1 &) ; sleep 1; python3 scripts/smoke.py ${ARGUMENTS:+--only $ARGUMENTS}`.
   Valid steps: load, coffee, brew, taste, history, profiles, editors, settings, keyboard. Leave the argument empty to run everything.
2. If it fails, read the error. It prints the JavaScript errors, or the step and selector where it stopped. Fix the app, not the test, unless the test is out of date.
3. Open the screenshots in `/tmp/sweetspot-smoke/` for the screens you changed. Check for overlap, clipped text, pushed-off buttons, and anything that breaks DESIGN.md.
4. Report: passed or failed, and anything that looked wrong.
