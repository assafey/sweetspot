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


def test_new_quick_profile_needs_a_name_and_is_saved_as_a_pressure_profile(app):
    app.open()
    app.mod('ui/profiles.js', OPEN); app.wait(400)
    app.click('[data-p=new]', 300)
    assert app.js("[...document.querySelectorAll('#sheet .npcard b')].map((b) => b.textContent)") == ['Quick', 'Steps', 'From a code']
    app.click('[data-np-quick]', 500)
    assert app.view() == 'quick'
    assert app.js("document.querySelector('[data-qe=save]').textContent") == 'Save'
    app.click('[data-qe=save]', 300)
    assert 'name' in app.toast()
    app.page.fill('[data-qe=title]', 'Morning')
    app.page.press('[data-qe=title]', 'Tab')
    app.click('[data-qk=flow]', 200)
    app.click('[data-qe=save]', 1200)
    assert app.view() == 'profiles'
    assert 'Morning' in titles(app)
    # Decaid keeps no `type`: the steps alone make it a Flow Quick profile again
    assert app.state("state.profiles.find((r) => r.profile.title === 'Morning').profile.type") is None
    assert app.state("state.profiles.find((r) => r.profile.title === 'Morning').metadata.editor") == 'quick'
    assert app.state("state.profiles.find((r) => r.profile.title === 'Morning').profile.steps.some((s) => s.name === 'hold' && s.pump === 'flow')")
    assert 'Quick' in app.js("document.querySelector('.pitem.on').textContent")


def test_new_steps_profile_is_saved_as_an_advanced_profile(app):
    app.open()
    app.mod('ui/profiles.js', OPEN); app.wait(400)
    app.click('[data-p=new]', 300)
    app.click('[data-np-scratch]', 500)
    assert app.view() == 'editor'
    app.page.fill('[data-e=title]', 'Steps one')
    app.page.press('[data-e=title]', 'Tab')
    assert app.js("document.querySelector('[data-e=saveas]').textContent") == 'Save'
    app.click('[data-e=saveas]', 1200)
    assert app.view() == 'profiles', 'Save leaves the editor for the profile list'
    assert 'Steps one' in titles(app)
    assert app.state("state.profiles.find((r) => r.profile.title === 'Steps one').metadata.editor") == 'steps'
    assert 'Steps' in app.js("[...document.querySelectorAll('.pitem')].find((b) => b.textContent.includes('Steps one')).textContent")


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


def test_edit_a_built_in_quick_profile_save_my_copy_then_save_in_place(app):
    app.open()
    app.mod('ui/profiles.js', OPEN); app.wait(400)
    assert 'Quick' in app.js("[...document.querySelectorAll('.pitem')].find((b) => b.textContent.includes('Gentle')).textContent")
    assert 'Steps' in app.js("[...document.querySelectorAll('.pitem')].find((b) => b.textContent.includes('TurboBloom')).textContent")
    assert app.js("[...document.querySelectorAll('.pitem')].find((b) => b.textContent.includes('Gentle')).querySelector('.tag').className") == 'tag kquick'
    assert app.js("[...document.querySelectorAll('.pitem')].find((b) => b.textContent.includes('TurboBloom')).querySelector('.tag').className") == 'tag ksteps'
    row(app, 'Gentle').dblclick(); app.wait(500)
    assert app.view() == 'quick'
    assert app.js("document.querySelector('[data-qe=save]').textContent") == 'Save as my copy'
    app.page.fill('[data-q="hold.level"]', '7'); app.wait(200)
    assert app.js("document.querySelector('[data-qn=\"hold.level\"]').value") == '7.0'
    app.click('[data-qe=save]', 1200)
    assert 'Gentle and sweet (mine)' in titles(app)
    n = len(titles(app))
    saved = app.state("state.profiles.find((r) => r.profile.title === 'Gentle and sweet (mine)').profile")
    assert 'type' not in saved and [s['name'] for s in saved['steps']] == ['preinfusion', 'forced rise', 'rise and hold', 'decline']
    assert saved['steps'][2]['pressure'] == 7
    # my copy: Save updates it in place, renamed
    row(app, 'Gentle and sweet (mine)').dblclick(); app.wait(500)
    assert app.js("document.querySelector('[data-qe=save]').textContent") == 'Save'
    app.page.fill('[data-qe=title]', 'Gentle flat')
    app.page.press('[data-qe=title]', 'Tab')
    app.click('[data-qe=save]', 1200)
    assert 'Gentle flat' in titles(app) and 'Gentle and sweet (mine)' not in titles(app)
    assert len(titles(app)) == n


def test_quick_editor_sliders_temperatures_and_pressure_or_flow(app):
    app.open()
    app.mod('ui/profiles.js', OPEN); app.wait(400)
    row(app, 'Gentle').dblclick(); app.wait(500)
    labels = lambda: app.js("[...document.querySelectorAll('.qphase .qlabel span:first-child')].map((e) => e.textContent)")
    assert 'Limit flow' in labels() and 'Pressure' in labels()
    app.click('[data-qk=flow]', 300)
    assert 'Limit pressure' in labels() and 'Limit flow' not in labels()
    assert 'flow (ml/s)' in app.js("document.querySelector('[data-qchart]').textContent")
    app.click('[data-qk=pressure]', 300)
    # one temperature for the whole phase; the thermometer moves all three together
    app.click('[data-qt="1"][data-d="0.5"]', 200)
    assert app.js("[...document.querySelectorAll('[data-qtn]')].map((e) => e.value)") == ['88.0', '88.5', '88.0']
    app.click('[data-qall="1"]', 300)
    assert app.js("[...document.querySelectorAll('[data-qtn]')].map((e) => e.value)") == ['89.0', '89.5', '89.0']
    assert 'All phases' in app.toast()
    app.page.fill('[data-q="hold.limit"]', '0'); app.wait(200)
    assert app.js("document.querySelector('[data-qu=\"hold.limit\"]').textContent") == 'off'
    app.snap('quick-editor')


def test_dragging_a_quick_slider_survives_the_machine_updating_the_page(app):
    app.open()
    app.mod('ui/profiles.js', OPEN); app.wait(400)
    row(app, 'Gentle').dblclick(); app.wait(500)
    s = app.page.locator('[data-q="pre.secs"]')
    box = s.bounding_box()
    app.js("window._slider = document.querySelector('[data-q=\"pre.secs\"]')")
    app.page.mouse.move(box['x'] + box['width'] * 0.33, box['y'] + box['height'] / 2)
    app.page.mouse.down()
    app.page.mouse.move(box['x'] + box['width'] * 0.8, box['y'] + box['height'] / 2, steps=6)
    app.js("import('/js/store.js').then((s) => s.emit())"); app.wait(400)   # something else redraws the screen mid-drag
    assert app.js("document.querySelector('[data-q=\"pre.secs\"]') === window._slider"), 'the slider under the finger was rebuilt'
    app.page.mouse.up(); app.wait(300)
    assert int(app.js("document.querySelector('[data-q=\"pre.secs\"]').value")) > 30
    assert 'Unsaved' in app.js("document.querySelector('.quick .row:last-child .faint').textContent")


def test_hold_menu_edit_opens_the_right_editor(app):
    app.open()
    app.mod('ui/profiles.js', OPEN); app.wait(400)
    app.hold(row(app, 'Gentle'))
    app.click('[data-m=edit]', 500)
    assert app.view() == 'quick'
    app.click('[data-qe=close]', 400)
    app.hold(row(app, 'TurboBloom'))
    app.click('[data-m=edit]', 500)
    assert app.view() == 'editor'


def test_leaving_the_editor_with_changes_asks_twice(app):
    app.open()
    app.mod('ui/profiles.js', OPEN); app.wait(400)
    row(app, 'Gentle').dblclick(); app.wait(500)
    app.click('[data-qt="0"][data-d="0.5"]', 200)
    app.click('[data-qe=close]', 200)
    assert app.view() == 'quick'
    app.click('[data-qe=close]', 300)
    assert app.view() == 'profiles'


def test_raw_step_editor_for_a_profile_that_does_not_fit(app):
    app.open()
    app.mod('ui/profiles.js', OPEN); app.wait(400)
    app.click('[data-f=all]', 200)
    rec = app.state("state.profiles.find((r) => /Londinium|GAS Balance/.test(r.profile.title)).profile.title")
    row(app, rec).dblclick(); app.wait(600)
    assert app.view() == 'editor'
    n = app.state("document.querySelectorAll('.estepitem').length")
    app.click('[data-e=add]', 200)
    assert app.state("document.querySelectorAll('.estepitem').length") == n + 1
    # move on: weight on, then four taps of +0.5
    app.click('[data-sec="5"]', 200)
    app.click('[data-tg=weight]', 200)
    assert app.js("document.querySelector('[data-sn=weight]').value") == '36.0'
    for _ in range(4):
        app.click('[data-st=weight][data-d="0.5"]', 100)
    assert app.js("document.querySelector('[data-sn=weight]').value") == '38.0'
    # or tap the number and type it
    app.page.fill('[data-sn=weight]', '41.5'); app.page.press('[data-sn=weight]', 'Tab'); app.wait(200)
    assert app.js("document.querySelector('[data-sn=weight]').value") == '41.5'
    app.page.fill('[data-sn=weight]', '999'); app.page.press('[data-sn=weight]', 'Tab'); app.wait(200)
    assert app.js("document.querySelector('[data-sn=weight]').value") == '200.0', 'a typed value is held to the allowed range'
    app.page.fill('[data-sn=weight]', '38'); app.page.press('[data-sn=weight]', 'Tab'); app.wait(200)
    # turning on a flow condition turns the pressure one off
    app.click('[data-tg=ex-pressure]', 200)
    app.click('[data-tg=ex-flow]', 200)
    assert app.state("!!document.querySelector('[data-tg=ex-pressure].on')") is False
    assert app.state("!!document.querySelector('[data-tg=ex-flow].on')") is True
    # stop at: weight and total time
    app.click('[data-e=stop]', 200)   # one setting for the whole profile
    assert app.state("document.querySelectorAll('.esec').length") == 0
    app.click('[data-tg=maxOn]', 200)
    assert app.state("!!document.querySelector('[data-st=maxSecs]')") is True
    app.click('[data-e=saveas]', 1000)
    assert app.view() == 'profiles'


def _editor(app):
    app.open()
    app.mod('ui/profiles.js', OPEN); app.wait(400)
    app.click('[data-f=all]', 200)
    app.mod('ui/editor.js', "import('/js/store.js').then((s) => m.openEditor(s.state.profiles.find((r) => /Londinium|GAS Balance/.test(r.profile.title)).id))")
    app.wait(400)


def test_step_editor_walks_every_setting_of_a_step(app):
    _editor(app)
    assert app.view() == 'editor'
    assert app.state("document.querySelectorAll('.esec').length") == 6, 'Stop at is not a setting of a step'
    assert 'Stop the shot at' in app.js("document.querySelector('.estop').textContent")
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
    assert app.state("document.querySelector('[data-e=next]')") is None, 'Move on is the last setting of a step'
    app.click('[data-e=stop]', 200)   # stop at: one setting for the whole profile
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


def test_a_profile_saved_from_the_steps_editor_stays_in_steps_even_if_it_has_the_quick_shape(app):
    app.open()
    app.mod('ui/profiles.js', OPEN); app.wait(400)
    # Gentle and sweet has the Quick shape: open it in Steps through its record, mark it as saved there
    app.page.evaluate("""async () => { const s = await import('/js/store.js'); const a = await import('/js/api.js');
      const r = s.state.profiles.find((x) => x.profile.title.startsWith('Gentle'));
      await a.api.updateProfile(r.id, { profile: r.profile, metadata: { editor: 'steps' } });
      await (await import('/js/controller.js')).actions.reloadProfiles(); }""")
    app.wait(500)
    assert 'Steps' in app.js("[...document.querySelectorAll('.pitem')].find((b) => b.textContent.includes('Gentle')).textContent")


def _drag_dot(app, i, dx, dy):
    c = app.page.locator(f'[data-qh="{i}"]').bounding_box()
    x, y = c['x'] + c['width'] / 2, c['y'] + c['height'] / 2
    app.page.mouse.move(x, y); app.page.mouse.down()
    app.page.mouse.move(x + dx / 2, y + dy / 2, steps=4)
    mid = app.js("document.querySelector('[data-qchart] svg').textContent")
    app.page.mouse.move(x + dx, y + dy, steps=4)
    app.page.mouse.up(); app.wait(200)
    return mid


def test_dragging_the_dots_on_the_quick_chart_sets_times_and_values(app):
    app.open()
    app.mod('ui/profiles.js', OPEN); app.wait(400)
    row(app, 'Gentle').dblclick(); app.wait(500)
    val = lambda p: float(app.js(f"document.querySelector('[data-q=\"{p}\"]').value"))
    assert [val('pre.secs'), val('hold.level'), val('hold.secs'), val('decline.secs'), val('decline.to')] == [20, 6, 16, 30, 4]
    # dot 3: end of the hold. Right makes the hold longer, down lowers the pressure level
    mid = _drag_dot(app, 2, 60, 25)
    assert 'For' in mid and 'bar' in mid, 'the value shows while dragging'
    assert val('hold.secs') > 16 and val('hold.level') < 6
    assert 'Unsaved' in app.js("document.querySelector('.quick .row:last-child .faint').textContent")
    # the slider label follows the chart
    assert app.js("document.querySelector('[data-qn=\"hold.level\"]').value") == f"{val('hold.level'):.1f}"
    # dot 4: end of the decline. Up raises where it ends
    _drag_dot(app, 3, 0, -20)
    assert val('decline.to') > 4
    # dot 1: end of preinfusion. Left makes it shorter
    _drag_dot(app, 0, -60, 0)
    assert val('pre.secs') < 20
    # dot 2: start of the hold changes the hold pressure level too
    lvl = val('hold.level')
    _drag_dot(app, 1, 0, -20)
    assert val('hold.level') > lvl
    app.snap('quick-drag')


def test_every_step_can_have_a_name_and_the_quick_editor_takes_typed_numbers(app):
    _editor(app)
    assert app.view() == 'editor'
    app.page.fill('[data-e=sname]', 'Bloom'); app.page.press('[data-e=sname]', 'Tab'); app.wait(200)
    assert 'Bloom' in app.js("document.querySelector('.estepitem.on').textContent")
    assert app.state("state.view") == 'editor'
    app.click('[data-e=close]', 300)
    app.click('[data-e=close]', 300)
    app.mod('ui/profiles.js', OPEN); app.wait(300)
    row(app, 'Gentle').dblclick(); app.wait(500)
    app.page.fill('[data-qn="hold.level"]', '8.4'); app.page.press('[data-qn="hold.level"]', 'Tab'); app.wait(300)
    assert app.js("document.querySelector('[data-q=\"hold.level\"]').value") == '8.4'
    app.page.fill('[data-qn="weight"]', '44'); app.page.press('[data-qn="weight"]', 'Tab'); app.wait(300)
    assert app.js("document.querySelector('[data-q=weight]').value") == '44'
    app.page.fill('[data-qtn="1"]', '91.5'); app.page.press('[data-qtn="1"]', 'Tab'); app.wait(300)
    assert app.js("[...document.querySelectorAll('[data-qtn]')].map((e) => e.value)") == ['88.0', '91.5', '88.0']
    app.page.fill('[data-qn="hold.limit"]', '0'); app.page.press('[data-qn="hold.limit"]', 'Tab'); app.wait(300)
    assert app.js("document.querySelector('[data-qu=\"hold.limit\"]').textContent") == 'off'
    app.snap('quick-typed')


def test_a_dead_favorite_does_not_block_adding_a_profile(app):
    # A favorite whose profile is gone is hidden on Brew setup but used to still fill a slot,
    # so "+ Add profile" wrote past slot 6 and the picked profile vanished.
    app.open()
    app.click('[data-bean]', 400)
    app.js("(async () => { const s = await import('/js/store.js'); s.state.quickProfiles = [...s.state.quickProfiles.slice(0, 5), 'gone-id']; s.emit(); })()")
    app.settle()
    new_id = app.state("state.profiles.find((r) => !state.quickProfiles.includes(r.id)).id")
    app.click('[data-act=add-slot]', 400)
    app.click(f'[data-pick="{new_id}"]', 400)
    favs = app.state('state.quickProfiles')
    assert new_id in favs and 'gone-id' not in favs


def test_a_favorite_follows_its_profile_when_saving_gives_it_a_new_id(app):
    # Decaid names a profile by a hash of its content: saving an edit changes the id.
    app.open()
    app.mod('ui/profiles.js', OPEN); app.wait(400)
    row(app, 'Gentle').dblclick(); app.wait(500)
    app.click('[data-qe=save]', 1200)  # my copy
    app.hold(row(app, 'Gentle and sweet (mine)'))
    app.click('[data-m=quick]', 500)
    old_id = app.state("state.profiles.find((r) => r.profile.title === 'Gentle and sweet (mine)').id")
    assert old_id in app.state('state.quickProfiles')
    row(app, 'Gentle and sweet (mine)').dblclick(); app.wait(500)
    app.page.fill('[data-qe=title]', 'Gentle flat')
    app.page.press('[data-qe=title]', 'Tab')
    app.click('[data-qe=save]', 1200)
    new_id = app.state("state.profiles.find((r) => r.profile.title === 'Gentle flat').id")
    assert new_id != old_id
    favs = app.state('state.quickProfiles')
    assert new_id in favs and old_id not in favs


def test_profile_change_loads_that_profiles_last_recipe_for_the_coffee(app):
    """Grind, dose and yield follow the last shot of the same coffee with the chosen profile; no history keeps grind and dose."""
    app.open()
    app.js("""(async () => {
      const s = await import('/js/store.js'); const c = await import('/js/controller.js');
      await c.actions.selectBean('b1');
      window.__first = s.state.profiles.find((p) => p.profile.title === s.state.workflow.profile.title);
      window.__other = s.state.profiles.find((p) => p.id !== window.__first.id);
      c.actions.setGrind(2.2); c.actions.setDose(19);
      await c.actions.selectProfile(window.__other.id);
    })()""")
    app.settle()
    # no shot of this coffee with the other profile: grind and dose stay, yield comes from the profile
    assert app.state('state.workflow.context.grinderSetting') == '2.2'
    assert app.state('state.workflow.context.targetDoseWeight') == 19
    app.js("import('/js/controller.js').then((c) => c.actions.selectProfile(window.__first.id))")
    app.until("state.workflow.context.grinderSetting === '1.4'")
    assert app.state('state.workflow.context.targetDoseWeight') == 18
    assert app.state('state.workflow.context.targetYield') == 40


def test_profile_change_loads_grinder_speed_from_that_profiles_shot(app):
    app.open()
    app.js("""(async () => {
      const s = await import('/js/store.js'); const c = await import('/js/controller.js'); const a = await import('/js/api.js');
      await c.actions.selectBean('b1');
      const first = s.state.profiles.find((p) => p.profile.title === s.state.workflow.profile.title);
      const shot = (await a.api.listShots('beanId=b1&limit=1')).items[0];
      await a.api.updateShot(shot.id, { annotations: { extras: { sweetspot: { rpm: 1100 } } } });
      window.__first = first;
      c.actions.setGrindRpm(900);
      await c.actions.selectProfile(s.state.profiles.find((p) => p.id !== first.id).id);
      await c.actions.selectProfile(first.id);
    })()""")
    app.until("state.grindRpm.b1 === 1100")


def _own_steps_profile_loaded(app):
    """Save a copy of a built-in Steps profile, load it on the machine with a grind, dose and yield set."""
    _editor(app)
    app.click('[data-sec="0"]', 100)
    app.click('[data-seg=pump][data-v=pressure]', 200)
    app.click('[data-e=saveas]', 1200)
    app.js("""async () => { const s = await import('/js/store.js'); const c = await import('/js/controller.js');
      const r = s.state.profiles.find((x) => /\\(mine\\)/.test(x.profile.title));
      await c.actions.selectProfile(r.id);
      await (await import('/js/api.js')).api.updateWorkflow({ context: { grinderSetting: '2.3', targetDoseWeight: 17, targetYield: 41 } });
      s.state.workflow = await (await import('/js/api.js')).api.getWorkflow(); }""")
    assert app.state("state.workflow.context.grinderSetting") == '2.3'
    return app.state("state.profiles.find((x) => x.id === state.selectedProfileId).id")


def _first_step_pressure(app):
    return app.js("import('/js/api.js').then(async (a) => (await a.api.getWorkflow()).profile.steps[0].pressure)")


def test_saving_an_edit_of_the_loaded_profile_sends_it_to_the_machine_keeping_grind_dose_and_yield(app):
    old_id = _own_steps_profile_loaded(app)
    before = _first_step_pressure(app)
    app.mod('ui/editor.js', f"m.openEditor('{old_id}')"); app.wait(400)
    app.click('[data-sec="1"]', 100)
    app.click('[data-st=pressure][data-d="0.1"]', 100)
    app.click('[data-e=save]', 1200)
    assert app.toast() == 'Profile saved'
    assert _first_step_pressure(app) != before, 'the machine still has the old profile'
    assert app.state("state.workflow.profile.steps[0].pressure") == _first_step_pressure(app)
    ctx = app.state("state.workflow.context")
    assert (ctx['grinderSetting'], ctx['targetDoseWeight'], ctx['targetYield']) == ('2.3', 17, 41)
    assert app.state("state.profiles.some((x) => x.id === state.selectedProfileId)")


def test_a_save_that_cannot_reach_the_machine_does_not_say_saved(app):
    old_id = _own_steps_profile_loaded(app)
    app.mod('ui/editor.js', f"m.openEditor('{old_id}')"); app.wait(400)
    app.click('[data-sec="1"]', 100)
    app.click('[data-st=pressure][data-d="0.1"]', 100)
    app.js("""import('/js/api.js').then((a) => { a.api.updateWorkflow = () => Promise.reject(new Error('offline')); })""")
    app.click('[data-e=save]', 1200)
    assert 'still has the old profile' in app.toast()

