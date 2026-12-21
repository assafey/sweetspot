"""Scan the bag with the phone: the tablet shows a QR code, the phone page takes photos and uploads them, the tablet reads them."""
import base64


def jpeg(app):
    """A small real JPEG, as the phone's camera would give."""
    url = app.js("""() => { const c = document.createElement('canvas'); c.width = 320; c.height = 240;
        const x = c.getContext('2d'); x.fillStyle = '#7a5a3a'; x.fillRect(0, 0, 320, 240); x.fillStyle = '#fff'; x.fillRect(40, 40, 120, 60);
        return c.toDataURL('image/jpeg', 0.8); }""")
    return base64.b64decode(url.split(',')[1])


def open_scan(app):
    app.open()
    app.gemini_key()
    app.js("import('/js/ui/overlays.js').then((o) => o.openSheet('addCoffee', {}))")
    app.click('[data-go-scan]', 600)


def sid_of(app):
    url = app.until("document.querySelector('[data-qr] svg') && true", 3) and app.js("document.querySelector('#sheet .mono.faint').textContent")
    assert '/?phone=' in url and '&demo' in url and url.startswith('http://192.168.1.23:')
    return url.split('phone=')[1].split('&')[0]


def test_phone_is_the_default_and_shows_a_qr_code(app):
    open_scan(app)
    assert app.js("!!document.querySelector('[data-qr] svg')")
    assert app.js("!document.querySelector('[data-cam]')")  # the tablet camera is not started
    assert 'Waiting for photos' in app.js("document.querySelector('[data-scan-wait]').textContent")
    app.snap('qr')


def test_switch_between_the_phone_and_the_tablet_camera(app):
    open_scan(app)
    app.click('[data-mode=tablet]', 1200)
    assert app.js("!!document.querySelector('[data-cam]')") and app.js("!document.querySelector('[data-qr]')")
    app.snap('tablet-camera')
    app.click('[data-mode=phone]', 600)
    assert app.js("!!document.querySelector('[data-qr] svg')")


def test_photos_from_the_phone_reach_the_tablet_and_fill_the_form(app):
    open_scan(app)
    sid = sid_of(app)
    phone = app.second('phone').page
    phone.set_viewport_size({'width': 390, 'height': 780})
    phone.goto(f'{app.base}/?demo&phone={sid}')
    phone.wait_for_selector('[data-shoot]')
    assert phone.is_disabled('[data-up]')
    img = jpeg(app)
    for _ in range(3):
        phone.set_input_files('[data-shoot]', files=[{'name': 'bag.jpg', 'mimeType': 'image/jpeg', 'buffer': img}])
        phone.wait_for_timeout(300)
    assert phone.locator('.ph-thumb img').count() == 3
    assert phone.is_disabled('[data-shoot]')  # three is the most
    phone.click('[data-del="1"]')
    assert phone.locator('.ph-thumb img').count() == 2 and not phone.is_disabled('[data-shoot]')
    phone.set_input_files('[data-shoot]', files=[{'name': 'bag.jpg', 'mimeType': 'image/jpeg', 'buffer': img}])
    phone.wait_for_selector('.ph-thumb img >> nth=2')
    phone.screenshot(path='/tmp/sweetspot-tests/phone-page.png')
    phone.click('[data-up]')
    phone.wait_for_function("document.querySelector('[data-up]').textContent.includes('Sent')")
    # the tablet picks them up
    for _ in range(60):
        if app.js("document.querySelectorAll('#sheet img[alt^=Photo]').length") == 3:
            break
        app.wait(100)
    assert app.js("document.querySelectorAll('#sheet img[alt^=Photo]').length") == 3
    assert 'Got 3 photos' in app.js("document.querySelector('[data-scan-wait]').textContent")
    app.snap('received')
    app.click('[data-read]', 3000)
    assert app.page.input_value('[data-f=name]') == 'Kenya Kiambu'


def test_phone_page_without_a_code_says_where_to_start(app):
    app.open()
    page = app.second('phone').page
    page.goto(f'{app.base}/?demo&phone')
    page.wait_for_selector('#phone .warnbox')
    assert 'code on the tablet' in page.inner_text('#phone')


def test_upload_failure_is_explained_on_the_phone(app):
    app.open()
    page = app.second('phone').page
    page.goto(f'{app.base}/?demo&phone=abcd1234')
    page.wait_for_selector('[data-shoot]')
    page.evaluate("import('/js/api.js').then((m) => { m.api.storeSet = () => Promise.reject(new Error('down')); })")
    page.set_input_files('[data-shoot]', files=[{'name': 'bag.jpg', 'mimeType': 'image/jpeg', 'buffer': jpeg(app)}])
    page.wait_for_selector('.ph-thumb img')
    page.click('[data-up]')
    page.wait_for_selector('#phone .warnbox')
    assert "Wi‑Fi" in page.inner_text('#phone .warnbox') and not page.is_disabled('[data-up]')
