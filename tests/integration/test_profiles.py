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
    n = app.state("document.querySelectorAll('.estepitem').length")
    app.click('[data-e=add]', 200)
    assert app.state("document.querySelectorAll('.estepitem').length") == n + 1
    # move on: weight on, then four taps of +0.5
    app.click('[data-sec="5"]', 200)
    app.click('[data-tg=weight]', 200)
    start = app.state("document.querySelector('[data-st=weight]').parentElement.querySelector('.mono').textContent")
    assert start.startswith('36.0')
    for _ in range(4):
        app.click('[data-st=weight][data-d="0.5"]', 100)
    assert app.state("document.querySelector('[data-st=weight]').parentElement.querySelector('.mono').textContent").startswith('38.0')
    # turning on a flow condition turns the pressure one off
    app.click('[data-tg=ex-pressure]', 200)
    app.click('[data-tg=ex-flow]', 200)
    assert app.state("!!document.querySelector('[data-tg=ex-pressure].on')") is False
    assert app.state("!!document.querySelector('[data-tg=ex-flow].on')") is True
    # stop at: weight and total time
    app.click('[data-sec="6"]', 200)
    app.click('[data-tg=maxOn]', 200)
    assert app.state("!!document.querySelector('[data-st=maxSecs]')") is True
    app.click('[data-e=saveas]', 1000)
    app.click('[data-e=close]', 400)


def _editor(app):
    app.open()
    app.mod('ui/profiles.js', OPEN); app.wait(400)
    app.click('[data-f=all]', 200)
    app.mod('ui/editor.js', "import('/js/store.js').then((s) => m.openEditor(s.state.profiles.find((r) => /Londinium|GAS Balance/.test(r.profile.title)).id))")
    app.wait(400)


def test_step_editor_walks_every_setting_of_a_step(app):
    _editor(app)
    assert app.view() == 'editor'
    assert app.state("document.querySelectorAll('.esec').length") == 7
    app.click('[data-sec="0"]', 100)
    app.click('[data-seg=pump][data-v=pressure]', 200)
    assert 'bar' in app.state("document.querySelectorAll('.esec')[1].textContent")
    app.click('[data-e=next]', 200)   # target
    app.click('[data-st=pressure][data-d="0.1"]', 100)
    app.click('[data-e=next]', 200)   # limit (flow limit for a pressure step)
    app.click('[data-tg=limit]', 200)
    assert 'max' in app.state("document.querySelectorAll('.esec')[2].textContent")
    app.click('[data-e=next]', 200)   # change
    app.click('[data-seg=transition][data-v=smooth]', 200)
    assert 'Ramp' in app.state("document.querySelectorAll('.esec')[3].textContent")
    app.click('[data-e=next]', 200)   # temperature
    app.click('[data-seg=sensor][data-v=water]', 200)
    assert 'water' in app.state("document.querySelectorAll('.esec')[4].textContent")
    app.click('[data-e=next]', 200)   # move on
    app.click('[data-tg=volume]', 200)
    app.click('[data-e=next]', 200)   # stop at
    app.click('[data-chip=target_weight]', 200)
    assert app.state("document.querySelector('[data-e=next]')") is None
    app.snap('step-editor-stop')


def test_step_editor_hold_menu_and_add_row(app):
    _editor(app)
    n = app.state("document.querySelectorAll('.estepitem').length")
    assert app.state("document.querySelector('.eadd').previousElementSibling.classList.contains('estepitem')"), 'Add step sits right under the last step'
    app.hold('.estepitem[data-step="1"]')
    assert app.js("[...document.querySelectorAll('.pmenu button')].map((b) => b.textContent)") == ['Duplicate', 'Up', 'Down', 'Delete']
    app.click('[data-m=dup]', 200)
    assert app.state("document.querySelectorAll('.estepitem').length") == n + 1
    app.hold('.estepitem[data-step="2"]')
    app.click('[data-m=up]', 200)
    app.hold('.estepitem[data-step="1"]')
    app.click('[data-m=del]', 200)
    assert app.js("document.querySelector('.pmenu .danger').textContent") == 'Confirm'
    app.click('[data-m=delyes]', 200)
    assert app.state("document.querySelectorAll('.estepitem').length") == n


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
