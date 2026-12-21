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
# no demo banner, and no fades or slides: every screen settles at once
HIDE_BANNER = '#banner{display:none!important} *,*::before,*::after{transition:none!important;animation:none!important}'


class _Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')  # every test sees the current files
        super().end_headers()


def pytest_addoption(parser):
    parser.addoption('--shard', default='', help='k/n: run only the k-th of n slices (scripts/integration.sh runs n side by side)')


def pytest_collection_modifyitems(config, items):
    shard = config.getoption('--shard')
    if not shard:
        return
    k, n = (int(x) for x in shard.split('/'))
    # spread the slow kinds (crawls, shots) evenly: deal the tests round-robin in a fixed order
    keep = [it for i, it in enumerate(sorted(items, key=lambda it: it.nodeid)) if i % n == k - 1]
    items[:] = [it for it in items if it in keep]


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
    body = route.request.post_data or ''
    if 'google_search' in body and 'Web fail coffee' in body:
        return route.fulfill(status=400, json={'error': {'message': 'search is down'}})
    if 'google_search' in body:  # the web lookup: only what is missing, with its sources
        web = {'region': 'Kiambu', 'producer': 'Gatina farm', 'tastingNotes': ['blackcurrant', 'rhubarb']}
        return route.fulfill(json={'candidates': [{'content': {'parts': [{'text': json.dumps(web)}]},
                                                   'groundingMetadata': {'groundingChunks': [{'web': {'uri': 'https://x.example/a', 'title': 'testroasters.example'}}]}}]})
    if 'PARTIAL' in body:
        GEMINI_BAG_NAME = 'Web fail coffee' if 'WEBFAIL' in body else GEMINI_BAG['name']  # a short sentence: only the name, roaster and country were said
        part = {k: GEMINI_BAG[k] for k in ('name', 'roaster', 'country')}
        part['name'] = GEMINI_BAG_NAME
        return route.fulfill(json={'candidates': [{'content': {'parts': [{'text': json.dumps(part)}]}}]})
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
        page.add_init_script("document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = %r; document.head.appendChild(st); })" % HIDE_BANNER)
        self.cdp = page.context.new_cdp_session(page)
        self.cdp.send('Profiler.enable')
        self.cdp.send('Profiler.startPreciseCoverage', {'callCount': True, 'detailed': True})

    def second(self, suffix='second'):
        """Another page in the same browser (e.g. the phone), with coverage and error checks of its own."""
        other = App(self.page.context.new_page(), self.base, f'{self.name}-{suffix}')
        self.others = getattr(self, 'others', []) + [other]
        return other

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

    def open(self, query='demo', wait=None, init=None, fast=True):
        """Load the app. query: 'demo', 'demo&kb', '' (real client), … init: JS to run before the app.
        The demo machine runs 10× faster in tests (?fast). Waits until the first screen is drawn."""
        self.take_coverage()
        if init:
            self.page.add_init_script(init)
        if fast and query.startswith('demo') and 'fast' not in query:
            query += '&fast'
        self.page.goto(f'{self.base}/?{query}')
        if wait is not None:
            self.page.wait_for_timeout(wait)
        else:
            # drawn, and on the demo machine: coffees, profiles, workflow and last shots loaded
            ready = """(demo) => import('/js/store.js').then(({ state: s }) => {
                const v = document.getElementById('view');
                if (!v || !v.children.length) return false;
                if (!demo) return true;
                return s.beans.length > 0 && s.profiles.length > 0 && !!s.workflow && Object.keys(s.lastByBean || {}).length > 0;
            })"""
            for _ in range(160):
                if self.page.evaluate(ready, query.startswith('demo')):
                    break
                self.page.wait_for_timeout(50)
            self.frames(2)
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
        for _ in range(secs * 20):
            if self.view() == want:
                return
            self.page.wait_for_timeout(50)
        raise AssertionError(f'expected view {want!r}, got {self.view()!r}')

    def wait_text(self, text, secs=10):
        self.page.get_by_text(text).first.wait_for(timeout=secs * 1000)

    def wait(self, ms):
        self.page.wait_for_timeout(ms)

    def until(self, expr, secs=5):
        """Poll a state expression (like state()) until it is truthy; returns its last value."""
        v = None
        for _ in range(int(secs * 20)):
            v = self.state(expr)
            if v:
                return v
            self.page.wait_for_timeout(50)
        return v

    def settle(self, quiet=100, cap=3000):
        """Wait until the page stops changing: no DOM change for `quiet` ms (at most `cap` ms)."""
        self.page.evaluate("""([quiet, cap]) => new Promise((done) => {
            // only new or removed elements count: live numbers (text) change all the time
            const real = (ms) => ms.some((m) => [...m.addedNodes, ...m.removedNodes].some((n) => n.nodeType === 1));
            let t; const o = new MutationObserver((ms) => { if (!real(ms)) return; clearTimeout(t); t = setTimeout(end, quiet); });
            const end = () => { o.disconnect(); clearTimeout(cap_t); done(); };
            const cap_t = setTimeout(end, cap);
            o.observe(document.body, { childList: true, subtree: true });
            t = setTimeout(end, quiet);
        })""", [quiet, cap])

    def frames(self, n=2):
        """Wait for n animation frames: long enough for a render after a state change."""
        self.page.evaluate(f"new Promise((r) => {{ let k = {n}; const f = () => (--k ? requestAnimationFrame(f) : r()); requestAnimationFrame(f); }})")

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
        self.wait_view('taste', 30)
        # Decaid stores the shot; the app looks up its id about 1.5 s later
        self.until("!!(state.lastShot && state.lastShot.id)", 8)

    def connect_visualizer(self, auto=False):
        self.js("""async (auto) => { const { api } = await import('/js/api.js');
            await api.enablePlugin('visualizer.reaplugin', true);
            await api.setPluginSettings('visualizer.reaplugin', { Username: 'me', Password: 'secret', AutoUpload: auto });
            await (await import('/js/controller.js')).loadVisStatus(); }""", auto)

    def mod(self, path, call):
        """Run `call` with module `m` imported from /js/<path>, e.g. app.mod('ui/history.js', 'm.openHistory()')."""
        self.last_action = f'{path}: {call}'
        return self.js(f"import('/js/{path}').then(async (m) => {{ return await {call}; }}).then(() => true)")

    MARK = """([scope, sel, i, skip]) => {
        document.querySelectorAll('[data-crawl]').forEach((e) => e.removeAttribute('data-crawl'));
        const all = [...document.querySelectorAll(scope)].flatMap((s) => [...s.querySelectorAll(sel)]);
        const el = all[i];
        if (!el) return null;
        const label = (el.getAttribute('aria-label') || el.textContent || el.name || el.className || el.tagName).trim().slice(0, 40);
        const visible = el.offsetParent !== null || el.getClientRects().length > 0;
        if (!visible || el.disabled || skip.some((s) => el.matches(s))) return null;
        el.setAttribute('data-crawl', '1');
        // controls of the same kind (same tag, attributes and class) share a handler: tap one of each,
        // except where a data value says what the control does (data-go=Pour, data-sec=AI, …)
        const keyAttrs = [...el.attributes].filter((a) => !['data-crawl', 'style', 'aria-label', 'title', 'value', 'placeholder'].includes(a.name))
          .map((a) => /^data-(act|action|go|sec|tab|view|id|kind|mode|sort|filter|nudge|seg|st|v|tg|chip|q|qk|qt|qall)$/.test(a.name) ? a.name + '=' + a.value : a.name).sort().join(' ');
        return { tag: el.tagName, type: el.type || '', label, kind: el.tagName + ' ' + el.className.replace(/\\bon\\b/, '').trim() + ' ' + keyAttrs };
    }"""

    def crawl(self, reset, scope='body', skip=(), limit=200):
        """Use one control of each kind in `scope`, calling reset() before each.
        Fails the test (via the page-error check) if any control throws. Returns how many were used."""
        debug = os.environ.get('CRAWL_DEBUG')
        reset()
        n = self.js(f"(sel) => {{ const all = [...document.querySelectorAll('{scope}')].flatMap((s) => [...s.querySelectorAll(sel)]); return all.length; }}", CLICKABLE)
        used, seen, dirty = 0, set(), False
        for i in range(min(n, limit)):
            if dirty:
                reset()
                dirty = False
            info = self.js(self.MARK, [scope, CLICKABLE, i, list(skip)])
            if debug: print('INFO', i, info)
            if not info or info['kind'] in seen or info['type'] == 'file':
                continue
            seen.add(info['kind'])
            dirty = True
            self.last_action = f"crawl {scope} #{i} <{info['tag']}> {info['label']!r}"
            for attempt in range(3):  # the screen may redraw under us: find the control again
                if attempt:
                    self.settle(60)
                    if not self.js(self.MARK, [scope, CLICKABLE, i, list(skip)]):
                        break
                try:
                    self._use(info)
                    break
                except Exception as e:
                    if debug: print('RETRY', self.last_action, str(e).splitlines()[0])
            else:
                continue  # covered by an overlay or gone: not a bug in itself
            self.settle(60)
            used += 1
            assert not self.errors, 'JavaScript error:\n' + '\n'.join(self.errors)
        return used

    def _use(self, info):
        loc = self.page.locator('[data-crawl]')
        if info['tag'] in ('INPUT', 'TEXTAREA') and info['type'] not in ('checkbox', 'radio', 'range', 'button', 'submit'):
            loc.fill('2026-12-01' if info['type'] == 'date' else '12', timeout=500)
            loc.press('Tab', timeout=500)
        elif info['type'] == 'range':
            self.js("() => { const e = document.querySelector('[data-crawl]'); e.value = e.max || 1; e.dispatchEvent(new Event('input', {bubbles: true})); e.dispatchEvent(new Event('change', {bubbles: true})); }")
        elif info['tag'] == 'SELECT':
            self.js("() => { const e = document.querySelector('[data-crawl]'); e.selectedIndex = e.options.length - 1; e.dispatchEvent(new Event('change', {bubbles: true})); }")
        else:
            loc.click(timeout=500)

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
    for x in [a] + getattr(a, 'others', []):
        x.take_coverage()
    ctx.close()
    errs = [e for x in [a] + getattr(a, 'others', []) for e in x.errors]
    assert not errs, 'JavaScript errors:\n' + '\n'.join(errs)
