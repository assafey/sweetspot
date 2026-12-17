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
    labels = app.js("[...document.querySelectorAll('[data-act=save], [data-act=skip]')].map((b) => b.textContent).join(' | ')")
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
