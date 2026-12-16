// Value drums (vertical) for grind, dose and target yield. (drawGrind, the old horizontal dial, is unused.)
// The scale slides under a fixed pointer; each mark is 0.1.

import { fx } from '../util.js';

const ink = '#EDE8E2';

// ---------- horizontal grind dial ----------
// Higher numbers sit to the LEFT, as on the EG-1; labels wrap 0–9.
export function drawGrind(host, v) {
  const W = host.clientWidth || 900, H = host.clientHeight || 150, C = W / 2, PPU = 120;
  const half = C / PPU + 0.2;
  const xOf = (t) => C - (t - v) * PPU;
  const fade = (x) => Math.max(0, Math.cos(((x - C) / C) * 1.35));
  let html = '';
  for (let i = Math.ceil((v - half) * 10); i <= Math.floor((v + half) * 10); i++) {
    const t = i / 10, x = xOf(t), o = fade(x);
    const major = i % 10 === 0, mid = i % 5 === 0;
    const h = major ? 46 : mid ? 32 : 20;
    html += `<i style="position:absolute;left:${x.toFixed(1)}px;bottom:18px;width:${major ? 3 : 2}px;height:${h}px;margin-left:-1px;background:${ink};opacity:${o.toFixed(2)}"></i>`;
    if (major) {
      const n = ((Math.round(t) % 10) + 10) % 10;
      html += `<b class="mono" style="position:absolute;left:${x.toFixed(1)}px;top:${H - 124}px;transform:translateX(-50%) scaleX(${Math.max(0.35, o).toFixed(2)});font-size:40px;font-weight:500;color:${ink};opacity:${o.toFixed(2)}">${n}</b>`;
    }
  }
  html += `<i style="position:absolute;left:0;right:0;bottom:16px;height:1px;background:#4A423D"></i>`;
  host.innerHTML = html;
}

// ---------- vertical drum ----------
// opts: { ppu, marker: { value, text, color }, tag: (n) => string }
export function drawDrum(host, v, opts = {}) {
  const H = host.clientHeight || 520, C = H / 2, PPU = opts.ppu || 64;
  const span = C / PPU + 0.3;
  const yOf = (t) => C - (t - v) * PPU; // higher values at the top
  const fade = (y) => Math.max(0, Math.cos(((y - C) / C) * 1.3));
  const mk = opts.marker;
  let html = '';
  for (let i = Math.ceil((v - span) * 10); i <= Math.floor((v + span) * 10); i++) {
    if (i < (opts.min ?? 0) * 10) continue;
    const t = i / 10, y = yOf(t), o = fade(y);
    const major = i % 10 === 0, mid = i % 5 === 0;
    const special = mk && Math.abs(t - mk.value) < 0.05;
    const w = special ? 82 : major ? 74 : mid ? 46 : 22;
    html += `<i style="position:absolute;left:22px;top:${y.toFixed(1)}px;width:${w}px;height:${major || special ? 3 : 1.5}px;margin-top:-1px;background:${special ? mk.color : ink};opacity:${(o * (major || mid || special ? 1 : 0.55)).toFixed(2)}"></i>`;
    if (major) {
      const n = Math.round(t);
      const tag = opts.tag ? opts.tag(n) : '';
      html += `<b style="position:absolute;left:112px;top:${y.toFixed(1)}px;transform:translateY(-50%) scaleY(${Math.max(0.4, o).toFixed(2)});display:flex;align-items:baseline;gap:10px;opacity:${o.toFixed(2)};font-weight:500">
        <span class="mono" style="font-size:34px;color:${ink}">${n}</span>${tag ? `<span class="mono" style="font-size:13px;color:#A8A09A">${tag}</span>` : ''}</b>`;
    }
  }
  if (mk) {
    const y = yOf(mk.value);
    if (Math.abs(y - C) < C - 20) {
      html += `<span class="mono" style="position:absolute;right:10px;top:${y.toFixed(1)}px;transform:translateY(-50%);padding:3px 8px;border-radius:6px;border:1px solid ${mk.color};color:${mk.color};font-size:12px;background:#1C1917;opacity:${Math.max(0.5, fade(y)).toFixed(2)}">${mk.text}</span>`;
    }
  }
  host.innerHTML = html;
}

// Pointer drag on an element; onDelta(pixels moved since press).
export function dragSurface(el, { axis, onStart, onDelta }) {
  let start = null;
  el.addEventListener('pointerdown', (e) => {
    el.setPointerCapture(e.pointerId);
    start = axis === 'x' ? e.clientX : e.clientY;
    onStart && onStart();
  });
  el.addEventListener('pointermove', (e) => {
    if (start == null) return;
    // the page is zoomed to fit the screen; convert screen pixels to layout pixels
    const zoom = parseFloat(document.body.style.zoom) || 1;
    onDelta(((axis === 'x' ? e.clientX : e.clientY) - start) / zoom);
  });
  const end = () => { start = null; };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}

export const fmt = (v) => fx(v, 1);
