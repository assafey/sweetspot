"""Profiles: list, preview, hold menu (edit, duplicate, pin, delete), new from scratch or a code, the editor."""

OPEN = "m.openProfiles()"


def titles(app):
    return app.js("[...document.querySelectorAll('.pitem .t')].map((e) => e.textContent)")


def row(app, text):
    return app.page.locator(f'.pitem:has-text("{text}")').first


def test_list_filters_and_preview(app):
    app.open()
    app.mod('ui/profiles.js', OPEN); app.wait(400)
    assert 'TurboBloom' in titles(app)
    for f in ['yours', 'builtin', 'quick', 'all']:
        app.click(f'[data-f={f}]', 200)
    row(app, 'Gentle').click(); app.wait(400)
    assert 'Gentle and sweet' in app.js("document.querySelector('.ppreview').textContent")
    app.snap('profiles')


def test_duplicate_pin_and_delete_own_profile(app):
    app.open()
    app.mod('ui/profiles.js', OPEN); app.wait(400)
    app.hold(row(app, 'Gentle'))
    assert app.js("[...document.querySelectorAll('.pmenu button')].map((b) => b.textContent)") == ['Edit', 'Duplicate', 'Hide', 'Pin']
    app.click('[data-m=dup]', 900)
    assert 'Copy of Gentle and sweet' in titles(app)
    app.hold(row(app, 'Copy of Gentle'))
    quick = app.state('state.quickProfiles.length')
    app.click('[data-m=quick]', 500)
    if quick >= 6:
        app.click('[data-slot="0"]', 400)
    app.hold(row(app, 'Copy of Gentle'))
    app.click('[data-m=unquick]', 400)
    app.hold(row(app, 'Copy of Gentle'))
    app.click('[data-m=del]', 200)
    assert app.js("document.querySelector('.pmenu .danger').textContent") == 'Confirm'
    app.click('[data-m=delyes]', 900)
    assert 'Copy of Gentle and sweet' not in titles(app)


def test_pin_when_quick_profiles_are_full_replaces_a_slot(app):
    app.open()
    app.js("import('/js/store.js').then(async ({ state }) => { const c = await import('/js/controller.js'); for (let i = 0; i < 6; i++) await c.actions.setQuickSlot(i, state.profiles[i].id); })")
    app.mod('ui/profiles.js', OPEN); app.wait(400)
    app.hold(row(app, 'TurboBloom'))
    app.click('[data-m=quick]', 400)
    assert app.page.locator('.pquick').count() == 1
    app.click('[data-p=qcancel]', 200)
    app.hold(row(app, 'TurboBloom'))
    app.click('[data-m=quick]', 300)
    app.click('[data-slot="2"]', 400)
    assert app.state("state.quickProfiles.includes(state.profiles.find((r) => r.profile.title === 'TurboBloom').id)")


def test_new_profile_from_scratch_needs_a_name(app):
    app.open()
    app.mod('ui/profiles.js', OPEN); app.wait(400)
    app.click('[data-p=new]', 300)
    app.click('[data-np-scratch]', 500)
    assert app.view() == 'pedit'
    app.click('[data-go=Review]', 300)
    app.click('[data-save=new]', 300)
    assert 'name' in app.toast()
    app.page.fill('.wtitle [data-title]', 'Morning')
    app.page.press('.wtitle [data-title]', 'Tab')
    app.click('[data-save=new]', 1200)
    assert app.view() == 'profiles'
    assert 'Morning' in titles(app)


def test_new_profile_from_a_code(app):
    app.open()
    app.mod('ui/profiles.js', OPEN); app.wait(400)
    app.click('[data-p=new]', 300)
    app.page.fill('[data-np-code]', 'wxyz')
    app.click('[data-np-import]', 600)
    app.wait_text('Turn on Visualizer')            # import needs Decaid's Visualizer plugin
    app.click('[data-np-vis]', 500)
    assert app.view() == 'settings'
    app.connect_visualizer()
    app.mod('ui/profiles.js', OPEN); app.wait(300)
    app.click('[data-p=new]', 300)
    app.page.fill('[data-np-code]', 'wxyz')
    app.click('[data-np-import]', 1200)
    assert 'Imported WXYZ' in titles(app)
    app.js("import('/js/api.js').then((a) => { a.api.pluginCall = async () => ({ success: false, error: 'Code expired' }); })")
    app.click('[data-p=new]', 300)
    app.page.fill('[data-np-code]', 'abcd')
    app.click('[data-np-import]', 800)
    app.wait_text('Code expired')


def test_edit_a_built_in_and_save_my_copy_with_a_time_limit(app):
    app.open()
    app.mod('ui/profiles.js', OPEN); app.wait(400)
    row(app, 'TurboBloom').dblclick(); app.wait(500)
    assert app.view() == 'pedit'
    app.click('[data-go=Pour]', 300)
    app.click('[data-v="pour.shape"][data-val=flat]', 300)
    app.click('[data-go=Finish]', 300)
    app.click('[data-t="finish.maxOn"]', 300)
    app.click('[data-go=Review]', 300)
    app.page.fill('.wizard [data-notes]', 'testing')
    app.page.press('.wizard [data-notes]', 'Tab')
    app.click('[data-save=new]', 1200)
    assert 'TurboBloom (mine)' in titles(app)
    assert 'Never longer than' in app.js("document.querySelector('.ppreview').textContent")
    # edit my copy and save in place, renamed
    row(app, 'TurboBloom (mine)').dblclick(); app.wait(500)
    app.page.fill('.wtitle [data-title]', 'Turbo flat')
    app.page.press('.wtitle [data-title]', 'Tab')
    app.click('[data-go=Review]', 300)
    app.click('[data-save=update]', 1200)
    assert 'Turbo flat' in titles(app)


def test_leaving_the_editor_with_changes_asks_twice(app):
    app.open()
    app.mod('ui/profiles.js', OPEN); app.wait(400)
    row(app, 'Gentle').dblclick(); app.wait(500)
    app.page.locator('[data-n="fill.flow"]').last.click(); app.wait(200)
    app.click('[data-w=back]', 200)
    assert app.view() == 'pedit'
    app.click('[data-w=back]', 300)
    assert app.view() == 'profiles'


def test_raw_step_editor_for_a_profile_that_does_not_fit(app):
    app.open()
    app.mod('ui/profiles.js', OPEN); app.wait(400)
    app.click('[data-f=all]', 200)
    rec = app.state("state.profiles.find((r) => /Londinium|GAS Balance/.test(r.profile.title)).profile.title")
    row(app, rec).dblclick(); app.wait(600)
    assert app.view() in ('editor', 'pedit')
    if app.view() == 'pedit':
        app.click('[data-go=Review]', 300); app.click('[data-raw]', 500)
    assert app.view() == 'editor'
    app.click('[data-e=add]', 200)
    for _ in range(4):
        app.click('[data-st=weight][data-d="0.5"]', 100)
    assert app.state("document.querySelector('[data-st=weight]').parentElement.textContent") == '−2.0 g+'
    app.click('[data-e=dup]', 200)
    app.click('[data-e=up]', 200)
    app.click('[data-e=down]', 200)
    app.click('[data-e=del]', 200)
    app.click('[data-e=saveas]', 1000)
    app.click('[data-e=close]', 400)


def test_hide_and_show_a_profile(app):
    app.open()
    app.mod('ui/profiles.js', OPEN); app.wait(400)
    assert 'Hidden' not in app.js("document.querySelector('.seg').textContent"), 'no Hidden tab while nothing is hidden'
    app.hold(row(app, 'Gentle'))
    assert 'Hide' in app.js("[...document.querySelectorAll('.pmenu button')].map((b) => b.textContent)")
    app.click('[data-m=hide]', 700)
    assert 'Gentle and sweet' not in titles(app)
    assert 'Hidden (1)' in app.js("document.querySelector('.seg').textContent")
    assert 'Hid “Gentle' in app.toast()
    app.click('[data-f=hidden]', 400)
    assert titles(app) == ['Gentle and sweet']
    assert 'Gentle' in app.js("document.querySelector('.ppreview').textContent"), 'the preview follows the Hidden tab'
    app.snap('profiles-hidden')
    app.hold(row(app, 'Gentle'))
    assert app.js("[...document.querySelectorAll('.pmenu button')].map((b) => b.textContent)") == ['Show']
    app.click('[data-m=show]', 700)
    assert 'Hidden' not in app.js("document.querySelector('.seg').textContent")
    assert 'Gentle and sweet' in titles(app)


def test_hiding_a_pinned_profile_unpins_it(app):
    app.open()
    app.mod('ui/profiles.js', OPEN); app.wait(400)
    quick_id = app.state('state.quickProfiles[0]')
    title = app.state(f"state.profiles.find((r) => r.id === '{quick_id}').profile.title")
    app.hold(row(app, title))
    app.click('[data-m=hide]', 700)
    assert quick_id not in app.state('state.quickProfiles')
    assert quick_id in app.state('state.hiddenProfiles.map((r) => r.id)')
