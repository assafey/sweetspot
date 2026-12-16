"""Coffees: add by hand, by scanning the bag (fake camera + fake Gemini), from a link, by voice text; edit; delete; errors."""

OPEN_ADD = "import('/js/ui/overlays.js').then((o) => o.openSheet('addCoffee'))"


def beans(app):
    return app.state('state.beans.map((b) => b.name)')


def test_add_coffee_by_hand_selects_it(app):
    app.open()
    app.click('[data-act=add-coffee]', 400)
    assert app.sheet_open()
    app.page.fill('[data-f=name]', 'Rwanda Huye')
    app.page.fill('[data-f=roaster]', 'Local')
    app.page.fill('[data-f=roastDate]', '2026-12-10')
    app.page.fill('[data-f=altitude]', '1800-2000')
    app.page.fill('[data-f=variety]', 'Bourbon, Jackson')
    app.page.fill('[data-f=weight]', '250')
    app.click('#sheet [data-save]', 900)
    assert 'Rwanda Huye' in beans(app)
    assert app.state('state.beans.find((b) => b.id === state.selectedBeanId).name') == 'Rwanda Huye'
    assert app.state("state.recipe.kind") == 'new'


def test_add_coffee_needs_a_name(app):
    app.open()
    app.js(OPEN_ADD)
    app.click('#sheet [data-save]', 300)
    assert app.sheet_open()


def test_scan_the_bag_fills_the_form(app):
    app.open()
    app.gemini_key()
    app.js(OPEN_ADD)
    app.click('[data-go-scan]', 1500)
    app.click('[data-snap]', 500)
    app.click('[data-snap]', 500)
    app.click('[data-del="1"]', 300)
    app.snap('scan')
    app.click('[data-read]', 3000)
    assert app.page.input_value('[data-f=name]') == 'Kenya Kiambu'
    assert app.page.input_value('[data-f=roastDate]') == '2026-12-01'
    app.click('#sheet [data-save]', 900)
    assert 'Kenya Kiambu' in beans(app)


def test_scan_without_a_key_asks_for_one(app):
    app.open()
    app.js(OPEN_ADD)
    app.click('[data-go-scan]', 300)
    assert app.js("document.querySelector('#sheet h2').textContent").startswith('Gemini')


def test_read_a_link_keeps_what_was_typed(app):
    app.open()
    app.gemini_key()
    app.js(OPEN_ADD)
    app.page.fill('[data-f=name]', 'My name')
    app.page.fill('[data-link]', 'https://roaster.example/kenya')
    app.click('[data-read-link]', 3000)
    assert app.page.input_value('[data-f=name]') == 'My name'
    assert app.page.input_value('[data-f=roaster]') == 'Test Roasters'
    # the roast date comes from the bag in hand, never from a web page
    assert app.state("document.querySelector('[data-f=roastDate]').closest('label').textContent").find('check') >= 0


def test_read_a_bad_link_says_so(app):
    app.open()
    app.gemini_key()
    app.js(OPEN_ADD)
    app.page.fill('[data-link]', 'not a link')
    app.click('[data-read-link]', 1500)
    app.wait_text('does not look like a web link')


def test_say_it_fills_the_form(app):
    app.open()
    app.gemini_key()
    app.js(OPEN_ADD)
    app.page.fill('[data-say]', 'Kenya Kiambu from Test Roasters, roasted on the first')
    app.click('[data-read-say]', 3000)
    assert app.page.input_value('[data-f=name]') == 'Kenya Kiambu'


def test_gemini_failure_shows_the_reason_and_retry_works(app):
    app.open()
    app.gemini_key()
    app.gemini_fails(400, 'API key not valid')
    app.js(OPEN_ADD)
    app.page.fill('[data-say]', 'something')
    app.click('[data-read-say]', 2500)
    app.wait_text('The Gemini API key is not valid')
    app.click('[data-ai-retry]', 2000)
    app.click('[data-ai-back]', 500)
    assert app.page.locator('[data-say]').count() == 1


def test_cancel_while_reading(app):
    app.open()
    app.gemini_key()
    app.page.unroute('https://generativelanguage.googleapis.com/**')
    app.page.route('https://generativelanguage.googleapis.com/**', lambda r: None)  # never answers
    app.js(OPEN_ADD)
    app.page.fill('[data-link]', 'https://roaster.example/kenya')
    app.click('[data-read-link]', 1200)
    app.click('[data-ai-back]', 400)
    assert app.page.locator('[data-link]').count() == 1


def test_edit_and_delete_a_coffee(app):
    app.open()
    first = app.state('state.beans[0]')
    app.hold(f"[data-bean=\"{first['id']}\"]")
    assert app.sheet_open()
    app.click('#sheet [data-go=editCoffee]', 400)
    app.page.fill('[data-f=name]', 'Renamed coffee')
    app.page.fill('[data-f=roastDate]', '2026-12-05')
    app.click('#sheet [data-save]', 900)
    assert 'Renamed coffee' in beans(app)
    app.js(f"import('/js/ui/overlays.js').then((o) => o.openSheet('deleteCoffee', {{ id: '{first['id']}' }}))")
    app.click('[data-confirm-delete]', 900)
    assert 'Renamed coffee' not in beans(app)


def test_coffee_search_and_sort(app):
    app.open()
    app.page.fill('.coffees input, input[placeholder*=Search]', 'brazil')
    app.wait(400)
    shown = app.js("[...document.querySelectorAll('[data-bean]')].map((b) => b.textContent)")
    assert all('Brazil' in t for t in shown if t.strip())
    for label in ['A–Z', 'Freshest', 'Recent']:
        app.page.get_by_text(label, exact=True).first.click()
        app.wait(200)
