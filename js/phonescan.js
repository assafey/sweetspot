// Scanning a coffee bag with the phone. The tablet shows a QR code that opens this skin on the
// phone (`/?phone=<id>`). The phone takes the photos and leaves them in Decaid's skin store under
// `scan-<id>-<n>`; the tablet picks them up and reads them with Gemini as before, so the Gemini key
// never leaves the tablet. Each photo is its own store value (Decaid takes up to 1 MB per request).

import { api } from './api.js';

export const MAX_PHOTOS = 3;
export const newSession = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0');

const metaKey = (sid) => `scan-${sid}`;
const photoKey = (sid, i) => `scan-${sid}-${i}`;

// The address the phone opens: this skin, on the tablet's Wi-Fi address (Decaid reports it).
export async function phoneUrl(sid) {
  let ip = '';
  try { ip = ((await api.info()) || {}).localIp || ''; } catch { /* no address */ }
  if (!ip) return null;
  const demo = new URLSearchParams(location.search).has('demo') ? '&demo' : '';
  return `http://${ip}${location.port ? ':' + location.port : ''}/?phone=${sid}${demo}`;
}

// Phone side: leave the photos for the tablet.
export async function sendPhotos(sid, photos) {
  for (let i = 0; i < photos.length; i++) await api.storeSet(photoKey(sid, i), { img: photos[i] });
  await api.storeSet(metaKey(sid), { n: photos.length, at: Date.now() });
}

// Tablet side: the photos left since `seenAt`, or null. Takes them off the store afterwards.
export async function receivePhotos(sid, seenAt) {
  const meta = await api.storeGet(metaKey(sid));
  if (!meta || !meta.n || meta.at === seenAt) return null;
  const photos = [];
  for (let i = 0; i < Math.min(meta.n, MAX_PHOTOS); i++) {
    const v = await api.storeGet(photoKey(sid, i));
    if (v && v.img) photos.push(v.img);
    api.storeSet(photoKey(sid, i), {}).catch(() => {});
  }
  return photos.length ? { at: meta.at, photos } : null;
}

// A picture from the phone's camera as a JPEG data URL, at most 1280 px on its long side and under ~700 KB.
export async function shrink(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const s = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  let q = 0.85, url = c.toDataURL('image/jpeg', q);
  while (url.length > 700000 && q > 0.4) { q -= 0.15; url = c.toDataURL('image/jpeg', q); }
  return url;
}
