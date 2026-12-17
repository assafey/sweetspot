"""Header buttons, the live steaming screen, sleep, and the machine's own state."""


def test_header_buttons_run_and_light_up(app):
    app.open(fast=False)  # a flush must still be running when we look
    app.click('[data-id=tare]', 300)
    assert 'tared' in app.toast()
    for kind in ['flush', 'water']:
        app.click(f'[data-id={kind}]', 900)
        assert 'running' in app.js(f"document.querySelector('[data-id={kind}]').className")
        app.click(f'[data-id={kind}]', 600)          # tap again stops it


def test_double_tap_opens_settings_and_saves(app):
    app.open()
    for kind in ['flush', 'water', 'steam']:
        app.double(f'[data-id={kind}]', 500)
        assert app.sheet_open()
        app.page.locator('#sheet [data-dir="1"]').first.click(); app.wait(150)
        app.page.locator('#sheet .btn.primary').last.click(); app.wait(500)


def test_steaming_screen_opens_by_itself_and_closes_after(app):
    app.open()
    app.js("import('/js/api.js').then((a) => a.api.requestState('steam'))")
    app.wait_view('steam', 10)
    app.wait(2500)
    app.snap('steaming')
    app.page.locator('[data-sl=stop], button:has-text("Stop")').first.click(); app.wait(500)
    for _ in range(40):
        if app.view() != 'steam':
            break
        app.wait(250)
    assert app.view() != 'steam'


def test_sleep_and_wake(app):
    app.open()
    app.menu('[data-sleep]', 1500)
    assert app.js("!document.getElementById('sleep').hidden")
    app.click('#sleep', 1500)
    assert app.js("document.getElementById('sleep').hidden")


def test_demo_group_head_button_starts_a_shot_on_brew(app):
    app.open()
    app.click('[data-bean]', 1200)
    app.js("import('/js/store.js').then((s) => s.set({ view: 'brew' }))")
    app.wait(300)
    app.menu('[data-demo-ghc]', 3000)
    assert app.state('state.shot') is not None or app.view() == 'taste'
