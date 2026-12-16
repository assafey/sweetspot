"""The keyboard bar: typing never shrinks the app; the bar mirrors the real field."""


def test_keyboard_bar_types_into_the_real_field(app):
    app.open('demo&kb')
    zoom = app.js('document.body.style.zoom')
    app.mod('ui/profiles.js', 'm.openProfiles()')
    app.wait(400)
    app.page.click('[data-p=q]')
    assert app.js("!document.getElementById('keybar').hidden")
    app.page.set_viewport_size({'width': 1280, 'height': 420})   # the on-screen keyboard opens
    app.wait(300)
    assert app.js('document.body.style.zoom') == zoom
    app.page.keyboard.type('turbo')
    app.wait(200)
    assert app.page.input_value('[data-p=q]') == 'turbo'
    assert app.js("[...document.querySelectorAll('.pitem .t')].map((e) => e.textContent)") == ['TurboBloom']
    app.click('.kbclear', 200)
    assert app.page.input_value('[data-p=q]') == ''
    app.page.keyboard.type('gentle')
    app.page.keyboard.press('Enter')
    app.wait(200)
    assert app.js("document.getElementById('keybar').hidden")
    app.page.set_viewport_size({'width': 1280, 'height': 800})


def test_keyboard_bar_for_notes_and_done_and_scrim(app):
    app.open('demo&kb')
    app.js("import('/js/ui/overlays.js').then((o) => o.openSheet('addCoffee'))")
    app.page.click('[data-say]')
    assert app.js("document.querySelector('#keybar textarea') !== null")
    app.page.keyboard.type('a coffee from Kenya')
    app.click('.kbdone', 200)
    assert app.page.input_value('[data-say]') == 'a coffee from Kenya'
    app.page.click('[data-f=name]')
    app.page.keyboard.type('Name')
    app.click('.kbscrim', 300)
    assert app.page.input_value('[data-f=name]') == 'Name'
    app.page.click('[data-f=weight]')  # a number field
    app.page.keyboard.type('250')
    app.page.keyboard.press('Enter')
    assert app.page.input_value('[data-f=weight]') == '250'


def test_resize_keeps_the_layout(app):
    app.open()
    app.page.set_viewport_size({'width': 1100, 'height': 700})
    app.wait(300)
    app.page.set_viewport_size({'width': 1280, 'height': 800})
    app.wait(300)
    assert app.view() == 'setup'
