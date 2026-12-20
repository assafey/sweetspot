"""Every control on every screen and sheet, clicked one at a time on the demo machine.

The crawler (App.crawl in conftest.py) resets the screen before each click and fails
on any JavaScript error, naming the control. The other test files check behaviour;
this one makes sure nothing anywhere throws.
"""
import pytest

CLOSE = "Promise.all([import('/js/ui/overlays.js'), import('/js/api.js'), import('/js/store.js')]).then(([o, a, s]) => { o.closeAll(); if (s.state.machine.state !== 'idle') return a.api.requestState('idle'); })"


def reset_to(app, view_js, ms=200):
    def go():
        app.last_action = 'reset'
        app.js(CLOSE)
        app.js(view_js)
        app.settle(ms)  # the demo answers in 60 ms; wait until the screen stops changing
    return go


def first_bean(app):
    return app.state('state.beans[0].id')


@pytest.fixture
def demo(app):
    app.open()
    return app


def test_crawl_coffee_selection(demo):
    go = reset_to(demo, "import('/js/controller.js').then((c) => c.actions.nextShot())")
    assert demo.crawl(go, '#view') >= 1


def test_crawl_brew_setup(demo):
    bean = first_bean(demo)
    go = reset_to(demo, f"import('/js/controller.js').then((c) => c.actions.selectBean('{bean}'))")
    assert demo.crawl(go, '#view') >= 1


def test_crawl_header_and_menu(demo):
    go = reset_to(demo, "import('/js/store.js').then((s) => s.set({ view: 'setup' }))")
    assert demo.crawl(go, '#header') >= 1
    go_menu = reset_to(demo, "import('/js/ui/overlays.js').then((o) => o.openDrawer())")
    assert demo.crawl(go_menu, '#drawer') >= 1


def test_crawl_brew_and_taste(demo):
    bean = first_bean(demo)
    demo.js(f"import('/js/controller.js').then((c) => c.actions.selectBean('{bean}'))")
    demo.wait(800)
    demo.shot_to_taste()
    go_taste = reset_to(demo, "import('/js/store.js').then((s) => s.set({ view: 'taste' }))")
    assert demo.crawl(go_taste, '#view') >= 1
    go_brew = reset_to(demo, "import('/js/store.js').then((s) => s.set({ view: 'brew' }))")
    assert demo.crawl(go_brew, '#view') >= 1


def test_crawl_history(demo):
    demo.connect_visualizer()
    go = reset_to(demo, "import('/js/ui/history.js').then((h) => h.openHistory())")
    assert demo.crawl(go, '#view') >= 1


def test_crawl_profiles(demo):
    go = reset_to(demo, "import('/js/ui/profiles.js').then((p) => p.openProfiles())")
    assert demo.crawl(go, '#view', limit=60) >= 1


# every phase of a new profile and of a busy one; only the Pour phase of the other shapes
EDITOR = [(t, ph) for t in ('new', 'TurboBloom') for ph in ('Fill', 'Pause', 'Pour', 'Finish', 'Review')] + \
         [(t, 'Pour') for t in ('Adaptive v3', 'Gagn', 'Cremina', 'D-Flow', 'Rao')] + [('Adaptive v3', 'Pause'), ('Cremina', 'Pause')]


@pytest.mark.parametrize('title,phase', EDITOR)
def test_crawl_profile_editor(demo, title, phase):
    open_rec = ("m.openWizard(null, null)" if title == 'new' else
                f"(async () => {{ const s = await import('/js/store.js'); const p = await import('/js/ui/profiles.js'); p.openRecord(s.state.profiles.find((r) => r.profile.title.includes('{title}'))); }})()")
    go = reset_to(demo, f"import('/js/ui/wizard.js').then((m) => {open_rec}).then(() => new Promise((r) => setTimeout(r, 150))).then(() => {{ const b = document.querySelector('[data-go={phase}]'); b && b.click(); }})")
    assert demo.crawl(go, '#view', skip=('[data-raw]',)) >= 1


@pytest.mark.parametrize('sec', range(7))
def test_crawl_raw_step_editor(demo, sec):
    go = reset_to(demo, f"Promise.all([import('/js/ui/editor.js'), import('/js/store.js')]).then(([e, s]) => e.openEditor(s.state.profiles.find((r) => /Londinium|GAS/.test(r.profile.title)).id, {sec}))")
    assert demo.crawl(go, '#view') >= 1


@pytest.mark.parametrize('tab,sec', [('machine', 'MAINTENANCE'), ('machine', 'CALIBRATION'), ('machine', 'SLEEP'), ('machine', 'TABLET BATTERY'),
                                     ('machine', 'SCALE'), ('machine', 'STEAM'), ('machine', 'FIRMWARE'), ('app', 'BREWING'), ('app', 'DISPLAY'), ('app', 'COFFEE READING'), ('app', 'VISUALIZER'), ('app', 'UPDATES')])
def test_crawl_settings(demo, tab, sec):
    if sec == 'VISUALIZER':
        demo.connect_visualizer()
    go = reset_to(demo, f"import('/js/ui/overlays.js').then((o) => o.openSheet('settings', {{ tab: '{tab}', sec: '{sec}' }}))")
    assert demo.crawl(go, '#view') >= 1


SHEETS = [
    ('flush', '{}'), ('water', '{}'), ('steam', '{}'), ('addCoffee', '{}'), ('pickProfile', '{}'), ('pickProfile', '{ slot: 0 }'),
    ('grindDial', '{}'), ('doseDrum', '{}'), ('yieldDrum', '{}'), ('geminiKey', '{}'), ('geminiTest', '{}'), ('visLogin', '{}'),
    ('maintStart', "{ key: 'backflush' }"), ('maintStart', "{ key: 'descale' }"), ('transport', '{}'), ('newProfile', '{}'),
    ('tag', "{ back: { kind: 'addCoffee', opts: {}, draft: { name: '', tagId: '' } } }"),
]


@pytest.mark.parametrize('kind,opts', SHEETS)
def test_crawl_sheet(demo, kind, opts):
    go = reset_to(demo, f"import('/js/ui/overlays.js').then((o) => o.openSheet('{kind}', {opts}))")
    demo.crawl(go, '#sheet')


@pytest.mark.parametrize('kind', ['editCoffee', 'beanMenu', 'deleteCoffee'])
def test_crawl_coffee_sheets(demo, kind):
    bean = first_bean(demo)
    go = reset_to(demo, f"import('/js/ui/overlays.js').then((o) => o.openSheet('{kind}', {{ id: '{bean}' }}))")
    demo.crawl(go, '#sheet')


def test_crawl_steaming_screen(demo):
    def go():
        demo.js(CLOSE)
        demo.js("import('/js/api.js').then((a) => a.api.requestState('steam'))")
        demo.wait_view('steam', 10)
        demo.wait(500)
    demo.crawl(go, '#view')
