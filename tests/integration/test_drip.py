"""Settings → Machine → Calibration → Stop early for drips: Manual or Automatic."""


def mult(app):
    return app.js("import('/js/api.js').then(({ api }) => api.getSettings()).then((s) => s.weightFlowMultiplier)")


def until_mult(app, want, secs=3):
    """The setting is saved by an async call: wait until the machine has the value."""
    for _ in range(int(secs * 20)):
        if mult(app) == want:
            return
        app.page.wait_for_timeout(50)
    assert mult(app) == want


def open_calibration(app):
    app.js("import('/js/ui/overlays.js').then((o) => o.openSheet('settings', { tab: 'machine', sec: 'CALIBRATION' }))")
    app.page.wait_for_selector('[data-dripmode]')


def test_manual_at_half_a_second_by_default_and_it_can_go_below_zero(app):
    app.open()
    open_calibration(app)
    assert app.page.locator('[data-dripmode=manual].on').count() == 1
    assert app.page.locator('[data-sw]').count() == 2
    assert mult(app) == 0.5
    app.click('[data-sw="0.1"]')
    until_mult(app, 0.6)
    for want in (0.5, 0.4, 0.3, 0.2, 0.1, 0.0, -0.1):  # one tap at a time: the row redraws after each
        app.click('[data-sw="-0.1"]')
        until_mult(app, want)
    assert mult(app) == -0.1                            # negative: stop after the target
    assert '-0.1 s' in app.page.inner_text('#view, #sheet')
    app.snap('drip-manual')


def test_automatic_hides_steppers_and_adjusts_after_a_shot(app):
    app.open()
    open_calibration(app)
    app.click('[data-dripmode=auto]')
    assert app.state('prefs.dripAuto') is True
    assert app.page.locator('[data-sw]').count() == 0
    app.snap('drip-auto')
    # Stop early by 0 s (also the demo's start): the shot ends at or past the target and the drips add more, so the
    # overshoot is clearly positive however the fast demo's ticks happen to fall (a value near the demo's drip
    # could land inside the dead zone on a slow CI box)
    app.js("import('/js/api.js').then(({ api }) => api.setSettings({ weightFlowMultiplier: 0 }))")
    assert mult(app) == 0
    app.shot_to_taste()
    app.until("prefs.dripLast", 15)
    assert app.state('prefs.dripLast.over') > 0.3
    assert mult(app) > 0                                # so it moves toward stopping earlier
    open_calibration(app)
    assert 'last shot +' in app.page.inner_text('#view, #sheet')


def test_manual_leaves_the_value_alone(app):
    app.open()
    app.js("import('/js/store.js').then(({ savePrefs }) => savePrefs({ dripAuto: false }))")
    before = mult(app)
    app.shot_to_taste()
    assert mult(app) == before


def test_a_knock_on_the_scale_after_the_shot_teaches_nothing(app):
    app.open()
    app.js("import('/js/api.js').then(({ api }) => api.setSettings({ weightFlowMultiplier: 0 }))")
    app.start_shot()
    app.wait_view('taste', 30)
    app.js("import('/js/api.js').then(({ api }) => api.putOnScale && api.putOnScale(8))")  # a hand on the scale
    app.wait(2500)  # the app itself watches the scale for a moment after the shot
    assert app.state('prefs.dripLast') is None
    assert mult(app) == 0
