// Header: menu, Tare, Flush / Hot water / Steam (tap = run here, double-tap = settings),
// shot steps, and status chips.

import { state, prefs } from '../store.js';
import { actions } from '../controller.js';
import { toast, gestures, icon, fx } from '../util.js';
import { openDrawer, openSheet } from './overlays.js';

const STEPS = [['setup', '1 · Coffee'], ['brew', '2 · Brew'], ['taste', '3 · Taste']];
const RUN_LABEL = { flush: 'Stop flush', water: 'Stop water', steam: 'Stop steam' };
const NAME = { flush: 'Flush', water: 'Hot water', steam: 'Steam' };

const isBrewing = () => !!state.shot || state.machine.state === 'espresso';

export function mountHeader(el) {
  el.innerHTML = `
    <button class="hbtn icon" data-id="menu" aria-label="Open menu">${icon.menu}</button>
    <button class="hbtn" data-id="tare">${icon.tare}Tare</button>
    <button class="hbtn" data-id="flush" title="Tap to flush · double-tap for settings">${icon.flush}<span>Flush</span></button>
    <button class="hbtn" data-id="water" title="Tap to pour · double-tap for settings">${icon.water}<span>Hot water</span></button>
    <button class="hbtn" data-id="steam" title="Tap to steam · double-tap for settings">${icon.steam}<span>Steam</span></button>
    <nav class="steps" aria-label="Shot steps">${STEPS.map(([k, l]) => `<span data-view="${k}">${l}</span>`).join('')}</nav>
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

export function updateHeader(el) {
  const m = state.machine;
  for (const kind of ['water', 'steam', 'flush']) {
    const b = el.querySelector(`[data-id="${kind}"]`);
    // Follows the machine, so it lights up however it was started (tablet or group head).
    const running = state.running === kind;
    b.classList.toggle('running', running);
    b.querySelector('span').textContent = running ? RUN_LABEL[kind] : NAME[kind];
  }
  // during a shot the screen is locked: no menu, no other actions, no settings
  const brewing = !!state.shot || m.state === 'espresso';
  for (const id of ['menu', 'tare', 'flush', 'water', 'steam']) {
    const b = el.querySelector(`[data-id="${id}"]`);
    b.disabled = brewing;
    b.classList.toggle('locked', brewing);
  }
  // steps are a progress indicator only; you move with the buttons on each screen
  el.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === state.view));
  el.querySelector('.steps').setAttribute('aria-label', `Step ${STEPS.findIndex(([k]) => k === state.view) + 1} of 3`);

  const chip = (k, value, cls) => {
    const c = el.querySelector(`[data-chip="${k}"]`);
    c.querySelector('.v').textContent = value;
    c.className = 'chip ' + cls;
  };
  const g = m.groupTemp;
  chip('group', g ? fx(g) + '°' : '–', !g ? '' : g < prefs.minGroupTemp ? 'bad' : g < (m.targetGroupTemp || 90) - 0.5 ? 'warn' : 'ok');
  chip('water', m.mixTemp ? fx(m.mixTemp) + '°' : '–', !m.mixTemp ? '' : m.mixTemp >= 85 ? 'ok' : 'warn');
  const ml = state.tank.ml;
  chip('tank', ml == null ? '–' : ml + ' ml', ml == null ? '' : ml < prefs.minTankMl ? 'bad' : 'ok');
  chip('scale', state.scale.connected ? fx(state.scale.weight) + ' g' : 'off', state.scale.connected ? 'ok' : 'bad');
}
