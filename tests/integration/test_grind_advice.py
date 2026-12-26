"""Brew setup: the last shot's numbers in the coffee card, and the grind advice under the grind."""

PICK = ".pcard:has(.last b)"  # a coffee that has a last shot


def open_coffee(app):
    app.open()
    app.click(PICK, 400)
    app.until("state.lastInfo && state.lastInfo.metrics")
    app.settle()


def test_last_shot_panel_has_labelled_numbers(app):
    open_coffee(app)
    labels = app.js("[...document.querySelectorAll('.lastgrid small')].map((n) => n.textContent)")
    assert labels == ['Grind', 'Rpm', 'Dose', 'Target yield', 'Actual yield', 'Shot time']
    app.snap('grind-advice-panel')


def advice(app):
    return app.js("(document.querySelector('.grindadv') || {}).textContent || ''")


def set_last_shot(app, metrics):
    """Make the stored numbers of the last shot what the test needs, then redraw."""
    app.js("""(m) => import('/js/store.js').then((s) => { s.state.lastInfo = { ...s.state.lastInfo, metrics: m }; s.emit(); })""", metrics)
    app.settle()


def test_fast_shot_recommends_finer_in_amber(app):
    open_coffee(app)
    m = app.state('state.lastInfo.metrics')
    set_last_shot(app, {**m, 'time': 21, 'pause': 0, 'peak': 6, 'preinfusion': 8, 'firstDrops': 10, 'yield': 36})
    text = advice(app)
    assert 'Recommended' in text and 'finer' in text and '25–30 s' in text, text
    assert app.js("getComputedStyle(document.querySelector('.grindadv')).color") != app.js("getComputedStyle(document.querySelector('.bigval')).color")
    # the grind itself stays what it was
    assert app.js("document.querySelector('.bigval').textContent.trim()") == app.state("state.lastByBean[state.selectedBeanId].workflow.context.grinderSetting")
    app.snap('grind-advice-fast')


def test_pause_widens_the_window(app):
    open_coffee(app)
    m = app.state('state.lastInfo.metrics')
    set_last_shot(app, {**m, 'time': 21, 'pause': 6, 'peak': 6, 'preinfusion': 8, 'firstDrops': 10, 'yield': 36})
    assert '29–34 s' in advice(app), advice(app)


def test_slow_shot_recommends_coarser(app):
    open_coffee(app)
    m = app.state('state.lastInfo.metrics')
    set_last_shot(app, {**m, 'time': 40, 'pause': 0, 'peak': 9, 'preinfusion': 16, 'firstDrops': 16, 'yield': 36})
    assert 'coarser' in advice(app), advice(app)


def test_other_profile_gives_no_advice(app):
    open_coffee(app)
    app.click('.qslot[data-slot="2"]', 600)
    app.settle()
    assert 'no advice' in advice(app)


def test_new_coffee_has_no_advice(app):
    app.open()
    app.click('.pcard.add', 300)
    app.js("document.querySelector('#sheet [data-f=name]') && 1")
    app.js("import('/js/controller.js').then((c) => c.actions.clearBean())")
    app.js("import('/js/store.js').then((s) => { s.set({ selectedBeanId: s.state.beans.find((b) => !s.state.lastByBean[b.id]) ? s.state.beans.find((b) => !s.state.lastByBean[b.id]).id : null }); })")
    assert advice(app) == ''
