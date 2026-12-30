"""Header buttons, the live steaming screen, sleep, and the machine's own state."""


def test_header_buttons_run_and_light_up(app):
    app.open(fast=False)  # a flush must still be running when we look
    app.js("import('/js/api.js').then(({ api }) => { window.__timerResets = 0; const f = api.resetScaleTimer; api.resetScaleTimer = (...a) => { window.__timerResets++; return f(...a); }; })")
    app.click('[data-id=tare]', 300)
    assert 'tared' in app.toast()
    assert app.js('window.__timerResets') == 1  # Tare also resets the scale's timer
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


def test_steam_graph_starts_when_steam_flows_not_while_heating(app):
    app.open()
    app.js("import('/js/api.js').then((a) => a.api.requestState('steam'))")
    app.wait_view('steam', 10)
    assert app.js("document.querySelector('[data-sl=title]').textContent") == 'Heating the steam'
    assert app.js("document.querySelector('[data-sl=clock]').textContent") == '0:00'
    app.until("document.querySelector('[data-sl=title]').textContent === 'Steaming'")
    assert app.js("import('/js/store.js').then((s) => s.state.machine.substate)") == 'pouring'


def test_steam_starts_after_3s_of_flow_even_if_heater_reads_cold(app):
    app.open()
    app.js("import('/js/store.js').then((s) => { s.state.workflow = { ...s.state.workflow, steamSettings: { ...s.state.workflow.steamSettings, targetTemperature: 170 } }; })")
    app.js("import('/js/api.js').then((a) => a.api.requestState('steam'))")
    app.wait_view('steam', 10)
    app.until("document.querySelector('[data-sl=title]').textContent === 'Steaming'", 15)


def test_sleep_and_wake(app):
    app.open()
    app.menu('[data-sleep]', 1500)
    assert app.js("!document.getElementById('sleep').hidden")
    app.click('#sleep', 1500)
    assert app.js("document.getElementById('sleep').hidden")


def test_header_sleep_button_sleeps_and_locks_while_running(app):
    app.open()
    app.until("document.querySelector('[data-id=sleep]') && !document.querySelector('[data-id=sleep]').disabled")
    # steam running: Sleep is locked and does nothing
    app.js("import('/js/store.js').then((s) => { s.state.running = 'steam'; s.emit(); })")
    app.until("document.querySelector('[data-id=sleep]').disabled")
    app.js("import('/js/store.js').then((s) => { s.state.running = null; s.emit(); })")
    app.until("!document.querySelector('[data-id=sleep]').disabled")
    app.click('[data-id=sleep]', 1500)
    assert app.js("!document.getElementById('sleep').hidden")
    app.click('#sleep', 1500)
    assert app.js("document.getElementById('sleep').hidden")


def test_status_chips_are_icons_coloured_by_status(app):
    app.open()
    assert app.js("[...document.querySelectorAll('.chip')].every((c) => c.querySelector('.ci svg') && !c.querySelector('.dot'))")
    assert app.js("document.querySelector('[data-chip=scale]').getAttribute('aria-label')") == 'Scale'


def test_demo_group_head_button_starts_a_shot_on_brew(app):
    app.open()
    app.click('[data-bean]', 1200)
    app.js("import('/js/store.js').then((s) => s.set({ view: 'brew' }))")
    app.wait(300)
    app.menu('[data-demo-ghc]', 3000)
    assert app.state('state.shot') is not None or app.view() == 'taste'


def test_steam_heater_switch(app):
    app.open()
    app.js("import('/js/ui/overlays.js').then((o) => o.openSheet('steam'))"); app.wait(400)
    assert app.js("!!document.querySelector('[data-step=targetTemperature]')"), 'the temperature shows while the heater is on'
    assert not app.js("!!document.querySelector('[data-heater]')"), 'the switch lives in Settings, not here'
    app.click('[data-x]', 300)
    app.js("import('/js/ui/overlays.js').then((o) => o.openSheet('settings', { tab: 'machine', sec: 'STEAM' }))"); app.wait(500)
    assert not app.js("document.querySelector('[data-id=steam]').classList.contains('off')")
    app.click('[data-steamheater]', 700)
    assert app.state('state.workflow.steamSettings.targetTemperature') == 0
    app.snap('steam-heater-off')
    assert 'disabled' in app.js("document.querySelector('.scontent').textContent")
    assert app.js("document.querySelector('[data-id=steam]').classList.contains('off')"), 'the Steam button looks disabled'
    app.click('[data-x]', 400)
    app.click('[data-id=steam]', 600)
    assert 'Settings → Machine → Steam' in app.toast()
    assert app.state('state.machine.state') != 'steam'
    app.js("import('/js/ui/overlays.js').then((o) => o.openSheet('steam'))"); app.wait(400)
    assert 'Steam heater is off' in app.js("document.getElementById('sheet').textContent")
    app.click('[data-x]', 300)
    app.js("import('/js/ui/overlays.js').then((o) => o.openSheet('settings', { tab: 'machine', sec: 'STEAM' }))"); app.wait(500)
    app.click('[data-steamheater]', 700)
    assert app.state('state.workflow.steamSettings.targetTemperature') >= 135
    assert not app.js("document.querySelector('[data-id=steam]').classList.contains('off')")


def test_firmware_check_and_units(app):
    app.open()
    app.js("import('/js/ui/overlays.js').then((o) => o.openSheet('settings', { tab: 'machine', sec: 'FIRMWARE' }))"); app.wait(500)
    app.click('[data-fwcheck]', 800)
    assert 'Decaid' in app.js("document.querySelector('.scontent').textContent")
    app.js("import('/js/ui/overlays.js').then((o) => o.openSheet('settings', { tab: 'app', sec: 'DISPLAY' }))"); app.wait(500)
    c = app.js("document.querySelector('[data-chip=group] .v').textContent")
    assert c.endswith('°') and float(c[:-1]) < 100
    app.click('[data-seg=tempUnit][data-v=F]', 500)
    f = app.js("document.querySelector('[data-chip=group] .v').textContent")
    assert abs(float(f[:-1]) - (float(c[:-1]) * 1.8 + 32)) < 8, (c, f)
    app.click('[data-seg=tempUnit][data-v=C]', 300)


def test_screen_saver_modes(app):
    app.open()
    app.js("import('/js/store.js').then((s) => s.savePrefs({ saver: 'paintings' }))")
    app.menu('[data-sleep]', 1500)
    assert app.js("!document.getElementById('sleep').hidden")
    assert app.js("document.querySelectorAll('#sleep .saverimgs img').length") == 2
    assert app.js("!!document.querySelector('#sleep .saverclock')")
    app.click('#sleep', 1500)
    assert app.js("document.getElementById('sleep').hidden")
    app.js("import('/js/store.js').then((s) => s.savePrefs({ saver: 'clock' }))")
    app.menu('[data-sleep]', 1500)
    assert app.js("!!document.querySelector('#sleep .bigclock')")
    app.click('#sleep', 1500)
    app.js("import('/js/store.js').then((s) => s.savePrefs({ saver: 'off' }))")
    app.menu('[data-sleep]', 1500)
    assert 'Sleeping' in app.js("document.getElementById('sleep').textContent")
    app.click('#sleep', 1500)
    app.js("import('/js/store.js').then((s) => s.savePrefs({ saver: 'paintings' }))")


def test_firmware_check_other_answers(app):
    app.open()
    app.js("""import('/js/api.js').then((a) => { a.api.checkFirmware = async () => ({ status: 'incomplete' }); a.api.firmware = async () => ({ updateAvailable: false }); })""")
    app.js("import('/js/ui/overlays.js').then((o) => o.openSheet('settings', { tab: 'machine', sec: 'FIRMWARE' }))"); app.wait(500)
    app.click('[data-fwcheck]', 800)
    assert 'No newer firmware' in app.js("document.querySelector('.scontent').textContent")
    app.js("""import('/js/api.js').then((a) => { a.api.checkFirmware = async () => ({ status: 'none_published' }); })""")
    app.click('[data-fwcheck]', 800)
    assert 'No firmware has been published' in app.js("document.querySelector('.scontent').textContent")
    app.js("""import('/js/api.js').then((a) => { a.api.checkFirmware = async () => { throw new Error('offline'); }; })""")
    app.click('[data-fwcheck]', 800)
    assert 'Could not check: offline' in app.js("document.querySelector('.scontent').textContent")
    app.js("""import('/js/api.js').then((a) => { a.api.checkFirmware = async () => ({ status: 'failed' }); a.api.firmware = async () => { throw new Error('x'); }; })""")
    app.click('[data-fwcheck]', 800)
    assert 'Try again later' in app.js("document.querySelector('.scontent').textContent")


def test_tablet_start_that_the_machine_ignores_explains_why(app):
    app.open()
    app.js("import('/js/api.js').then((a) => { a.api.requestState = async () => ({}); })")
    app.js("import('/js/controller.js').then((c) => c.actions.toggle('flush'))")
    app.until("document.getElementById('toast').textContent.includes('group head')", 5)
    app.js("import('/js/store.js').then((s) => { s.state.ghc = false; })")
    app.js("import('/js/controller.js').then((c) => c.actions.toggle('water'))")
    app.until("document.getElementById('toast').textContent.includes('did not start hot water')", 5)


def test_screen_saver_theme_picker_lists_the_themes_that_have_images(app):
    app.open()
    app.js("import('/js/ui/overlays.js').then((o) => o.openSheet('settings', { tab: 'app', sec: 'DISPLAY' }))"); app.wait(800)
    assert app.js("[...document.querySelectorAll('[data-seg=saverTheme]')].map((b) => b.textContent)") == ['Van Gogh', 'Ukiyo-e', 'Art Deco']
    app.snap('saver-themes')
    app.click('[data-seg=saverTheme][data-v=deco]', 400)
    app.click('[data-x]', 400)
    app.menu('[data-sleep]', 1500)
    assert '/deco/' in app.js("document.querySelector('#sleep .saverimgs img.on').src")
    app.click('#sleep', 1500)
    app.js("import('/js/store.js').then((s) => s.savePrefs({ saverTheme: 'vangogh' }))")


def set_battery(app, pct, charging):
    app.js(f"navigator.getBattery = () => Promise.resolve({{ level: {pct} / 100, charging: {str(charging).lower()} }})")
    app.js("import('/js/ui/header.js').then((h) => h.refreshBattery())")


def batt(app):
    return app.js("document.querySelector('#topbar [data-batt]').textContent + '|' + document.querySelector('#topbar [data-batt]').className + '|' + !!document.querySelector('#topbar [data-batt] svg + b + svg')")


def test_tablet_battery_in_top_bar(app):
    app.open()
    for pct, cls, bolt in ((52, '', False), (25, 'mid', True), (8, 'low', False)):
        set_battery(app, pct, bolt)
        app.page.wait_for_function(f"document.querySelector('#topbar [data-batt]').textContent === '{pct}%' && !document.querySelector('#topbar [data-batt]').hidden")
        text, klass, has_bolt = batt(app).split('|')
        assert klass == 'batt mono ' + cls
        assert has_bolt == str(bolt).lower()


def test_tablet_battery_falls_back_to_decaid(app):
    app.open()
    app.js("navigator.getBattery = undefined")
    app.js("import('/js/api.js').then((a) => a.api.setSettings({ batteryPercent: 7, usbChargerOn: true }))")
    app.js("import('/js/ui/header.js').then((h) => h.refreshBattery())")
    app.page.wait_for_function("document.querySelector('#topbar [data-batt]').textContent === '7%'")
    assert app.js("document.querySelector('#topbar [data-batt]').classList.contains('low')")


def test_hot_water_by_time_saves_seconds_and_keeps_volume_as_backstop(app):
    app.open()
    app.double('[data-id=water]', 500)
    assert app.sheet_open()
    app.click('#sheet [data-watermode=time]', 150)
    assert 'Time' in app.page.locator('#sheet .grid3 .label').nth(1).inner_text()
    app.click('#sheet [data-preset="85,12"]', 150)
    assert 'in 12 s' in app.js("document.getElementById('sheet').textContent")
    app.page.locator('#sheet .btn.primary').last.click()
    app.until("state.workflow.hotWaterData.duration === 12", 5)
    assert app.state('state.workflow.hotWaterData.volume') == 500
    assert app.state("import('/js/store.js').then((s) => s.prefs.waterMode)") == 'time'
    # reopening shows time mode; switching back restores the saved volume and a time backstop longer than the pour
    app.double('[data-id=water]', 500)
    assert 'on' in app.js("document.querySelector('#sheet [data-watermode=time]').className")
    app.click('#sheet [data-watermode=volume]', 150)
    app.page.locator('#sheet .btn.primary').last.click()
    app.until("state.workflow.hotWaterData.volume < 500", 5)
    assert app.state('state.workflow.hotWaterData.duration') > 10 / 4  # longer than the pour itself
