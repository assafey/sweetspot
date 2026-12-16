"""The real Decaid client (js/api.js + controller boot) against a fake Decaid, and an unreachable one."""
from fake_decaid import FakeDecaid


def test_boots_against_decaid_and_uses_live_data(app):
    fake = FakeDecaid(app.page).install()
    app.open('', wait=2500)
    assert app.state('state.connection') == 'live'
    assert app.state('state.beans.length') == 1
    assert app.state('state.tank.ml') > 0
    assert app.state('state.scale.connected') is True
    assert app.js("document.getElementById('banner').hidden")
    # pick the coffee and change the grind: the change goes to Decaid
    app.click('[data-bean]', 1200)
    app.click('[data-nudge=grind][data-dir="1"]', 900)
    assert any(m == 'PUT' and p == '/api/v1/workflow' for m, p, _ in fake.calls)
    # Decaid refuses a tare: the reason is shown
    app.click('[data-id=tare]', 500)
    assert 'No scale' in app.toast()
    # a short shot through the machine socket
    app.js("import('/js/store.js').then((s) => s.set({ view: 'brew' }))")
    fake.state = 'espresso'
    for i in range(30):
        fake.push_machine(pressure=min(9, i), flow=2, substate='pouring' if i > 5 else 'preinfusion')
        app.wait(40)
    fake.state = 'idle'
    fake.push_machine(substate='idle')
    app.wait_view('taste', 10)


def test_offline_shows_the_banner_and_offers_the_demo(app):
    FakeDecaid(app.page, down=True).install()
    app.open('', wait=3500)
    assert app.state('state.connection') == 'offline'
    assert "Can't reach Decaid" in app.js("document.getElementById('banner').textContent")
    app.js("document.getElementById('use-demo').click()")
    app.wait(1500)
    assert app.state('state.connection') == 'demo'


def test_updates_check_and_a_refused_install(app):
    FakeDecaid(app.page).install()
    app.open('', wait=2500)
    app.js("import('/js/ui/overlays.js').then((o) => o.openSheet('settings', { tab: 'app', sec: 'UPDATES' }))")
    app.wait(400)
    app.click('[data-check]', 1500)
    assert app.page.locator('[data-install]').count() == 1
    app.click('[data-install]', 1500)
    assert 'authorization' in app.toast()
