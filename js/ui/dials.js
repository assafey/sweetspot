// Value drums (vertical) for grind, dose and target yield.
// The scale slides under a fixed pointer; each mark is 0.1.

import { fx } from '../util.js';

const ink = '#EDE8E2';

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
