"""Integration tests: the real app in Chrome, driven by Playwright.

Each test gets `app`, a page on the app served from this checkout, with:
  - Chrome's precise JS coverage on (written to .coverage/v8/ for scripts/coverage.mjs),
  - a failure if the page throws any JavaScript error,
  - helpers to drive it (see the App class).

Most tests use the demo machine (?demo, js/demo.js). tests/integration/fake_decaid.js
fakes Decaid's REST + WebSocket API instead, so the real client (js/api.js) is tested too.
"""
import functools, http.server, json, os, pathlib, socketserver, threading, uuid

import pytest
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
COV_DIR = ROOT / '.coverage' / 'v8'
SHOTS = pathlib.Path(os.environ.get('SHOTS_DIR', '/tmp/sweetspot-tests'))
HIDE_BANNER = '#banner{display:none!important}'


class _Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')  # every test sees the current files
        super().end_headers()


@pytest.fixture(scope='session')
def base_url():
    handler = functools.partial(_Quiet, directory=str(ROOT))
    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), handler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f'http://127.0.0.1:{srv.server_address[1]}'
    srv.shutdown()


def _chrome():
    p = os.environ.get('CHROME')
    if p:
        return p
    for c in ('/usr/bin/google-chrome', '/usr/bin/chromium'):
        if os.path.exists(c):
            return c
    return None  # Playwright's own Chromium


@pytest.fixture(scope='session')
def browser():
    with sync_playwright() as p:
        # a fake camera for "Scan the bag"
        kw = {'args': ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']}
        if _chrome():
            kw['executable_path'] = _chrome()
        b = p.chromium.launch(**kw)
        yield b
        b.close()


GEMINI_BAG = {'name': 'Kenya Kiambu', 'roaster': 'Test Roasters', 'country': 'Kenya', 'region': 'Kiambu', 'variety': ['SL28'],
              'processing': 'washed', 'roastLevel': 'light', 'roastDate': '2026-12-01', 'altitudeMin': 1700, 'altitudeMax': 1900,
              'tastingNotes': ['blackcurrant'], 'weightGrams': 250, 'unsure': ['roastDate']}


def _fake_gemini(route):
    url = route.request.url
    if '/models?' in url:
        return route.fulfill(json={'models': [{'name': 'models/gemini-flash-latest', 'supportedGenerationMethods': ['generateContent']}]})
    return route.fulfill(json={'candidates': [{'content': {'parts': [{'text': json.dumps(GEMINI_BAG)}]}}]})


# What the crawler clicks: every control a person could touch
CLICKABLE = 'button, a[href]:not([target]), [data-tab], [data-sec], [data-view], [data-bean], [data-shot], [data-id], .pitem, .toggle, input, textarea, select'


class App:
    """A page on the app, with coverage and helpers."""

    def __init__(self, page, base, name):
        self.page, self.base, self.name = page, base, name
        self.errors = []
        self.snaps = 0
        self.last_action = 'loading'
        page.on('pageerror', lambda e: self.errors.append(f'{e} (after: {self.last_action})'))
        # nothing leaves the test machine: Google (Gemini), GitHub (updates) and Visualizer are faked
        page.route('https://generativelanguage.googleapis.com/**', _fake_gemini)
        page.route('https://api.github.com/**', lambda r: r.fulfill(json={'tag_name': 'v9.9.9'}))
        page.route('https://visualizer.coffee/**', lambda r: r.fulfill(status=404, body=''))
        page.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(status=200, body='', content_type='text/css'))
        page.route('https://fonts.gstatic.com/**', lambda r: r.fulfill(status=404, body=''))
        self.cdp = page.context.new_cdp_session(page)
        self.cdp.send('Profiler.enable')
        self.cdp.send('Profiler.startPreciseCoverage', {'callCount': True, 'detailed': True})

    # -- coverage: taken before every navigation (a new document drops the old scripts) and at the end
    def take_coverage(self):
        try:
            res = self.cdp.send('Profiler.takePreciseCoverage')['result']
        except Exception:
            return
        res = [r for r in res if '/js/' in r.get('url', '') or r.get('url', '').endswith('plugin.js')]
        if res:
            COV_DIR.mkdir(parents=True, exist_ok=True)
            (COV_DIR / f'browser-{self.name}-{uuid.uuid4().hex[:8]}.json').write_text(json.dumps({'result': res}))

    def open(self, query='demo', wait=1500, init=None):
        """Load the app. query: 'demo', 'demo&kb', '' (real client), … init: JS to run before the app."""
        self.take_coverage()
        if init:
            self.page.add_init_script(init)
        self.page.goto(f'{self.base}/?{query}')
        self.page.wait_for_timeout(wait)
        self.page.add_style_tag(content=HIDE_BANNER)
        return self

    # -- state and waiting
    def js(self, code, arg=None):
        return self.page.evaluate(code, arg) if arg is not None else self.page.evaluate(code)

    def view(self):
        return self.js("import('/js/store.js').then(s => s.state.view)")

    def state(self, expr):
        """Evaluate an expression on the store's `state`, e.g. app.state('state.vis.connected')."""
        return self.js(f"import('/js/store.js').then(({{state, prefs}}) => {expr})")

    def wait_view(self, want, secs=60):
        for _ in range(secs * 4):
            if self.view() == want:
                return
            self.page.wait_for_timeout(250)
        raise AssertionError(f'expected view {want!r}, got {self.view()!r}')

    def wait_text(self, text, secs=10):
        self.page.get_by_text(text).first.wait_for(timeout=secs * 1000)

    def wait(self, ms):
        self.page.wait_for_timeout(ms)

    # -- input
    def click(self, sel, ms=250):
        self.page.click(sel)
        self.page.wait_for_timeout(ms)

    def hold(self, locator, ms=300):
        if isinstance(locator, str):
            locator = self.page.locator(locator).first
        locator.scroll_into_view_if_needed()
        self.page.wait_for_timeout(150)
        box = locator.bounding_box()
        self.page.mouse.move(box['x'] + 40, box['y'] + box['height'] / 2)
        self.page.mouse.down()
        self.page.wait_for_timeout(900)
        self.page.mouse.up()
        self.page.wait_for_timeout(ms)

    def double(self, sel, ms=400):
        self.page.dblclick(sel)
        self.page.wait_for_timeout(ms)

    def menu(self, sel, ms=600):
        self.click('[data-id=menu]', 200)
        self.click(sel, ms)

    # -- the demo machine
    def start_shot(self):
        """Start a shot as the group head would (from the Brew screen)."""
        self.js("""async () => { const s = await import('/js/store.js'); const a = await import('/js/api.js');
            s.state.view = 'brew'; s.emit(); await a.api.requestState('espresso'); }""")

    def shot_to_taste(self):
        self.start_shot()
        self.wait_view('taste', 90)
        self.wait(2200)  # Decaid stores the shot; the app looks up its id

    def connect_visualizer(self, auto=False):
        self.js("""async (auto) => { const { api } = await import('/js/api.js');
            await api.enablePlugin('visualizer.reaplugin', true);
            await api.setPluginSettings('visualizer.reaplugin', { Username: 'me', Password: 'secret', AutoUpload: auto });
            await (await import('/js/controller.js')).loadVisStatus(); }""", auto)

    def mod(self, path, call):
        """Run `call` with module `m` imported from /js/<path>, e.g. app.mod('ui/history.js', 'm.openHistory()')."""
        self.last_action = f'{path}: {call}'
        return self.js(f"import('/js/{path}').then(async (m) => {{ return await {call}; }}).then(() => true)")

    def crawl(self, reset, scope='body', skip=(), limit=200):
        """Click every control in `scope`, one at a time, calling reset() before each.
        Fails the test (via the page-error check) if any control throws. Returns how many were used."""
        reset()
        n = self.js(f"(sel) => {{ const all = [...document.querySelectorAll('{scope}')].flatMap((s) => [...s.querySelectorAll(sel)]); return all.length; }}", CLICKABLE)
        used = 0
        for i in range(min(n, limit)):
            if i:
                reset()
            info = self.js("""([scope, sel, i, skip]) => {
                document.querySelectorAll('[data-crawl]').forEach((e) => e.removeAttribute('data-crawl'));
                const all = [...document.querySelectorAll(scope)].flatMap((s) => [...s.querySelectorAll(sel)]);
                const el = all[i];
                if (!el) return null;
                const label = (el.getAttribute('aria-label') || el.textContent || el.name || el.className || el.tagName).trim().slice(0, 40);
                const visible = el.offsetParent !== null || el.getClientRects().length > 0;
                if (!visible || el.disabled || skip.some((s) => el.matches(s))) return null;
                el.setAttribute('data-crawl', '1');
                return { tag: el.tagName, type: el.type || '', label };
            }""", [scope, CLICKABLE, i, list(skip)])
            if not info:
                continue
            self.last_action = f"crawl {scope} #{i} <{info['tag']}> {info['label']!r}"
            loc = self.page.locator('[data-crawl]')
            try:
                if info['tag'] in ('INPUT', 'TEXTAREA') and info['type'] not in ('checkbox', 'radio', 'range', 'file', 'button', 'submit'):
                    loc.fill('2026-12-01' if info['type'] == 'date' else '12', timeout=1500)
                    loc.press('Tab', timeout=1500)
                elif info['type'] == 'range':
                    self.js("() => { const e = document.querySelector('[data-crawl]'); e.value = e.max || 1; e.dispatchEvent(new Event('input', {bubbles: true})); e.dispatchEvent(new Event('change', {bubbles: true})); }")
                elif info['tag'] == 'SELECT':
                    self.js("() => { const e = document.querySelector('[data-crawl]'); e.selectedIndex = e.options.length - 1; e.dispatchEvent(new Event('change', {bubbles: true})); }")
                elif info['type'] == 'file':
                    continue
                else:
                    loc.click(timeout=1500)
            except Exception:
                continue  # covered by an overlay or moved away: not a bug in itself
            self.page.wait_for_timeout(80)
            used += 1
            assert not self.errors, 'JavaScript error:\n' + '\n'.join(self.errors)
        return used

    def gemini_key(self, key='AIzaTESTKEY0000000000'):
        self.js(f"localStorage.setItem('sweetspot.geminiKey', '{key}')")

    def gemini_fails(self, status=400, message='API key not valid'):
        self.page.unroute('https://generativelanguage.googleapis.com/**')
        self.page.route('https://generativelanguage.googleapis.com/**', lambda r: r.fulfill(status=status, json={'error': {'message': message}}))

    def sheet_open(self):
        return self.js("!document.getElementById('sheet').hidden")

    def toast(self):
        return self.js("document.getElementById('toast').textContent")

    def snap(self, label):
        SHOTS.mkdir(parents=True, exist_ok=True)
        self.snaps += 1
        self.page.screenshot(path=str(SHOTS / f'{self.name}-{self.snaps:02d}-{label}.png'))


@pytest.fixture
def app(browser, base_url, request):
    ctx = browser.new_context(viewport={'width': 1280, 'height': 800}, permissions=['camera'])
    page = ctx.new_page()
    a = App(page, base_url, request.node.name.replace('[', '-').replace(']', ''))
    yield a
    a.take_coverage()
    ctx.close()
    assert not a.errors, 'JavaScript errors:\n' + '\n'.join(a.errors)
