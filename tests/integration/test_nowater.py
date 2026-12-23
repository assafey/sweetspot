"""Out of water: a window blocks the whole app while the tank is below the minimum."""

SET_TANK = "import('/js/api.js').then((a) => a.api.demoSetTank({mm}))"
SHOWN = "!document.getElementById('nowater').hidden"


def set_tank(app, mm):
    app.js(SET_TANK.format(mm=mm))


def test_low_tank_blocks_everything_until_refilled(app):
    app.open()
    assert not app.js(SHOWN), 'plenty of water: no window'
    set_tank(app, 2)
    app.until(SHOWN)
    box = app.page.locator('#nowater .nwcard')
    assert 'Out of water' in box.inner_text()
    assert app.page.locator('#nowater button').count() == 0, 'no close button'
    app.snap('nowater')
    set_tank(app, 30)
    app.until('document.getElementById("nowater").hidden')


def test_window_waits_while_the_machine_runs_something(app):
    app.open()
    app.js("import('/js/api.js').then((a) => a.api.requestState('flush'))")
    app.until("state.machine.state === 'flush'")
    set_tank(app, 2)
    app.wait(400)
    assert not app.js(SHOWN), 'it must not cover the stop button while flushing'
    app.until(SHOWN, secs=20)
