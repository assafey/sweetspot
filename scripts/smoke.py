#!/usr/bin/env python3
"""End-to-end smoke test on the demo machine (?demo), in a real browser.

Walks the whole app the way a user does and fails on any JavaScript error:
coffee → brew setup → brew (a simulated shot) → taste → save, then Shot
history, Profiles + the step-by-step editor, Settings (every tab and
section), and the keyboard bar. Screenshots of every screen go to --out so
you can look at them (agents: open them and check the layout).

  pip install playwright && python3 -m playwright install chromium   # once
  ./scripts/serve.sh &                                                 # port 8765
  python3 scripts/smoke.py                      # all steps
  python3 scripts/smoke.py --only taste,profiles --out /tmp/shots

Options: --url (default http://localhost:8765), --chrome /path/to/chrome
(else Playwright's chromium), --only step,step, --out DIR, --headed.
A full run takes ~1.5 minutes (one simulated shot is ~30 s).
"""
import argparse, asyncio, os, sys
from playwright.async_api import async_playwright

STEPS = ['load', 'coffee', 'brew', 'taste', 'history', 'profiles', 'editors', 'settings', 'keyboard']

# Read app state straight from the modules (same objects the app uses).
VIEW = "import('/js/store.js').then(s => s.state.view)"


async def run(args):
    only = set(args.only.split(',')) if args.only else set(STEPS)
    os.makedirs(args.out, exist_ok=True)
    errors, shots = [], []
    async with async_playwright() as p:
        launch = {'args': ['--no-sandbox']}
        if args.chrome: launch['executable_path'] = args.chrome
        b = await p.chromium.launch(headless=not args.headed, **launch)
        pg = await b.new_page(viewport={'width': 1280, 'height': 800})
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and errors.append('console: ' + m.text))

        async def snap(name):
            path = os.path.join(args.out, f'{len(shots) + 1:02d}-{name}.png')
            await pg.screenshot(path=path); shots.append(path)

        async def view():
            return await pg.evaluate(VIEW)

        async def wait_view(want, secs=90):
            for _ in range(secs * 2):
                if await view() == want: return True
                await pg.wait_for_timeout(500)
            raise AssertionError(f'expected view {want!r}, still {await view()!r}')

        async def hold(locator):  # long press (menus)
            await locator.scroll_into_view_if_needed(); await pg.wait_for_timeout(200)
            box = await locator.bounding_box()
            await pg.mouse.move(box['x'] + 60, box['y'] + 20); await pg.mouse.down()
            await pg.wait_for_timeout(900); await pg.mouse.up(); await pg.wait_for_timeout(300)

        async def menu(selector):
            await pg.click('[data-id=menu]'); await pg.wait_for_timeout(200)
            await pg.click(selector); await pg.wait_for_timeout(700)

        await pg.goto(args.url.rstrip('/') + '/?demo'); await pg.wait_for_timeout(1500)
        await pg.add_style_tag(content='#banner{display:none!important}')
        if 'load' in only:
            assert await view() == 'setup', 'app should open on the coffee screen'
            await snap('coffee-selection')

        if 'coffee' in only or 'brew' in only or 'taste' in only:
            await pg.locator('[data-bean]').first.click(); await pg.wait_for_timeout(1200)
            await snap('brew-setup')

        if 'brew' in only or 'taste' in only:
            # start a shot the way the group head would (demo simulates ~30 s)
            await pg.evaluate("""async () => { const s = await import('/js/store.js'); const a = await import('/js/api.js');
                s.state.view = 'brew'; s.emit(); await a.api.requestState('espresso'); }""")
            await pg.wait_for_timeout(8000); await snap('brew-live')
            await wait_view('taste'); await pg.wait_for_timeout(2000)

        if 'taste' in only:
            await snap('taste')
            await pg.click('[data-act=save]'); await wait_view('setup', 10)

        if 'history' in only:
            await menu('[data-history]'); await wait_view('history', 10)
            await snap('history')
            await hold(pg.locator('.hitem').first); await snap('history-menu')
            await pg.click('[data-h=scrim]'); await pg.click('[data-h=close]')

        if 'profiles' in only or 'editors' in only:
            await menu('[data-editor]'); await wait_view('profiles', 10)
            await snap('profiles')
            await hold(pg.locator('.pitem:visible').nth(2)); await snap('profiles-menu')
            await pg.click('[data-p=scrim]')
            await pg.click('[data-p=new]'); await pg.wait_for_timeout(300); await snap('new-profile-modal')
            await pg.click('#sheet [data-x]')

        if 'editors' in only:
            # Quick editor (Gentle and sweet is a Pressure profile), then the Steps editor (TurboBloom), a section at a time
            await pg.locator('.pitem:has-text("Gentle")').dblclick(); await wait_view('quick', 10)
            await snap('quick-pressure')
            await pg.click('[data-qk=flow]'); await pg.wait_for_timeout(250); await snap('quick-flow')
            await pg.click('[data-qe=close]'); await pg.wait_for_timeout(200)
            if await view() == 'quick': await pg.click('[data-qe=close]')  # second tap leaves unsaved
            await pg.locator('.pitem:has-text("TurboBloom")').dblclick(); await wait_view('editor', 10)
            for i in range(6):
                await pg.click(f'[data-sec="{i}"]'); await pg.wait_for_timeout(250); await snap(f'steps-{i + 1}')
            await pg.click('[data-e=stop]'); await pg.wait_for_timeout(250); await snap('steps-stop')
            await pg.click('[data-e=close]'); await pg.wait_for_timeout(300)

        if 'settings' in only:
            await menu('[data-sheet=settings]'); await wait_view('settings', 10)
            for tab in ['machine', 'app']:
                await pg.click(f'[data-tab={tab}]'); await pg.wait_for_timeout(400)
                for sec in await pg.eval_on_selector_all('[data-sec]', 'els => els.map(e => e.dataset.sec)'):
                    await pg.click(f'[data-sec="{sec}"]'); await pg.wait_for_timeout(250)
                    await snap(f'settings-{tab}-{sec.lower().replace(" ", "-")}')
            await pg.click('.spage [data-x]'); await pg.wait_for_timeout(300)

        if 'keyboard' in only:
            # the on-screen keyboard bar (forced on with ?kb on a desktop browser)
            await pg.goto(args.url.rstrip('/') + '/?demo&kb'); await pg.wait_for_timeout(1500)
            z0 = await pg.evaluate('document.body.style.zoom')
            await menu('[data-editor]'); await pg.click('[data-p=q]')
            await pg.set_viewport_size({'width': 1280, 'height': 420}); await pg.wait_for_timeout(300)
            assert await pg.evaluate('document.body.style.zoom') == z0, 'keyboard must not change the zoom'
            await pg.keyboard.type('turbo'); await snap('keyboard-bar'); await pg.keyboard.press('Enter')
            await pg.set_viewport_size({'width': 1280, 'height': 800})

        await b.close()

    print(f'{len(shots)} screenshots in {args.out}')
    if errors:
        print('✗ JavaScript errors:'); [print('  ', e) for e in errors]
        return 1
    print('✓ smoke test passed')
    return 0


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--url', default='http://localhost:8765')
    ap.add_argument('--chrome', default=os.environ.get('CHROME') or ('/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None))
    ap.add_argument('--only', default='')
    ap.add_argument('--out', default='/tmp/sweetspot-smoke')
    ap.add_argument('--headed', action='store_true')
    try:
        sys.exit(asyncio.run(run(ap.parse_args())))
    except Exception as e:  # assertion or a Playwright timeout: say where it stopped
        print('✗', type(e).__name__, str(e).splitlines()[0]); sys.exit(1)
