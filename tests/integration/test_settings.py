"""Settings flows that need more than one click: Visualizer sign-in, Gemini key, maintenance, scales, schedules."""

OPEN = "import('/js/ui/overlays.js').then((o) => o.openSheet('settings', {{ tab: '{tab}', sec: '{sec}' }}))"


def settings(app, tab, sec):
    app.js(OPEN.format(tab=tab, sec=sec))
    app.wait(500)


def test_visualizer_turn_on_and_sign_in(app):
    app.open()
    settings(app, 'app', 'VISUALIZER')
    app.click('[data-vis-on]', 800)
    app.click('[data-go=visLogin]', 400)
    app.page.fill('[data-vu]', 'me@example.com')
    app.page.fill('[data-vp]', 'no')
    app.click('[data-vis-save]', 900)
    assert app.sheet_open(), 'a wrong password keeps the sign-in open'
    app.page.fill('[data-vp]', 'secret-password')
    app.click('[data-vis-save]', 1500)
    assert app.state('state.vis.connected') is True
    app.click('[data-vis-tog=AutoUpload]', 600)
    app.click('[data-vis-len="1"]', 600)
    assert app.state('state.vis.auto') is False


def test_visualizer_sign_in_also_saves_the_login_for_sharing(app):
    # Visualizer gives share codes only to a signed-in session, so the share plugin needs the login too
    app.open()
    app.js("import('/js/api.js').then(async (a) => { await a.api.installPluginRelease('x/y', 'z'); window.__saved = []; const set = a.api.setPluginSettings; a.api.setPluginSettings = (id, p) => { window.__saved.push([id, { ...p }]); return set(id, p); }; })")
    app.wait(1200)
    settings(app, 'app', 'VISUALIZER')
    app.click('[data-vis-on]', 800)
    app.click('[data-go=visLogin]', 400)
    app.page.fill('[data-vu]', 'me@example.com')
    app.page.fill('[data-vp]', 'secret-password')
    app.click('[data-vis-save]', 1500)
    saved = app.js("window.__saved.filter((x) => x[0] === 'sweetspot-visualizer.reaplugin')")
    assert saved and saved[0][1] == {'Username': 'me@example.com', 'Password': 'secret-password'}, saved


def test_gemini_key_add_test_remove(app):
    app.open()
    settings(app, 'app', 'COFFEE READING')
    app.click('[data-go=geminiKey]', 400)
    app.page.fill('#sheet [data-f=key]', 'AIzaTESTKEY0000000000')
    app.click('[data-key-save]', 500)
    assert app.js("localStorage.getItem('sweetspot.geminiKey')") == 'AIzaTESTKEY0000000000'
    settings(app, 'app', 'COFFEE READING')
    app.click('[data-go=geminiTest]', 2500)
    assert app.page.locator('#sheet svg').count() >= 3
    app.click('#sheet [data-go=geminiKey]', 400) if app.page.locator('#sheet [data-go=geminiKey]').count() else None
    app.js("import('/js/ui/overlays.js').then((o) => o.openSheet('geminiKey'))"); app.wait(300)
    app.click('[data-key-remove]', 400)
    assert app.js("localStorage.getItem('sweetspot.geminiKey')") is None


def test_maintenance_start_done_and_transport(app):
    app.open()
    settings(app, 'machine', 'MAINTENANCE')
    app.click('[data-mk=backflush]', 300)
    app.click('[data-mstart]', 800)
    assert 'started' in app.toast()
    app.js("import('/js/api.js').then((a) => a.api.requestState('idle'))"); app.wait(300)
    settings(app, 'machine', 'MAINTENANCE')
    app.click('[data-mdone=filter]', 300)
    app.click('[data-munit=filter]', 300)
    app.click('[data-mev=filter][data-d="1"]', 300)
    app.click('[data-transport]', 300)
    app.click('[data-tstart]', 800)
    assert app.state('state.machine.state') == 'airPurge'


def test_schedules_and_sleep(app):
    app.open()
    settings(app, 'machine', 'SLEEP')
    app.click('[data-sadd]', 800)
    app.page.locator('[data-st][data-d="15"]').first.click(); app.wait(400)
    app.page.locator('[data-sday]').first.click(); app.wait(400)
    app.page.locator('[data-sk][data-d="30"]').first.click(); app.wait(400)
    app.page.locator('[data-sen]').first.click(); app.wait(400)
    app.page.locator('[data-sdel]').last.click(); app.wait(400)
    app.click('[data-msleep]', 500)
    app.click('[data-msleep]', 500)
    app.page.locator('[data-mto]').last.click(); app.wait(300)


def test_scales_search_connect_and_forget(app):
    app.open()
    settings(app, 'machine', 'SCALE')
    app.click('[data-sc-search]', 3500)
    assert app.page.get_by_text('Acaia Lunar').count() >= 1
    app.page.locator('[data-sc-on]').first.click(); app.wait(1200)
    app.page.locator('[data-sc-off]').first.click(); app.wait(1200)
    app.page.locator('[data-sc-forget]').last.click(); app.wait(1200)


def test_machine_settings_errors_are_shown(app):
    app.open()
    app.js("""import('/js/api.js').then((a) => {
        a.api.getPresence = async () => { throw new Error('presence unavailable'); };
        a.api.setCalibration = async () => { const e = new Error('no'); e.status = 403; throw e; };
    })""")
    settings(app, 'machine', 'SLEEP')
    app.wait_text('presence unavailable')
    app.click('[data-mreload]', 600)


def test_battery_and_calibration(app):
    app.open()
    settings(app, 'machine', 'TABLET BATTERY')
    app.page.locator('[data-charge]').last.click(); app.wait(600)
    app.page.locator('.toggle[data-charge]').first.click(); app.wait(600)
    settings(app, 'machine', 'CALIBRATION')
    app.page.locator("[data-dripmode=manual]").click(); app.wait(150)
    app.page.locator('[data-sw="0.1"]').click(); app.wait(500)
    app.page.locator('[data-fc="0.01"]').click(); app.wait(500)
    app.page.locator('[data-pref=tankOffsetMm][data-dir="1"]').click(); app.wait(300)


def test_minimum_water_never_below_200(app):
    app.open()
    settings(app, 'app', 'BREWING')
    for _ in range(8):
        app.page.locator('[data-pref=minTankMl][data-dir="-1"]').click()
    assert app.js("import('/js/store.js').then((s) => s.prefs.minTankMl)") == 200


def test_refill_at_setting(app):
    app.open()
    settings(app, 'machine', 'CALIBRATION')
    app.page.locator('[data-refill="1"]').click()
    app.until("import('/js/api.js').then((a) => a.api.waterLevels()).then((w) => w.refillLevel === 9)")
    for _ in range(4):
        app.page.locator('[data-refill="-1"]').click()
    app.until("import('/js/api.js').then((a) => a.api.waterLevels()).then((w) => w.refillLevel === 5)")


def test_default_preinfusion_goal_setting(app):
    app.open()
    settings(app, 'app', 'BREWING')
    goal = "import('/js/store.js').then((s) => import('/js/goals.js').then((g) => g.goalsFor(s.state.workflow.profile).preinfusion))"
    assert app.js("import('/js/store.js').then((s) => s.prefs.preinfusionGoal)") == 8
    assert app.js(goal) == 8
    app.page.locator('[data-pref=preinfusionGoal][data-dir="1"]').click()
    app.page.locator('[data-pref=preinfusionGoal][data-dir="1"]').click()
    assert app.js("import('/js/store.js').then((s) => s.prefs.preinfusionGoal)") == 10
    assert app.js(goal) == 10
    for _ in range(40):
        app.page.locator('[data-pref=preinfusionGoal][data-dir="-1"]').click()
    assert app.js("import('/js/store.js').then((s) => s.prefs.preinfusionGoal)") == 1
