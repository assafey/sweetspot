// Entry: the skin on the tablet, or, when the QR code opened it on a phone (`?phone=`), the photo page.
const phone = new URLSearchParams(location.search).has('phone');
import(phone ? './ui/phone.js' : './main.js');
