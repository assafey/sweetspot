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
    app.click('[data-go-scan]', 300)
    app.click('[data-mode=tablet]', 1500)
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


def test_say_it_fills_missing_fields_from_the_web(app):
    app.open()
    app.gemini_key()
    app.js(OPEN_ADD)
    app.page.fill('[data-say]', 'PARTIAL Kenya Kiambu from Test Roasters')
    app.click('[data-read-say]', 3500)
    assert app.page.input_value('[data-f=name]') == 'Kenya Kiambu'
    assert app.page.input_value('[data-f=region]') == 'Kiambu'          # from the web
    assert app.page.input_value('[data-f=notes]') == 'blackcurrant, rhubarb'
    assert app.page.input_value('[data-f=country]') == 'Kenya'          # said, never overwritten
    assert app.page.input_value('[data-f=roastDate]') != '2026-12-01'   # the roast date is never taken from the web
    app.wait_text('filled in from the web')
    app.wait_text('testroasters.example')
    assert app.page.locator('[data-f=region]').evaluate('e => getComputedStyle(e).borderColor') != app.page.locator('[data-f=country]').evaluate('e => getComputedStyle(e).borderColor')


def test_a_failed_web_search_still_fills_what_was_said(app):
    app.open()
    app.gemini_key()
    app.js(OPEN_ADD)
    app.page.fill('[data-say]', 'WEBFAIL Kenya Kiambu from Test Roasters')
    app.click('[data-read-say]', 3500)
    assert app.page.input_value('[data-f=name]') == 'Kenya Kiambu'   # the plain read answered instead
    assert app.page.locator('text=filled in from the web').count() == 0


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


def tags(app):
    return app.state('state.coffeeTags')


def test_tag_a_new_coffee_with_a_new_tag(app):
    app.open()
    app.click('[data-act=add-coffee]', 400)
    app.page.fill('[data-f=name]', 'Tagged coffee')
    assert app.js("!!document.querySelector('#sheet [data-tag=\"\"].on')")  # optional: no tag by default
    app.click('#sheet [data-tagnew]', 300)
    app.page.fill('#sheet [data-f=name]', 'Dana')
    app.click('#sheet [data-tcolor=green]', 200)
    app.click('#sheet [data-save]', 400)
    # back on the coffee sheet, the typed name kept and the new tag chosen
    assert app.page.input_value('#sheet [data-f=name]') == 'Tagged coffee'
    app.click('#sheet [data-save]', 900)
    t = tags(app)
    assert [(x['name'], x['color']) for x in t['tags']] == [('Dana', 'green')]
    bean = app.state("state.beans.find((b) => b.name === 'Tagged coffee').id")
    assert t['owners'][bean] == t['tags'][0]['id']
    app.click('[data-act=all-coffees]', 400)
    assert app.js("!!document.querySelector('.pcard.owned.tg-green .otag')")


def test_coffee_without_a_tag_has_none(app):
    app.open()
    app.js(OPEN_ADD)
    app.page.fill('[data-f=name]', 'Plain coffee')
    app.click('#sheet [data-save]', 900)
    assert tags(app)['owners'] == {}


def test_edit_and_delete_a_tag_by_holding_it(app):
    app.open()
    app.js(OPEN_ADD)
    app.click('#sheet [data-tagnew]', 300)
    app.page.fill('#sheet [data-f=name]', 'Wife')
    app.click('#sheet [data-save]', 400)
    tid = tags(app)['tags'][0]['id']
    app.hold(f'#sheet [data-tag="{tid}"]')
    app.page.fill('#sheet [data-f=name]', 'Dana')
    app.click('#sheet [data-tcolor=gold]', 200)
    app.click('#sheet [data-save]', 400)
    assert [(x['name'], x['color']) for x in tags(app)['tags']] == [('Dana', 'gold')]
    app.hold(f'#sheet [data-tag="{tid}"]')
    app.click('#sheet [data-tagdel]', 200)  # asks to confirm first
    assert len(tags(app)['tags']) == 1
    app.click('#sheet [data-tagdel]', 400)
    assert tags(app)['tags'] == []
    assert app.js("!!document.querySelector('#sheet [data-tag=\"\"].on')")


def test_tag_needs_a_name(app):
    app.open()
    app.js(OPEN_ADD)
    app.click('#sheet [data-tagnew]', 300)
    app.click('#sheet [data-save]', 300)
    assert tags(app)['tags'] == []
    app.click('#sheet [data-x]', 300)  # cancel goes back to the coffee
    assert app.js("!!document.querySelector('#sheet [data-f=roaster]')")


def shown(app):
    return app.js("[...document.querySelectorAll('.pcard[data-bean] .name')].map((n) => n.textContent)")


def test_filter_coffees_by_tag(app):
    app.open()
    assert not app.js("!!document.querySelector('[data-tagfilter]')")  # no tags yet: no filter row
    ids = app.state('state.beans.map((b) => b.id)')
    app.js("""async () => { const { actions } = await import('/js/controller.js');
      const s = await import('/js/store.js'); const a = await actions.saveTag(null, 'Assaf', 'sky'); const w = await actions.saveTag(null, 'Wife', 'rose');
      await actions.setBeanTag(s.state.beans[0].id, a); await actions.setBeanTag(s.state.beans[1].id, w); }""".replace('async () =>', '(async () =>') + ')()')
    app.settle()
    total = len(shown(app))
    wife = app.state("state.coffeeTags.tags.find((t) => t.name === 'Wife').id")
    app.click(f'[data-tagfilter="{wife}"]', 300)
    assert len(shown(app)) == 1
    assert app.js("localStorage.getItem('sweetspot.coffeeTag')") == wife
    app.click('[data-tagfilter=none]', 300)
    assert len(shown(app)) == total - 2
    app.click('[data-tagfilter=all]', 300)
    assert len(shown(app)) == total
    # a filter whose tag was deleted falls back to All
    app.click(f'[data-tagfilter="{wife}"]', 300)
    app.js("import('/js/controller.js').then((c) => c.actions.deleteTag(" + repr(wife) + "))")
    app.settle()
    assert len(shown(app)) == total


def test_roast_date_reads_like_dec_3_2026(app):
    app.open()
    app.js(OPEN_ADD)
    app.js("(() => { const i = document.querySelector('[data-f=roastDate]'); i.value = '2026-12-03'; i.dispatchEvent(new Event('input', { bubbles: true })); })()")
    assert app.js("document.querySelector('[data-date-text]').textContent") == 'Dec 3, 2026'
    assert app.js("document.querySelector('[data-f=roastDate]').value") == '2026-12-03'  # what is saved stays a plain date
    app.snap('date')
