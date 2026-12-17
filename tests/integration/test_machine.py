"""Header buttons, the live steaming screen, sleep, and the machine's own state."""


def test_header_buttons_run_and_light_up(app):
    app.open(fast=False)  # a flush must still be running when we look
    app.click('[data-id=tare]', 300)
    assert 'tared' in app.toast()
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


def test_screen_saver_theme_picker_only_shows_themes_that_exist(app):
    import pathlib
    jpg = (pathlib.Path(__file__).resolve().parents[2] / 'css/saver/vangogh/saver-1.jpg').read_bytes()
    app.open()
    app.js("import('/js/ui/overlays.js').then((o) => o.openSheet('settings', { tab: 'app', sec: 'DISPLAY' }))"); app.wait(600)
    assert app.js("document.querySelectorAll('[data-seg=saverTheme]').length") == 0, 'one theme: no picker'
    app.page.route('**/css/saver/ukiyoe/saver-*.jpg', lambda r: r.fulfill(status=200, body=jpg, content_type='image/jpeg'))
    app.js("import('/js/saver.js').then((s) => s.probeThemes())"); app.wait(600)
    app.js("import('/js/ui/overlays.js').then((o) => o.openSheet('settings', { tab: 'app', sec: 'DISPLAY' }))"); app.wait(800)
    assert app.js("[...document.querySelectorAll('[data-seg=saverTheme]')].map((b) => b.textContent)") == ['Van Gogh', 'Ukiyo-e']
    app.snap('saver-themes')
    app.click('[data-seg=saverTheme][data-v=ukiyoe]', 400)
    app.click('[data-x]', 400)
    app.menu('[data-sleep]', 1500)
    assert '/ukiyoe/' in app.js("document.querySelector('#sleep .saverimgs img.on').src")
    app.click('#sleep', 1500)
    app.js("import('/js/store.js').then((s) => s.savePrefs({ saverTheme: 'vangogh' }))")
