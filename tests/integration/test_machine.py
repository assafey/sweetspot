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


def test_sleep_and_wake(app):
    app.open()
    app.menu('[data-sleep]', 1500)
    assert app.js("!document.getElementById('sleep').hidden")
    app.click('#sleep', 1500)
    assert app.js("document.getElementById('sleep').hidden")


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


def test_tablet_battery_in_top_bar(app):
    app.open()
    app.page.wait_for_function("document.querySelector('#topbar [data-batt]') && !document.querySelector('#topbar [data-batt]').hidden")
    assert '52%' in app.js("document.querySelector('#topbar [data-batt]').textContent")
    assert app.js("document.querySelector('#topbar [data-batt]').className") == 'batt mono '
    for pct, cls in ((25, 'mid'), (8, 'low')):
        app.js(f"import('/js/api.js').then((a) => a.api.setSettings({{ batteryPercent: {pct}, usbChargerOn: true }}))")
        app.js("import('/js/ui/header.js').then((h) => h.refreshBattery())")
        app.page.wait_for_function(f"document.querySelector('#topbar [data-batt]').classList.contains('{cls}')")
        assert f'{pct}%' in app.js("document.querySelector('#topbar [data-batt]').textContent")


def test_flush_temperature_is_set_and_saved(app):
    app.open()
    app.double('[data-id=flush]', 500)
    assert app.sheet_open()
    assert 'Temperature' in app.js("document.querySelector('#sheet').textContent")
    app.page.locator('#sheet [data-step=targetTemperature][data-dir="1"]').click()
    app.page.locator('#sheet [data-step=targetTemperature][data-dir="1"]').click()
    app.page.locator('#sheet .btn.primary').last.click()
    app.until("state.workflow.rinseData.targetTemperature === 92")


def test_steam_is_stopped_by_the_app_at_the_set_time(app):
    # the demo machine stops exactly on time, so make the app's limit shorter than the machine's
    app.open()
    app.js("""import('/js/api.js').then((a) => { window.__asked = []; const r = a.api.requestState;
      a.api.requestState = (s) => { window.__asked.push(s); return r(s); }; })""")
    app.js("import('/js/store.js').then((s) => { s.state.workflow.steamSettings.duration = 1; })")
    app.js("import('/js/api.js').then((a) => a.api.requestState('steam'))")
    for _ in range(80):
        if app.js("window.__asked.includes('idle')"):
            break
        app.wait(100)
    assert app.js("window.__asked.filter((s) => s === 'idle').length") == 1


def test_tablet_battery_falls_back_to_the_browser(app):
    app.open()
    app.js("import('/js/api.js').then((a) => { a.api.getSettings = () => Promise.resolve({}); navigator.getBattery = () => Promise.resolve({ level: 0.07, charging: true }); })")
    app.js("import('/js/ui/header.js').then((h) => h.refreshBattery())")
    app.page.wait_for_function("document.querySelector('#topbar [data-batt]').textContent.includes('7%') && !document.querySelector('#topbar [data-batt]').hidden")
    assert app.js("document.querySelector('#topbar [data-batt]').classList.contains('low')")
