"""The shot loop on the demo machine: coffee → brew setup → brew → taste → next."""
import pytest


def test_opens_on_coffee_selection(app):
    app.open()
    assert app.view() == 'setup'
    assert app.page.locator('[data-bean]').count() >= 2
    app.snap('coffee')


def test_full_shot_save_with_rating(app):
    app.open()
    app.click('[data-bean]', 1200)
    app.snap('brew-setup')
    app.shot_to_taste()
    app.snap('taste')
    app.click('[data-rate="4"]')
    assert app.state('state.taste.rating') == 4
    app.click('[data-act=save]', 600)
    assert app.view() == 'setup'


def pick_first(app):
    app.click('[data-bean]', 1200)


def test_taste_save_without_rating_and_use_the_hint(app):
    app.open()
    pick_first(app)
    app.shot_to_taste()
    hint = app.page.locator('.tip button')
    if hint.count():
        hint.first.click(); app.wait(300)
    app.js("(() => { const n = document.querySelector('[data-in=notes]'); n.value = 'bright'; n.dispatchEvent(new Event('input', { bubbles: true })); })()")
    app.click('[data-act=skip]', 600)
    assert app.view() == 'setup'
    assert 'without rating' in app.toast()


def test_taste_upload_when_visualizer_does_not_upload_by_itself(app):
    app.open()
    app.connect_visualizer(auto=False)
    pick_first(app)
    app.shot_to_taste()
    assert 'uploads to Visualizer' not in app.js("document.querySelector('[data-act=save]').textContent")
    app.click('[data-act=upload]', 1500)
    assert app.page.get_by_text('Uploaded').count() >= 1
    app.click('[data-act=save]', 600)


def wait_toast(app, text, secs=8):
    for _ in range(secs * 10):
        if text in (app.toast() or ''):
            return True
        app.wait(100)
    return False


@pytest.mark.parametrize('button', ['save', 'skip'])
def test_auto_upload_uploads_with_either_save_and_shows_no_label(app, button):
    app.open()
    app.connect_visualizer(auto=True)
    pick_first(app)
    app.shot_to_taste()
    labels = app.js("[...document.querySelectorAll('[data-act=save], [data-act=skip]')].map((b) => b.textContent.replace(/ \\d+ s$/, '')).join(' | ')")
    assert labels == 'Save with rating | Save without rating'
    assert app.page.locator('[data-act=upload]').count() == 0
    app.click(f'[data-act={button}]')
    assert app.view() == 'setup'
    assert wait_toast(app, 'Uploaded to Visualizer'), app.toast()


def test_skip_the_taste_screen_setting(app):
    app.open()
    app.state("(prefs.skipTaste = true)")
    pick_first(app)
    app.start_shot()
    app.wait_view('brew', 10)
    for _ in range(120):
        if app.state('state.shot') is None and app.view() == 'setup':
            break
        app.wait(500)
    assert app.view() == 'setup'
    app.state("(prefs.skipTaste = false)")


def test_never_longer_than_stops_the_shot(app):
    app.open()
    app.js("""(async () => { const s = await import('/js/store.js'); const m = await import('/js/maxtime.js');
        await m.setMaxTime(s.state.workflow.profile.title, 1); })()""")
    pick_first(app)
    app.start_shot()
    app.wait_view('taste', 40)
    assert app.state('state.lastShot.metrics.time') < 12


def test_a_shot_started_away_from_brew_is_stopped(app):
    app.open()
    app.js("import('/js/api.js').then((a) => a.api.requestState('espresso'))")
    app.wait(2500)
    assert app.view() == 'setup'
    assert 'Shot stopped' in app.toast()
    app.wait(2000)  # the app looks for a stub shot to clean up 4 s after the stop


def test_group_head_start_on_brew_setup_goes_to_brew_and_brews(app):
    app.open()
    pick_first(app)
    assert app.view() == 'setup'
    app.until("state.machine.groupTemp >= prefs.minGroupTemp", 30)
    app.js("import('/js/api.js').then((a) => a.api.requestState('espresso'))")
    app.wait_view('brew', 10)
    app.until("!!state.shot", 5)
    app.wait_view('taste', 40)
    assert 'Shot stopped' not in app.toast()


def test_brew_setup_controls_set_the_recipe(app):
    app.open()
    pick_first(app)
    grind = app.state('state.workflow.context.grinderSetting')
    app.click('[data-nudge=grind][data-dir="1"]', 200)
    app.click('[data-nudge=dose][data-dir="-1"]', 200)
    app.click('[data-nudge=yield][data-dir="1"]', 600)
    assert app.state('state.workflow.context.grinderSetting') != grind
    # the grind drum: drag, chips, done
    app.click('[data-open=grindDial]', 400)
    box = app.page.locator('[data-dial]').bounding_box()
    app.page.mouse.move(box['x'] + 100, box['y'] + 200); app.page.mouse.down()
    app.page.mouse.move(box['x'] + 100, box['y'] + 330, steps=8); app.page.mouse.up(); app.wait(300)
    app.click('[data-dial-done]', 600)
    app.click('[data-open=yieldDrum]', 400)
    app.page.locator('#sheet [data-set-v]').first.click(); app.wait(200)
    app.click('[data-dial-done]', 600)
    app.click('[data-act=continue]', 500)
    assert app.view() in ('brew', 'setup')


def test_shot_time_and_yield_start_with_the_flow_not_the_button(app):
    """A real DE1 first heats the water while Decaid tares the scale, then the water flows.
    The shot's time and yield start with the flow, like the scale's own timer
    (it read 18 s while the app said 24.5 s and 0.0 g, with a cup on the scale)."""
    app.open()
    pick_first(app)
    app.js("import('/js/api.js').then(({ api }) => api.putOnScale(152))")  # cup on the scale, not tared
    app.start_shot()
    app.until("state.machine.substate === 'preparingForShot'", 5)
    assert app.state('state.shot.samples.length') == 0, 'nothing is recorded while the water heats'
    app.until("state.shot && state.shot.samples.length > 0", 5)
    first = app.state('state.shot.samples[0]')
    assert first['substate'] in ('preinfusion', 'pouring') and first['t'] < 0.5
    app.wait_view('taste', 30)
    m = app.state('state.lastShot.metrics')
    assert m['yield'] > 25, f"yield {m['yield']} g: the cup was taken off twice"
    # the stored shot, as history shows it, also starts at the flow
    app.until("!!(state.lastShot && state.lastShot.id)", 8)
    stored = app.js("""async () => { const c = await import('/js/controller.js'); const { api } = await import('/js/api.js');
        const { state } = await import('/js/store.js'); const s = c.shotToSeries(await api.getShot(state.lastShot.id));
        return { first: s.samples[0].substate, time: s.metrics.time }; }""")
    assert stored['first'] in ('preinfusion', 'pouring')
    live = app.state('state.lastShot.metrics.time')
    assert abs(stored['time'] * 1 - live * 10) < 6, (stored, live)  # the demo runs 10x faster live


def test_taste_auto_saves_without_rating_after_the_timeout(app):
    app.open()
    app.state("(prefs.autoSaveSecs = 2)")
    pick_first(app)
    app.shot_to_taste()
    assert app.page.locator('[data-live=autosave]').count() == 1
    app.until("state.view !== 'taste'")
    assert app.view() == 'setup'
    assert 'without rating' in app.toast()
    app.state("(prefs.autoSaveSecs = 30)")


def test_taste_touch_restarts_the_auto_save_count(app):
    app.open()
    pick_first(app)
    app.shot_to_taste()
    app.state("(state.taste.deadline = Date.now() + 5000)")
    app.click('[data-rate="4"]', 100)
    assert app.state('state.taste.deadline - Date.now()') > 25000
    assert app.view() == 'taste'


def test_taste_auto_save_can_be_turned_off(app):
    app.open()
    app.state("(prefs.autoSaveTaste = false)")
    pick_first(app)
    app.shot_to_taste()
    assert app.page.locator('[data-live=autosave]').count() == 0
    app.state("(state.taste.deadline = 1)")
    app.wait(600)
    assert app.view() == 'taste'
    app.state("(prefs.autoSaveTaste = true)")


def test_chart_shows_steps_labels_and_goes_full_screen(app):
    app.open()
    app.click('[data-bean]', 1200)
    app.shot_to_taste()
    app.settle()
    assert app.state('state.lastShot.samples.some((x) => x.frame === 1)'), 'samples remember the profile step'
    svg = app.js("document.querySelector('[data-live=chart]').innerHTML")
    assert '#a78bfa' in svg, 'a line where the profile moves to the next step'
    assert '>Pressure<' in svg and '>Temp<' in svg, 'lines are named where they end'
    app.click('[data-live=chart]', 500)
    assert app.js("document.querySelector('[data-live=chart]').classList.contains('chartfs')")
    assert app.js("!!document.querySelector('.chartfs-back')")
    app.snap('chart-full-screen')
    app.click('.chartfs-back', 400)
    assert app.js("!document.querySelector('[data-live=chart]').classList.contains('chartfs')")


def test_steam_clock_stops_when_steam_is_done(app):
    app.open()
    app.js("""(async () => { const m = await import('/js/ui/steamlive.js');
      m.onSteamSnapshot({ state: 'steam', substate: 'pouring', flow: 1.5, steamTemp: 150, pressure: 1.5 }); })()""")
    app.until("state.view === 'steam'")
    app.js("""(async () => { const m = await import('/js/ui/steamlive.js');
      m.onSteamSnapshot({ state: 'steam', substate: 'pouringDone', flow: 0, steamTemp: 150, pressure: 0 }); })()""")
    app.until("!!document.querySelector('[data-sl=clock]') && document.querySelector('[data-sl=title]').textContent.includes('done')")
    # read it all inside the page at once: the screen goes back by itself after 4 s
    r = app.js("""(async () => { const q = () => document.querySelector('[data-sl=clock]');
      const t1 = q().textContent, title = document.querySelector('[data-sl=title]').textContent;
      await new Promise((r) => setTimeout(r, 1200));
      return q() ? [t1, q().textContent, title] : [t1, t1, title]; })()""")
    assert r[0] == r[1]
    assert 'done' in r[2]


def test_brew_timer_stops_at_pouring_done(app):
    app.open()
    app.js("""(async () => { const s = await import('/js/store.js');
      s.state.view = 'brew';
      s.state.shot = { startedAt: Date.now(), flowAt: Date.now(), baseWeight: 0, samples: [
        { t: 1, pressure: 6, flow: 2, temp: 90, weight: 1, substate: 'pouring' },
        { t: 20, pressure: 6, flow: 2, temp: 90, weight: 30, substate: 'pouringDone' },
        { t: 27, pressure: 0, flow: 0, temp: 90, weight: 36, substate: 'pouringDone' } ] };
      s.emit(); })()""")
    app.until("document.querySelector('[data-live=time]')?.textContent.startsWith('20')")


def test_grinder_rpm_steps_by_100_and_is_kept_per_coffee(app):
    app.open()
    pick_first(app)
    assert '–' in app.page.locator('.dial-3 .card .label button').first.inner_text()
    app.click('.dial-3 .card .label button', 400)   # the chip opens the grind sheet
    app.click('[data-rpm="100"]', 200)
    app.click('[data-rpm="100"]', 200)
    app.click('[data-dial-done]', 600)
    assert app.state('Object.values(state.grindRpm)[0]') == 1400
    assert '1400' in app.page.locator('.dial-3 .card .label button').first.inner_text()


def test_brew_setup_layout_fits_the_screen(app):
    # Regression: the favorites card shared the Quick editor's class, stacking the preview
    # below the slots and pushing "Continue to brew" off the bottom.
    app.open()
    app.click('[data-bean]', 1200)
    app.settle()
    box = app.js("""(() => { const r = (s) => document.querySelector(s).getBoundingClientRect();
      const g = r('.favs .quick-grid'), p = r('.favs svg, .favs [style*="dashed"]'), c = r('[data-act="continue"]');
      return { sideBySide: p.left > g.right - 1, bottom: c.bottom }; })()""")
    assert box['sideBySide']
    assert box['bottom'] <= 800
    app.snap('setup-layout')
