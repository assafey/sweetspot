"""Out of water: a window blocks the whole app while the tank is below the minimum."""

SET_TANK = "import('/js/api.js').then((a) => a.api.demoSetTank({mm}))"
SHOWN = "!document.getElementById('nowater').hidden"


def set_tank(app, mm):
    app.js(SET_TANK.format(mm=mm))


def test_low_tank_blocks_everything_until_refilled(app):
    app.open()
    assert not app.js(SHOWN), 'plenty of water: no window'
    set_tank(app, 2)
    assert app.until(SHOWN)
    box = app.page.locator('#nowater .nwcard')
    assert 'Out of water' in box.inner_text()
    assert app.page.locator('#nowater button').count() == 0, 'no close button'
    app.snap('nowater')
    set_tank(app, 30)
    assert app.until('document.getElementById("nowater").hidden')


def test_window_waits_while_the_machine_runs_something(app):
    app.open()
    app.js("import('/js/api.js').then((a) => a.api.requestState('flush'))")
    assert app.until("state.machine.state === 'flush'")
    set_tank(app, 2)
    app.wait(400)
    assert not app.js(SHOWN), 'it must not cover the stop button while flushing'
    assert app.until(SHOWN, secs=20)


def test_machine_refill_level_counts_even_above_the_minimum(app):
    # the machine itself asks for water below its own refill level, whatever Minimum water says
    app.open()
    app.js("import('/js/store.js').then((s) => { s.prefs.minTankMl = 200; s.emit(); })")
    app.js("import('/js/api.js').then((a) => a.api.setRefillLevel(12))")
    set_tank(app, 10)  # about 480 ml, above the minimum, below the refill level
    assert app.until(SHOWN)
    set_tank(app, 30)
    assert app.until('document.getElementById("nowater").hidden')


def test_machine_saying_it_needs_water_shows_the_window(app):
    app.open()
    app.js("import('/js/api.js').then((a) => a.api.demoSetState('needsWater'))")
    assert app.until(SHOWN)
    assert app.page.locator('#nowater .nwbar').count() == 0, 'plenty in the tank: no bar'
    app.js("import('/js/api.js').then((a) => a.api.demoSetState('idle'))")
    assert app.until('document.getElementById("nowater").hidden')


def test_removed_tank_reads_zero_ml(app):
    # with no tank the sensor reads about 0 mm; the 5 mm correction must not turn that into ~136 ml
    app.open()
    set_tank(app, 0.4)
    assert app.until('state.tank.ml === 0')
    assert app.until(SHOWN)
    assert '0' in app.page.locator('#nowater .nwnum span').first.inner_text()
