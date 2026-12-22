"""Long-press a favorite on Brew setup and drag it: it is inserted there and the others shift along."""


def open_setup(app):
    app.open()
    app.js("import('/js/store.js').then(async ({ state }) => { const c = await import('/js/controller.js'); for (let i = 0; i < 6; i++) await c.actions.setQuickSlot(i, state.profiles[i].id); state.selectedBeanId = state.beans[0].id; state.view = 'setup'; (await import('/js/store.js')).emit(); })")
    app.wait_view('setup')
    app.until("document.querySelectorAll('.qslot[data-slot]').length === 6")


def ids(app):
    return app.state('state.quickProfiles.slice()')


def drag(app, a, b):
    box = lambda i: app.page.locator(f'.qslot[data-slot="{i}"]').bounding_box()
    ba = box(a)
    bb = box(b)
    app.page.mouse.move(ba['x'] + 40, ba['y'] + ba['height'] / 2)
    app.page.mouse.down()
    app.page.wait_for_timeout(900)
    app.page.mouse.move(bb['x'] + 60, bb['y'] + bb['height'] / 2, steps=8)
    return ba


def test_drag_last_favorite_to_second_place_shifts_the_rest(app):
    open_setup(app)
    before = ids(app)
    drag(app, 5, 1)
    assert app.page.locator('.qghost').count() == 1
    app.snap('favorites-drag')
    app.page.mouse.up()
    app.until("state.quickProfiles[1] !== " + repr(before[1]))
    assert ids(app) == [before[0], before[5], before[1], before[2], before[3], before[4]]
    assert app.page.locator('.qghost').count() == 0
    assert app.state('state.view') == 'setup'  # a drag never opens the profile picker or selects


def test_long_press_without_moving_changes_nothing(app):
    open_setup(app)
    before = ids(app)
    app.hold('.qslot[data-slot="2"]')
    assert ids(app) == before
    assert app.page.locator('.qghost').count() == 0
