"""Shot history: browse, compare, upload, share (plugin install, code, errors), delete."""


def open_history(app):
    app.mod('ui/history.js', 'm.openHistory()')
    app.wait(900)


def test_history_compare_and_search(app):
    app.open()
    open_history(app)
    assert app.page.locator('.hitem').count() >= 1
    assert app.page.locator('[data-h=upload]').count() == 0, 'no Visualizer UI when it is not connected'
    app.click('[data-h=compare]', 200)
    app.page.locator('.hitem').last.click(); app.wait(500)
    app.click('[data-h=compare]', 300)            # stop comparing
    app.page.fill('.search', 'nothing-matches')
    app.wait(900)
    assert app.page.locator('.hitem').count() == 0
    app.click('[data-h=close]', 300)
    assert app.view() == 'setup'


def test_upload_then_share_installs_the_plugin_and_shows_a_code(app):
    app.open()
    app.connect_visualizer()
    open_history(app)
    app.click('[data-h=upload]', 1200)
    assert 'On Visualizer' in app.js("document.querySelector('.hdetail').textContent")
    app.hold(app.page.locator('.hitem').first)
    assert app.js("[...document.querySelectorAll('.pmenu button')].map((b) => b.textContent)") == ['Share', 'Delete']
    app.click('[data-h=share]', 2500)
    code = app.js("[...document.querySelectorAll('.sharecode span')].map((s) => s.textContent).join('')")
    assert len(code) == 4 and code.isalpha()
    app.snap('share-code')
    app.click('#sheet [data-x]', 200)


def test_share_uploads_first_when_needed(app):
    app.open()
    app.connect_visualizer()
    open_history(app)
    app.hold(app.page.locator('.hitem').last)
    app.click('[data-h=share]', 3000)
    assert app.page.locator('.sharecode span').count() == 4
    app.click('#sheet [data-x]', 300)
    assert app.page.locator('.hitem .vis').count() >= 1


def test_share_when_decaid_refuses_the_plugin_install(app):
    app.open()
    app.connect_visualizer()
    app.js("import('/js/api.js').then((a) => { a.api.installPluginRelease = async () => { const e = new Error('Protected mode is on'); e.status = 401; throw e; }; })")
    open_history(app)
    app.hold(app.page.locator('.hitem').first)
    app.click('[data-h=share]', 2500)
    app.wait_text('Install it once from Decaid')
    app.js("import('/js/api.js').then((a) => { a.api.installPluginRelease = async () => ({}); })")
    app.click('[data-share-retry]', 2500)
    assert app.page.locator('.sharecode span').count() == 4


def test_share_when_visualizer_has_no_code(app):
    app.open()
    app.connect_visualizer()
    app.js("import('/js/api.js').then((a) => { const call = a.api.pluginCall; a.api.pluginCall = async (id, ep, b) => ep === 'share' ? { error: 'Visualizer answered HTTP 404' } : call(id, ep, b); })")
    open_history(app)
    app.hold(app.page.locator('.hitem').first)
    app.click('[data-h=share]', 3000)
    app.wait_text('Visualizer answered HTTP 404')


def test_share_asks_to_sign_in_again_when_the_plugin_has_no_login(app):
    app.open()
    app.connect_visualizer()
    app.js("import('/js/api.js').then((a) => { const get = a.api.pluginSettings; a.api.pluginSettings = async (id) => id === 'sweetspot-visualizer.reaplugin' ? { Password: { isSet: false } } : get(id); })")
    open_history(app)
    app.hold(app.page.locator('.hitem').first)
    app.click('[data-h=share]', 3000)
    app.wait_text('Sharing signs in to Visualizer')
    assert app.page.locator('.sharecode span').count() == 0


def test_share_updates_an_old_share_plugin_that_has_no_login_settings(app):
    app.open()
    app.connect_visualizer()
    # the 0.1 plugin: installed, but its manifest has no Username/Password settings
    app.js("import('/js/api.js').then(async (a) => { await a.api.installPluginRelease('x/y', 'z'); window.__installs = 0; const list = a.api.listPlugins, inst = a.api.installPluginRelease; a.api.installPluginRelease = (...r) => { window.__installs++; return inst(...r); }; a.api.listPlugins = async () => (await list()).map((p) => window.__installs ? p : { ...p, settings: undefined }); })")
    app.wait(1200)
    open_history(app)
    app.hold(app.page.locator('.hitem').first)
    app.click('[data-h=share]', 3500)
    assert app.js('window.__installs') == 1
    assert app.page.locator('.sharecode span').count() == 4


def test_upload_failure_is_reported(app):
    app.open()
    app.connect_visualizer()
    app.js("import('/js/api.js').then((a) => { a.api.pluginCall = async () => { throw new Error('Visualizer upload failed'); }; })")
    open_history(app)
    app.click('[data-h=upload]', 800)
    assert 'Could not upload' in app.toast()


def test_delete_from_the_hold_menu(app):
    app.open()
    open_history(app)
    n = app.page.locator('.hitem').count()
    app.hold(app.page.locator('.hitem').first)
    assert app.js("[...document.querySelectorAll('.pmenu button')].map((b) => b.textContent)") == ['Delete']
    app.click('[data-h=del]', 200)
    app.click('[data-h=delyes]', 900)
    assert app.page.locator('.hitem').count() == n - 1
    if n > 1:
        app.hold(app.page.locator('.hitem').first)
        app.click('[data-h=scrim]', 200)
        assert app.page.locator('.pmenu').count() == 0
    else:
        app.wait_text('No shots yet')


def test_brew_screen_shows_grinder_rpm(app):
    app.open()
    app.click('[data-bean]', 800)
    app.click('[data-open=grindDial]', 400)
    app.click('[data-rpm="50"]', 200)
    app.click('[data-dial-done]', 600)
    app.state('(state.view = "brew", 1)')
    app.page.evaluate("import('/js/store.js').then(s => s.emit())")
    app.wait_view('brew')
    assert '1250' in app.page.locator('.side .kv [data-rpm]').inner_text()
    app.snap('brew-rpm')


def test_history_shows_grinder_rpm_and_target_yield(app):
    app.open()
    app.click('[data-bean]', 800)                  # first coffee
    app.click('[data-open=grindDial]', 400)
    app.click('[data-rpm="50"]', 200)             # unset starts from 1200, so 1250
    app.click('[data-dial-done]', 600)
    app.shot_to_taste()
    app.click('[data-act=save]', 1200)
    app.mod('ui/history.js', 'm.openHistory()')
    app.wait(900)
    assert '1250' in app.page.locator('.hitem .schips').first.inner_text()
    setup = app.page.locator('.hsetup').inner_text()
    assert 'Rpm' in setup and '1250' in setup
    assert 'Target yield' in setup and 'Actual yield' in setup and 'Dose' in setup


def test_history_setup_shows_what_changed_since_the_last_shot_of_the_coffee(app):
    app.open()
    app.js("""(async () => {
      const a = (await import('/js/api.js')).api;
      const base = (await a.listShots('limit=5')).items[0], full = await a.getShot(base.id);
      const mk = (id, grind, rpm, hours) => { const s = structuredClone(full); s.id = id;
        s.timestamp = new Date(Date.now() - hours * 3600e3).toISOString();
        s.workflow.context = { ...s.workflow.context, coffeeName: 'Test coffee', grinderSetting: grind, targetDoseWeight: 18, targetYield: 40 };
        s.annotations = { ...(s.annotations || {}), espressoNotes: 'Sweet and clean', extras: { sweetspot: { rpm } } }; return s; };
      const items = [mk('n1', '1.4', 900, 1), mk('n0', '1.6', 900, 30)];
      a.listShots = async () => ({ items, total: 2 });
      a.getShot = async (id) => items.find((x) => x.id === id);
    })()""")
    app.mod('ui/history.js', 'm.openHistory()')
    app.until("document.querySelectorAll('.hitem').length === 2 && !!document.querySelector('.hsetup')")
    setup = app.page.locator('.hsetup').inner_text()
    assert 'was 1.6' in setup and 'same' in setup           # grind changed, rpm did not
    assert app.page.locator('.hsetup .scell.chg').count() >= 1
    assert app.page.locator('.hitem').first.locator('.schip.chg').count() == 1   # only the grind chip of the newest shot
    assert app.page.locator('.hitem').last.locator('.schip.chg').count() == 0    # nothing earlier to compare with
    assert 'Sweet and clean' in app.page.locator('.hnotes').inner_text()
    assert app.page.locator('.hprof').inner_text().strip() != ''
    app.snap('history-setup')


def test_grinder_rpm_is_kept_when_the_shot_is_saved_without_rating(app):
    # Regression: the rpm was only written with a rating, so "Save without rating" lost it
    app.open()
    app.click('[data-bean]', 800)
    app.click('[data-open=grindDial]', 400)
    app.click('[data-rpm="50"]', 200)
    app.click('[data-dial-done]', 600)
    app.shot_to_taste()
    app.click('[data-act=skip]', 1500)
    app.mod('ui/history.js', 'm.openHistory()')
    app.until("!!document.querySelector('.hitem .schips')")
    assert '1250' in app.page.locator('.hitem .schips').first.inner_text()
    assert '1250' in app.page.locator('.hsetup').inner_text()


def test_history_fix_grind_rpm_and_dose_of_a_shot(app):
    app.open()
    open_history(app)
    g0 = app.js("document.querySelector('[data-h-fix=grind] .mono').textContent.trim()")
    # grind: the same window as on Brew setup, with the grinder speed in it (a shot with no rpm starts empty)
    app.click('[data-h-fix=grind]', 500)
    assert app.js("document.querySelector('#sheet h2').textContent") == 'Grind'
    app.click('[data-nudge-d="0.1"]', 100)
    app.click('[data-rpm="50"]', 100)
    app.click('[data-dial-done]', 800)
    assert app.page.locator('#sheet:not([hidden])').count() == 0
    assert app.js("document.querySelector('[data-h-fix=grind] .mono').textContent.trim()") == '%.1f' % (float(g0) + 0.1)
    assert '1250' in app.page.locator('.hsetup').inner_text()
    app.click('[data-h-fix=dose]', 500)
    assert app.js("document.querySelector('#sheet h2').textContent") == 'Dose'
    app.click('[data-nudge-d="0.1"]', 100)
    app.click('[data-dial-done]', 800)
    assert '18.1' in app.page.locator('[data-h-fix=dose]').inner_text()
    # it is stored on the shot, and the list shows it
    sid = app.js("import('/js/api.js').then(async (a) => (await a.api.listShots('limit=1')).items[0].id)")
    shot = app.js("(id) => import('/js/api.js').then((a) => a.api.getShot(id))", sid)
    assert shot['workflow']['context']['targetDoseWeight'] == 18.1
    assert shot['annotations']['extras']['sweetspot']['rpm'] == 1250
    assert '18.1' in app.page.locator('.hitem .schips').first.inner_text()
    app.snap('history-fix-setup')
    # Cancel changes nothing
    app.click('[data-h-fix=dose]', 500)
    app.click('[data-nudge-d="0.1"]', 100)
    app.click('#sheet [data-x]', 400)
    assert '18.1' in app.page.locator('[data-h-fix=dose]').inner_text()


def test_fixing_the_last_shot_changes_the_grind_advice(app):
    app.open()
    app.click(".pcard:has(.last b)", 400)
    app.until("state.lastInfo && state.lastInfo.metrics")
    app.settle()
    m = app.state('state.lastInfo.metrics')
    app.js("""(m) => import('/js/store.js').then((s) => { s.state.lastInfo = { ...s.state.lastInfo, metrics: m }; s.emit(); })""",
           {**m, 'time': 21, 'pause': 0, 'peak': 6, 'preinfusion': 8, 'firstDrops': 10, 'yield': 36})
    app.settle()
    old = float(app.state('state.lastByBean[state.selectedBeanId].workflow.context.grinderSetting'))
    assert 'Recommended' in app.js("(document.querySelector('.grindadv') || {}).textContent || ''")
    # the grind of that shot was written down wrong: fixing it moves the form and the advice with it
    app.js("""() => import('/js/controller.js').then(async (c) => { const s = await (await import('/js/api.js')).api.getShot((await import('/js/store.js')).state.lastByBean[(await import('/js/store.js')).state.selectedBeanId].id); await c.fixShotSetup(s, { grind: %s }); })""" % (old + 0.5))
    app.settle()
    assert float(app.state('state.workflow.context.grinderSetting')) == round(old + 0.5, 1)
    text = app.js("(document.querySelector('.grindadv') || {}).textContent || ''")
    assert 'Recommended' in text, text
    assert float(text.split('Recommended ')[1].split(' ')[0]) < old + 0.5   # finer than the fixed grind


def test_history_chart_full_screen_fits(app):
    """Full screen: the whole chart (axis 0 and time labels) stays inside the screen."""
    app.open()
    open_history(app)
    app.click('[data-h=chart]')
    app.settle()
    box = app.js("(() => { const r = document.querySelector('[data-h=chart] svg').getBoundingClientRect(); return [r.top, r.bottom, innerHeight]; })()")
    assert box[1] <= box[2] + 1 and box[0] >= 70, box
    assert app.js("document.querySelector('[data-h=chart] svg').textContent.includes('0s')")


def test_history_run_simulation(app):
    """Run simulation: replays the shot in full screen; Pause holds it, dragging moves the line, Back stops."""
    app.open()
    open_history(app)
    assert not app.js("!!document.querySelector('[data-h=sim]')")  # no button on the card
    app.click('[data-h=chart]')  # full screen first
    assert not app.js("!!document.querySelector('.simbar')")
    app.click('.chartfs-sim')
    app.until("!!document.querySelector('.simbar')")
    assert app.js("document.querySelector('[data-h=chart]').classList.contains('chartfs')")
    app.until("document.querySelector('[data-h=chart]')._sim.t > 0.3")
    assert 'Pause' in app.js("document.querySelector('.simplay').textContent")
    # the values follow the line
    assert app.js("/Pressure\\s+[\\d.]+ bar/.test(document.querySelector('[data-h=chart] svg').textContent)")
    app.click('.simplay')
    app.until("!document.querySelector('[data-h=chart]')._sim.playing")
    assert 'Play' in app.js("document.querySelector('.simplay').textContent")
    # drag the line to the middle of the chart, then near the start
    box = app.js("(() => { const r = document.querySelector('[data-h=chart] svg').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()")
    y = box[1] + box[3] / 2
    app.page.mouse.click(box[0] + box[2] * 0.5, y)
    t_mid = app.js("document.querySelector('[data-h=chart]')._sim.t")
    assert 5 < t_mid <= app.js("document.querySelector('[data-h=chart]')._sim.total")
    assert not app.js("document.querySelector('[data-h=chart]')._sim.playing")
    app.page.mouse.click(box[0] + box[2] * 0.02, y)
    assert app.js("document.querySelector('[data-h=chart]')._sim.t") < t_mid
    assert app.js("!!document.querySelector('.simpill')")
    app.click('.chartfs-back', 400)
    assert app.js("!document.querySelector('.simbar') && !document.querySelector('[data-h=chart]')._sim")


def test_history_simulation_shows_dashed_shot(app):
    """A dashed previous shot is drawn behind the replay and named at the top."""
    app.open()
    open_history(app)
    app.js("""(async () => {
      const { startSim } = await import('/js/ui/chart.js');
      const host = document.querySelector('[data-h=chart]');
      const ghost = host._args.series.map((s) => ({ ...s, pressure: s.pressure * 0.9 }));
      startSim(host, { ghost, ghostLabel: 'previous shot<br>Dec 30' });
    })()""")
    app.until("!!document.querySelector('.simghost')")
    assert app.js("document.querySelector('[data-h=chart] svg').innerHTML.includes('stroke-dasharray=\"6 5\"')")
    assert 'previous shot' in app.js("document.querySelector('.simghost').textContent")


def test_history_simulation_drag_while_playing(app):
    """Dragging the line while it plays: it follows the finger and plays on from there."""
    app.open()
    open_history(app)
    assert not app.js("!!document.querySelector('[data-h=sim]')")  # no button on the card
    app.click('[data-h=chart]')  # full screen first
    assert not app.js("!!document.querySelector('.simbar')")
    app.click('.chartfs-sim')
    app.until("document.querySelector('[data-h=chart]')._sim.t > 0.3")
    box = app.js("(() => { const r = document.querySelector('[data-h=chart] svg').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()")
    y = box[1] + box[3] / 2
    app.page.mouse.move(box[0] + box[2] * 0.2, y)
    app.page.mouse.down()
    app.page.mouse.move(box[0] + box[2] * 0.4, y)
    assert not app.js("document.querySelector('[data-h=chart]')._sim.playing")  # held: the line stays under the finger
    t_held = app.js("document.querySelector('[data-h=chart]')._sim.t")
    app.page.mouse.up()
    assert app.js("document.querySelector('[data-h=chart]')._sim.playing")  # let go: plays on
    app.until(f"document.querySelector('[data-h=chart]')._sim.t > {t_held} + 0.3 || !document.querySelector('[data-h=chart]')._sim.playing")
