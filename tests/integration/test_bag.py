"""Coffee left in the bag: shown on the coffee cards and Brew setup, yellow when low, and switched off in Settings."""

PICK = "import('/js/store.js').then((s) => { s.state.selectedBeanId = '%s'; s.state.view = 'setup'; s.emit(); })"


def test_bag_left_on_coffee_cards(app):
    app.open()
    app.until("Object.keys(state.bagLeft).length === 2")
    app.settle()
    cards = app.page.locator('.pcard[data-bean]')
    text = cards.all_inner_texts()
    ethiopia = [t for t in text if 'Ethiopia' in t][0]
    assert '232 g left' in ethiopia, ethiopia  # 250 g bag, one 18 g shot
    colombia = [t for t in text if 'Colombia' in t][0]
    assert '30 g left · almost out' in colombia, colombia
    assert not any('g left' in t or 'Bag finished' in t for t in text if 'Brazil' in t), 'no bag weight: nothing shown'
    assert app.page.locator('.bagleft.low').count() == 1


def test_bag_left_on_brew_setup_and_after_a_shot(app):
    app.open()
    app.until("Object.keys(state.bagLeft).length === 2")
    app.page.locator('.pcard[data-bean]', has_text='Ethiopia').click()
    app.wait_view('setup')
    app.settle()
    box = app.page.locator('.chosen').inner_text()
    assert '232 g left' in box and 'after this shot (18.0 g): 214 g' in box, box
    app.snap('bag-left-setup')


def test_bag_left_follows_a_corrected_dose(app):
    app.open()
    app.until("Object.keys(state.bagLeft).length === 2")
    app.js("""() => import('/js/controller.js').then(async (c) => { const s = (await (await import('/js/api.js')).api.listShots('beanId=b1&limit=1')).items[0]; await c.fixShotSetup(s, { dose: 20 }); })""")
    app.until("state.bagLeft.b1 === 230")


def test_bag_left_can_be_switched_off_and_the_threshold_changed(app):
    app.open()
    app.until("Object.keys(state.bagLeft).length === 2")
    app.js("import('/js/ui/overlays.js').then((o) => o.openSheet('settings', { tab: 'app', sec: 'BREWING' }))")
    app.wait(500)
    app.click('[data-pref=bagLowG][data-dir="1"]', 200)
    assert app.state('prefs.bagLowG') == 45
    app.click('[data-tog=showBagLeft]', 200)
    assert app.state('prefs.showBagLeft') is False
    assert app.page.locator('[data-pref=bagLowG]').count() == 0, 'the threshold row hides while it is off'
    app.click('#page .backbtn, .backbtn', 300)
    app.wait_view('setup')
    assert app.page.locator('.bagleft').count() == 0


def hold_bean(app, name):
    card = app.page.locator('.pcard[data-bean]', has_text=name)
    box = card.bounding_box()
    app.page.mouse.move(box['x'] + 60, box['y'] + 30)
    app.page.mouse.down()
    app.wait(900)
    app.page.mouse.up()
    app.wait(300)


def test_new_bag_from_the_hold_menu_with_cancel_and_undo(app):
    app.open()
    app.until("state.bagLeft.b1 === 232")
    hold_bean(app, 'Ethiopia')
    app.snap('bag-hold-menu')
    app.click('[data-go=newBag]', 300)
    app.snap('bag-confirm')
    app.click('#sheet [data-x] >> nth=-1', 300)  # Cancel: nothing changes
    assert app.state('state.bagLeft.b1') == 232
    hold_bean(app, 'Ethiopia')
    app.click('[data-go=newBag]', 300)
    app.click('[data-confirm-newbag]', 600)
    app.until("state.bagLeft.b1 === 250")
    assert 'New bag started · 250 g' in app.page.locator('#toast').inner_text()
    app.click('.toastbtn', 400)  # Undo
    app.until("state.bagLeft.b1 === 232")


def test_new_bag_only_for_coffees_with_a_bag_weight(app):
    app.open()
    app.until("Object.keys(state.bagLeft).length === 2")
    hold_bean(app, 'Brazil')
    assert app.page.locator('[data-go=editCoffee]').count() == 1
    assert app.page.locator('[data-go=newBag]').count() == 0


def test_new_bag_with_what_is_left_in_an_open_bag(app):
    app.open()
    app.until("state.bagLeft.b1 === 232")
    hold_bean(app, 'Ethiopia')
    app.click('[data-go=newBag]', 300)
    assert app.page.input_value('[data-bagnum]') == '250'
    app.click('[data-bagstep="-1"]', 30)
    app.click('[data-bagstep="1"]', 30)
    app.click('[data-bagstep="-1"]', 30)
    assert app.page.input_value('[data-bagnum]') == '245', '- and + move by 5 g'
    app.page.fill('[data-bagnum]', '')
    app.click('[data-confirm-newbag]', 300)
    assert app.sheet_open(), 'an empty amount keeps the window open'
    app.page.fill('[data-bagnum]', '140')
    app.snap('bag-open')
    app.click('[data-confirm-newbag]', 600)
    app.until("state.bagLeft.b1 === 140")
    # the bar compares with the coffee's bag weight (250), not with the 140 entered: 140 of 250 = 56%
    assert app.page.locator('.pcard[data-bean]', has_text='Ethiopia').locator('.bagbar i').evaluate('e => e.style.width') == '56%'
    assert app.state('state.beans.find((b) => b.id === "b1").batch.weight') == 250, "the coffee's own bag weight is not changed"
    assert 'New bag started · 140 g' in app.page.locator('#toast').inner_text()
    app.click('.toastbtn', 400)
    app.until("state.bagLeft.b1 === 232")


def test_coffee_list_scrolls_under_a_fixed_header(app):
    app.open()
    app.js("""async () => { const a = await import('/js/api.js'); const c = await import('/js/controller.js');
        for (let i = 0; i < 18; i++) await a.api.createBean({ name: 'Extra ' + i, roaster: 'R' });
        await c.loadBeans(); }""")
    app.until('state.beans.length >= 20')
    app.settle()
    top = lambda: app.js("() => document.querySelector('.picker h1').getBoundingClientRect().top")
    before = top()
    assert app.js("() => { const e = document.querySelector('.pscroll'); return e.scrollHeight > e.clientHeight + 100 }"), 'the cards overflow'
    app.page.mouse.move(640, 500)
    app.page.mouse.wheel(0, 400)
    app.page.wait_for_function("document.querySelector('.pscroll').scrollTop > 100")
    assert app.js("() => document.querySelector('.pscroll').scrollTop") > 100
    assert app.js("() => document.querySelector('.picker').scrollTop") == 0, 'only the cards scroll'
    assert top() == before, 'title, search and filters stay put'


def test_coffee_list_keeps_its_place_when_the_screen_redraws(app):
    app.open()
    app.js("""async () => { const a = await import('/js/api.js'); const c = await import('/js/controller.js');
        for (let i = 0; i < 18; i++) await a.api.createBean({ name: 'Extra ' + i, roaster: 'R' });
        await c.loadBeans(); }""")
    app.until('state.beans.length >= 20')
    app.settle()
    app.js("() => { document.querySelector('.pscroll').scrollTop = 300 }")
    app.js("import('/js/store.js').then((s) => { s.state.bagLeft = { ...s.state.bagLeft, extra: 1 }; s.emit(); })")
    app.settle()
    assert app.js("() => document.querySelector('.pscroll').scrollTop") > 100, 'a redraw must not send the list back to the top'


def test_bag_finished_lines_up_with_the_text_above(app):
    app.open()
    app.js("""() => { document.querySelector('.pcard[data-bean]').insertAdjacentHTML('beforeend',
        '<span class="bagleft empty"><span class="mono">Bag finished</span></span>'); }""")
    pad = app.js("() => getComputedStyle(document.querySelector('.bagleft.empty')).paddingLeft")
    assert pad == '0px', pad


def test_bag_finished_from_the_hold_menu_with_undo_and_new_bag(app):
    app.open()
    app.until("state.bagLeft.b1 === 232")
    hold_bean(app, 'Ethiopia')
    app.snap('bag-finished-menu')
    app.click('[data-bagdone]', 600)
    app.until("state.bagLeft.b1 === 0")
    assert 'Bag finished' in app.page.locator('.pcard[data-bean]', has_text='Ethiopia').inner_text()
    assert 'marked as finished' in app.page.locator('#toast').inner_text()
    app.click('.toastbtn', 400)  # Undo
    app.until("state.bagLeft.b1 === 232")
    hold_bean(app, 'Ethiopia')
    app.click('[data-bagdone]', 600)
    app.until("state.bagLeft.b1 === 0")
    hold_bean(app, 'Ethiopia')
    assert app.page.locator('[data-bagdone]').count() == 0, 'not offered for a finished bag'
    app.click('[data-go=newBag]', 300)
    app.click('[data-confirm-newbag]', 600)
    app.until("state.bagLeft.b1 === 250")


def test_bag_finished_not_offered_without_a_bag_weight(app):
    app.open()
    app.until("Object.keys(state.bagLeft).length === 2")
    hold_bean(app, 'Brazil')
    assert app.page.locator('[data-bagdone]').count() == 0


def test_bag_never_goes_below_zero_and_brewing_with_a_finished_bag_works(app):
    app.open()
    app.until("state.bagLeft.b1 === 232")
    # a bag with only 10 g in it, then an 18 g shot: 0, not -8
    app.js("import('/js/controller.js').then((c) => c.actions.newBag('b1', 10))")
    app.until("state.bagLeft.b1 === 10")
    app.shot_to_taste()
    app.js("import('/js/controller.js').then((c) => c.loadBagLeft())")
    app.until("state.bagLeft.b1 === 0")
    # marked finished by hand, one more shot: still finished
    app.js("import('/js/controller.js').then((c) => c.actions.bagFinished('b1'))")
    app.until("state.bagLeft.b1 === 0")
    app.js("import('/js/controller.js').then((c) => c.actions.nextShot())")
    app.wait_view('setup')
    app.shot_to_taste()
    app.js("import('/js/controller.js').then((c) => c.loadBagLeft())")
    app.wait(300)
    assert app.state('state.bagLeft.b1') == 0
    app.js("import('/js/controller.js').then((c) => c.actions.nextShot())")
    app.wait_view('setup')
    app.page.locator('.pcard[data-bean]', has_text='Ethiopia').click()
    app.settle()
    box = app.page.locator('.chosen').inner_text()
    assert 'Bag finished' in box and 'after this shot' not in box and '-' not in box.split('In the bag')[1][:40], box
