// "Out of water": a window over the whole app while the tank is below the minimum.
// It has no close button and closes by itself once the tank has enough water.
// While the machine is running something (a shot, steam, flush, hot water) it waits,
// so it never covers the stop controls.

import { state, prefs } from '../store.js';
import { fx } from '../util.js';
import { tankMl } from '../tank.js';

const BUSY = new Set(['espresso', 'steam', 'hotWater', 'flush', 'steamRinse', 'hotWaterRinse', 'cleaning', 'descaling']);
const DROP = '<svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3s6 6.2 6 10.5a6 6 0 0 1-12 0C6 9.2 12 3 12 3z"/><path d="M3 3l18 18"/></svg>';

// The tank level the machine needs: the minimum from Settings, or the machine's own refill level when that is higher.
export function waterNeeded() {
  const refill = state.tank.refillMm == null ? 0 : tankMl(state.tank.refillMm, prefs.tankOffsetMm) || 0;
  return Math.max(prefs.minTankMl, refill);
}

// Below what is needed, or the machine itself says it needs water (its refill state).
export function outOfWater() {
  if (BUSY.has(state.machine.state)) return false;
  const ml = state.tank.ml;
  return state.machine.state === 'needsWater' || (ml != null && ml < waterNeeded());
}

let html = null;
export function patchNoWater(el) {
  const on = outOfWater();
  if (!on) { if (!el.hidden) { el.hidden = true; el.innerHTML = ''; html = null; } return; }
  const ml = state.tank.ml, min = waterNeeded(), full = min / 0.6;
  const bar = ml != null && ml < min;
  const h = `<div class="nwcard" role="alertdialog" aria-modal="true" aria-label="Out of water">${DROP}
    <h2>Out of water</h2>
    <p>Fill the water tank to carry on.<br>This closes by itself once the machine has enough water.</p>
    ${bar ? `<div class="nwbar"><div class="nwlab"><span>In the tank</span><span>Needs at least</span></div>
      <div class="nwtrack"><div class="nwfill" style="width:${Math.min(100, (ml / full) * 100).toFixed(1)}%"></div><div class="nwmin" style="left:60%"></div></div>
      <div class="nwnum mono"><span>${fx(ml, 0)}<small> ml</small></span><span>${fx(min, 0)}<small> ml</small></span></div></div>` : ''}</div>`;
  if (html !== h) { html = h; el.innerHTML = h; }
  el.hidden = false;
}
