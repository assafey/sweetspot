// Small helpers shared by the views.

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
import { prefs } from './store.js';

export const fx = (n, d = 1) => (n == null || Number.isNaN(+n) ? '–' : (Math.abs(+n) < 0.5 * 10 ** -d ? 0 : +n).toFixed(d));
// Temperatures are always °C inside the app; these show them in the user's unit.
export const useF = () => prefs.tempUnit === 'F';
export const tv = (c) => (useF() ? c * 1.8 + 32 : c);
export const tdeg = (c, d = 0) => fx(tv(c), d) + '°';
export const tunit = () => (useF() ? '°F' : '°C');
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const round = (v, step) => Math.round(v / step) * step;

// A date as "Dec 3, 2026". Takes 'YYYY-MM-DD' or a full ISO time (read as that calendar day, whatever the time zone).
export function fmtDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  if (!m) return '';
  return new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function daysSince(iso) {
  if (!iso) return null;
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  return Number.isFinite(d) && d >= 0 ? d : null;
}

let toastTimer;
// `action` ({ label, fn }) adds a button to the toast, for example Undo.
export function toast(msg, ms = 2600, action = null) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  if (action) {
    const btn = document.createElement('button');
    btn.textContent = action.label;
    btn.className = 'toastbtn';
    btn.addEventListener('click', () => { el.hidden = true; clearTimeout(toastTimer); action.fn(); });
    el.append(btn);
  }
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

// Tap vs double-tap vs long-press on one element.
// The single tap waits briefly so a double-tap doesn't also trigger it.
export function gestures(el, { tap, doubleTap, longPress, delay = 260, hold = 600 }) {
  let last = 0, single, holdTimer, held = false;
  el.addEventListener('pointerdown', () => {
    held = false;
    el.classList.add('pressed');
    if (longPress) holdTimer = setTimeout(() => { held = true; longPress(); }, hold);
  });
  const up = () => { el.classList.remove('pressed'); clearTimeout(holdTimer); };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointerleave', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('click', (e) => {
    e.preventDefault();
    if (held) return;
    const now = Date.now();
    if (doubleTap && now - last < delay) {
      clearTimeout(single);
      last = 0;
      doubleTap();
      return;
    }
    last = now;
    if (!doubleTap) { tap && tap(); return; }
    single = setTimeout(() => tap && tap(), delay);
  });
}

export const icon = {
  menu: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  tare: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 18h16M6 18l1.5-9h9L18 18M12 9V5M9 5h6"/></svg>',
  flush: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 5h14M8 9v3M12 9v6M16 9v3M8 16v2M16 16v2"/></svg>',
  water: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z"/></svg>',
  steam: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 3c-1 2 1 3 0 5M12 3c-1 2 1 3 0 5M16 3c-1 2 1 3 0 5M5 12h14l-2 8H7z"/></svg>',
  close: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  plus: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  search: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
  arrow: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  lock: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  check: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>',
  bulb: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#f5a524" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z"/></svg>',
  camera: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  power: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 3v9M6.3 7.3a8 8 0 1 0 11.4 0"/></svg>',
};

// The one back/close button used on every page (same as Brew's "Back to brew setup").
export const backButton = (attrs, label = 'Back') => `<button class="btn backbtn" ${attrs}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>${label}</button>`;

export const uploadIcon = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4M6 10l6-6 6 6M4 20h16"/></svg>';

// Where a hold menu goes: just under the held row, inside `box` (CSS px, works with zoom).
export function menuSpot(row, box) {
  let y = 0, x = 0, el = row;
  while (el && el !== box) { y += el.offsetTop; x += el.offsetLeft; el = el.offsetParent; }
  for (let p = row.parentElement; p && p !== box; p = p.parentElement) y -= p.scrollTop;
  const top = Math.min(y + row.offsetHeight - 6, box.clientHeight - 230);
  return { top: Math.max(0, top), left: x + Math.min(row.offsetWidth - 40, 120) };
}

// A number you can set two ways: with the − / + buttons around it, or by tapping it and typing (the keyboard bar opens).
export const numin = (attrs, v, digits = 1, label = 'Value') => {
  const t = (+v).toFixed(digits);
  return `<input type="number" class="numin mono" inputmode="decimal" step="any" value="${t}" style="width:${t.length + 1}ch" aria-label="${label}" ${attrs}>`;
};
export const clampNum = (v, min, max) => Math.min(max, Math.max(min, v));
