// Header: menu, Tare, Flush / Hot water / Steam (tap = run here, double-tap = settings),
// shot steps, and status chips.

import { state, prefs } from '../store.js';
import { actions } from '../controller.js';
import { api } from '../api.js';
import { toast, gestures, icon, fx, tdeg } from '../util.js';
import { openDrawer, openSheet } from './overlays.js';

// steps shown as icons: coffee bean, sliders (brew setup), cup (brew), stars (taste)
const STEP_ICON = {
  pick: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><ellipse cx="12" cy="12" rx="6.5" ry="9" transform="rotate(35 12 12)"/><path d="M8.5 18.5c2-3 1-6 3-8.5s4-3 4.5-5"/></svg>',
  setup: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>',
  brew: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 3v3M12 3v3"/></svg>',
  taste: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><g transform="translate(6.5 1.5) scale(.46)"><path d="M12 2l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 16.9 6.1 20l1.2-6.5L2.5 8.9 9.1 8z"/></g><g transform="translate(1 11) scale(.46)"><path d="M12 2l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 16.9 6.1 20l1.2-6.5L2.5 8.9 9.1 8z"/></g><g transform="translate(12 11) scale(.46)"><path d="M12 2l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 16.9 6.1 20l1.2-6.5L2.5 8.9 9.1 8z"/></g></svg>',
};
const STEPS = [['pick', 'Coffee'], ['setup', 'Brew setup'], ['brew', 'Brew'], ['taste', 'Taste']];
const RUN_LABEL = { flush: 'Stop flush', water: 'Stop water', steam: 'Stop steam' };
const NAME = { flush: 'Flush', water: 'Hot water', steam: 'Steam' };

const isBrewing = () => !!state.shot || state.machine.state === 'espresso';

// Date and time bar above the header, at the right (the top middle has the
// system's three-dot handle): "Wednesday, 16 December, 2026 · 21:34"
// (time in the tablet's own 12/24-hour style).
function tickClock() {
  const bar = document.getElementById('topbar');
  if (!bar) return;
  const d = new Date();
  const day = d.toLocaleDateString('en-GB', { weekday: 'long' });
  const month = d.toLocaleDateString('en-GB', { month: 'long' });
  bar.querySelector('[data-date]').textContent = `${day}, ${d.getDate()} ${month}, ${d.getFullYear()}`;
  bar.querySelector('[data-time]').textContent = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// Tablet battery at the top left, read from the tablet itself (Decaid's number is the fallback).
// Green from 30%, amber 10–29%, coral under 10%. A bolt shows while charging.
export const battClass = (p) => (p >= 30 ? '' : p >= 10 ? 'mid' : 'low');
export function battHtml(p, charging) {
  const w = Math.max(2, Math.round(15 * p / 100));
  return `<svg width="24" height="14" viewBox="0 0 24 14" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="1" y="1" width="19" height="12" rx="3"/><path d="M22 5v4" stroke-linecap="round"/><rect x="3" y="3" width="${w}" height="8" rx="1.2" fill="currentColor" stroke="none"/></svg><b class="mono">${p}%</b>${charging ? '<svg width="10" height="14" viewBox="0 0 10 14" fill="currentColor" aria-hidden="true"><path d="M6 0L0 8h4l-1 6 7-9H6z"/></svg>' : ''}`;
}
export async function refreshBattery() {
  const el = document.querySelector('#topbar [data-batt]');
  if (!el) return;
  let p = null, charging = false;
  // The tablet's own battery first; Decaid's reading (same tablet) only when the WebView has no battery API.
  try {
    const b = navigator.getBattery && await navigator.getBattery();
    if (b && b.level != null) { p = Math.round(b.level * 100); charging = !!b.charging; }
  } catch { /* no battery API */ }
  let answered = p != null;
  if (p == null) {
    try {
      const cs = (await api.getSettings()).chargingState;
      answered = true;
      if (cs && cs.batteryPercent != null) { p = Math.round(+cs.batteryPercent); charging = !!cs.usbChargerOn; }
    } catch { /* not connected yet: try again soon */ }
  }
  if (p == null || Number.isNaN(p)) { if (!el.hidden) el.hidden = true; if (!answered && !el._retry) el._retry = setTimeout(() => { el._retry = 0; refreshBattery(); }, 3000); return; }
  const html = battHtml(p, charging), cls = 'batt mono ' + battClass(p);
  if (el._html !== html) { el._html = html; el.innerHTML = html; }
  if (el.className !== cls) el.className = cls;
  if (el.hidden) el.hidden = false;
}

export function mountHeader(el) {
  tickClock();
  setInterval(tickClock, 5000);
  refreshBattery();
  setInterval(refreshBattery, 60000);
  el.innerHTML = `
    <button class="hbtn icon" data-id="menu" aria-label="Open menu">${icon.menu}</button>
    <button class="hbtn" data-id="tare">${icon.tare}Tare</button>
    <button class="hbtn" data-id="flush" title="Tap to flush · double-tap for settings">${icon.flush}<span>Flush</span></button>
    <button class="hbtn" data-id="water" title="Tap to pour · double-tap for settings">${icon.water}<span>Hot water</span></button>
    <button class="hbtn" data-id="steam" title="Tap to steam · double-tap for settings">${icon.steam}<span>Steam</span></button>
    <nav class="steps icons" aria-label="Shot steps">${STEPS.map(([k, l], i) => `<span data-view="${k}" title="${i + 1} · ${l}" aria-label="Step ${i + 1}: ${l}">${STEP_ICON[k]}</span>`).join('')}</nav>
    <div class="chips">
      <div class="chip" data-chip="group">Group <span class="v"></span><i class="dot"></i></div>
      <div class="chip" data-chip="water">Water <span class="v"></span><i class="dot"></i></div>
      <div class="chip" data-chip="tank">Tank <span class="v"></span><i class="dot"></i></div>
      <div class="chip" data-chip="scale">Scale <span class="v"></span><i class="dot"></i></div>
    </div>`;
  // dot first, like the mockup
  el.querySelectorAll('.chip').forEach((c) => c.prepend(c.querySelector('.dot')));

  const q = (id) => el.querySelector(`[data-id="${id}"]`);
  q('menu').addEventListener('click', () => { if (!isBrewing()) openDrawer(); });
  q('tare').addEventListener('click', actions.tare);
  for (const kind of ['flush', 'water', 'steam']) {
    gestures(q(kind), { tap: () => { if (!isBrewing()) actions.toggle(kind); }, doubleTap: () => { if (isBrewing()) return; if (kind === 'steam' && ['steam', 'steamRinse'].includes(state.machine.state)) return toast('Steam settings can be changed when steaming ends'); openSheet(kind); } });
  }
}

// Steam is disabled while the steam heater is switched off (set point 0). It stays tappable to explain why.
const steamHeaterOff = () => !!(state.workflow && state.workflow.steamSettings && state.workflow.steamSettings.targetTemperature === 0);

export function updateHeader(el) {
  const m = state.machine;
  for (const kind of ['water', 'steam', 'flush']) {
    const b = el.querySelector(`[data-id="${kind}"]`);
    // Follows the machine, so it lights up however it was started (tablet or group head).
    const running = state.running === kind;
    b.classList.toggle('running', running);
    b.querySelector('span').textContent = running ? RUN_LABEL[kind] : NAME[kind];
    if (kind === 'steam') b.classList.toggle('off', steamHeaterOff());
  }
  // during a shot the screen is locked: no menu, no other actions, no settings
  const brewing = !!state.shot || m.state === 'espresso';
  for (const id of ['menu', 'tare', 'flush', 'water', 'steam']) {
    const b = el.querySelector(`[data-id="${id}"]`);
    b.disabled = brewing;
    b.classList.toggle('locked', brewing);
  }
  // steps are a progress indicator only; you move with the buttons on each screen
  // the Coffee screen is two steps: choosing the coffee, then its brew setup
  const step = state.view === 'setup' ? (state.selectedBeanId ? 'setup' : 'pick') : state.view;
  const order = STEPS.map((x) => x[0]), at = order.indexOf(step);
  el.querySelectorAll('[data-view]').forEach((b) => {
    const k = order.indexOf(b.dataset.view);
    b.classList.toggle('on', k === at);
    b.classList.toggle('done', at >= 0 && k < at);
  });
  el.querySelector('.steps').setAttribute('aria-label', `Step ${STEPS.findIndex(([k]) => k === state.view) + 1} of 3`);

  const chip = (k, value, cls) => {
    const c = el.querySelector(`[data-chip="${k}"]`);
    c.querySelector('.v').textContent = value;
    c.className = 'chip ' + cls;
  };
  const g = m.groupTemp;
  chip('group', g ? tdeg(g, 1) : '–', !g ? '' : g < prefs.minGroupTemp ? 'bad' : g < (m.targetGroupTemp || 90) - 0.5 ? 'warn' : 'ok');
  chip('water', m.mixTemp ? tdeg(m.mixTemp, 1) : '–', !m.mixTemp ? '' : m.mixTemp >= 85 ? 'ok' : 'warn');
  const ml = state.tank.ml;
  chip('tank', ml == null ? '–' : ml + ' ml', ml == null ? '' : ml < prefs.minTankMl ? 'bad' : 'ok');
  chip('scale', state.scale.connected ? fx(state.scale.weight) + ' g' : 'off', state.scale.connected ? 'ok' : 'bad');
}
