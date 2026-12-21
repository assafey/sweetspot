// The phone page: opened by the QR code on the tablet (`/?phone=<id>`). Take up to 3 photos of the
// coffee bag with the phone's camera, then upload them to the tablet (see phonescan.js).

import { connect } from '../api.js';
import { esc, icon, uploadIcon } from '../util.js';
import { MAX_PHOTOS, sendPhotos, shrink } from '../phonescan.js';

const sid = new URLSearchParams(location.search).get('phone') || '';
const P = { photos: [], busy: false, sent: false, error: '' };

const root = document.createElement('div');
root.id = 'phone';
document.body.append(root);
document.getElementById('app').hidden = true;
document.title = 'Sweetspot · Scan the bag';

function render() {
  const n = P.photos.length;
  const full = n >= MAX_PHOTOS;
  const slot = (i) => P.photos[i]
    ? `<div class="ph-thumb"><img src="${P.photos[i]}" alt="Photo ${i + 1}"><button class="close" data-del="${i}" aria-label="Remove photo ${i + 1}">${icon.close}</button></div>`
    : '<div class="ph-thumb empty"></div>';
  root.innerHTML = `
    <div class="ph-head"><h1>Scan the bag</h1><span class="faint mono">${n} of ${MAX_PHOTOS}</span></div>
    ${sid ? `
    <label class="ph-cam ${full ? 'off' : ''}">
      ${icon.camera.replace('width="18" height="18"', 'width="56" height="56"')}
      <b>${full ? 'That is 3 photos' : n ? 'Take another photo' : 'Take a photo'}</b>
      <span class="faint">${full ? 'Remove one to take another' : n ? 'Back, then the label with the roast date' : 'Start with the front of the bag'}</span>
      <input type="file" accept="image/*" capture="environment" data-shoot ${full || P.busy ? 'disabled' : ''}>
    </label>
    <div class="ph-thumbs">${slot(0)}${slot(1)}${slot(2)}</div>
    ${P.error ? `<div class="warnbox">${esc(P.error)}</div>` : ''}
    <button class="btn primary ph-up" data-up ${!n || P.busy || P.sent ? 'disabled' : ''}>${uploadIcon}${P.sent ? 'Sent to the tablet ✓' : P.busy ? 'Uploading…' : n ? `Upload ${n} photo${n > 1 ? 's' : ''}` : 'Upload'}</button>
    ${P.sent ? '<div class="faint ph-note">Gemini is reading them on the tablet.</div>' : ''}`
    : '<div class="warnbox">Open this page from the code on the tablet: Add a coffee → Scan the bag.</div>'}`;
  const shoot = root.querySelector('[data-shoot]');
  if (shoot) shoot.addEventListener('change', async () => {
    const f = shoot.files && shoot.files[0];
    if (!f || P.photos.length >= MAX_PHOTOS) return;
    try { P.photos.push(await shrink(f)); P.sent = false; P.error = ''; } catch { P.error = 'Could not use that photo. Try again.'; }
    render();
  });
  root.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => { P.photos.splice(+b.dataset.del, 1); P.sent = false; render(); }));
  const up = root.querySelector('[data-up]');
  if (up) up.addEventListener('click', async () => {
    P.busy = true; P.error = ''; render();
    try { await sendPhotos(sid, P.photos); P.sent = true; } catch (e) { P.error = "Could not reach the tablet. Check that the phone is on the tablet's Wi‑Fi, then upload again."; }
    P.busy = false; render();
  });
}

connect().then(render);
render();
