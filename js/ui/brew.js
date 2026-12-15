// Step 2: live shot. Starts from the group head; the chart draws as it runs.

import { state, prefs, savePrefs } from '../store.js';
import { api } from '../api.js';
import { actions, readiness } from '../controller.js';
import { esc, fx, icon } from '../util.js';
import { LINES, drawChart } from './chart.js';

export function brewKey() {
  const ctx = (state.workflow && state.workflow.context) || {};
  return JSON.stringify([ctx, state.workflow && state.workflow.profile && state.workflow.profile.title, prefs.lines, prefs.showGhost, !!state.previousShot, state.connection]);
}

export function renderBrew(el) {
  const ctx = (state.workflow && state.workflow.context) || {};
  const prof = state.workflow && state.workflow.profile;
  const prev = state.previousShot;
  el.innerHTML = `
  <div class="brew">
    <aside class="side">
      <button class="btn" data-act="back" data-live="back" style="height:48px;justify-content:flex-start;gap:10px;flex-shrink:0">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>Back to coffee</button>
      <div class="card" style="display:flex;flex-direction:column;gap:12px">
        <span class="label">This shot</span>
        <div style="font-size:18px;font-weight:600;line-height:1.25">${esc(ctx.coffeeName || 'No coffee selected')}</div>
        <div class="kv">
          <div><div class="k">Grind</div><div class="v">${esc(ctx.grinderSetting || '–')}</div></div>
          <div><div class="k">Ratio</div><div class="v">${ctx.targetDoseWeight && ctx.targetYield ? '1:' + (ctx.targetYield / ctx.targetDoseWeight).toFixed(2) : '–'}</div></div>
          <div><div class="k">Dose</div><div class="v">${fx(ctx.targetDoseWeight)} g</div></div>
          <div><div class="k">Yield</div><div class="v">${ctx.targetYield ? fx(ctx.targetYield) + ' g' : 'off'}</div></div>
        </div>
      </div>
      <div class="card" style="display:flex;flex-direction:column;gap:8px">
        <span class="label">Profile</span>
        <div style="font-size:18px;font-weight:600">${esc(prof ? prof.title : '–')}</div>
        <div class="faint" style="font-size:13px;line-height:1.4">${esc(prof && prof.notes ? prof.notes.slice(0, 90) : '')}</div>
      </div>
      <div class="card row" style="padding:16px 18px">
        <div><div style="font-size:15px;font-weight:500">Stop at weight</div><div class="mono faint" style="font-size:12px">${ctx.targetYield ? fx(ctx.targetYield) + ' g' : 'off'}</div></div>
        <span class="mono" style="font-size:13px;color:${ctx.targetYield ? 'var(--green)' : 'var(--faint)'}">${ctx.targetYield ? 'on' : 'off'}</span>
      </div>
      <div class="readybox" data-live="readybox"><div class="t"></div><div class="s"></div></div>
    </aside>

    <section class="panel">
      <div class="tiles">
        <div class="tile"><div class="k">Time</div><div class="v" data-live="time">0.0<small> s</small></div></div>
        <div class="tile" style="--accent:#3ddc97"><div class="k">Pressure</div><div class="v" data-live="pressure"></div></div>
        <div class="tile" style="--accent:#4c9bff"><div class="k">Water flow</div><div class="v" data-live="flow"></div></div>
        <div class="tile" style="--accent:#f5a524"><div class="k">Cup flow</div><div class="v" data-live="cupflow"></div></div>
        <div class="tile"><div class="k">Weight</div><div class="v" data-live="weight"></div></div>
        <div class="tile" style="--accent:#ff7a7a"><div class="k">Temp</div><div class="v" data-live="temp"></div></div>
      </div>
      <div class="chartcard">
        <div class="legend">
          ${LINES.map((l) => `<button data-line="${l.key}" class="${prefs.lines[l.key] ? '' : 'off'}"><span class="sw" style="--c:${l.color}"></span>${l.label}</button>`).join('')}
          ${state.connection === 'demo' ? '<button data-act="sim" style="border-color:#5a514b">▶ Simulate a shot</button>' : ''}
          <button class="ghost ${prefs.showGhost && prev ? '' : 'off'}" data-act="ghost" ${prev ? '' : 'disabled'}>
            <svg width="18" height="4" aria-hidden="true"><path d="M0 2h18" stroke="currentColor" stroke-width="2" stroke-dasharray="4 3"/></svg>
            ${prev ? 'Previous shot' + (prev.timestamp ? ' · ' + new Date(prev.timestamp).toTimeString().slice(0, 5) : '') : 'No previous shot'}</button>
        </div>
        <div class="chart" data-live="chart"></div>
      </div>
    </section>
  </div>`;

  el.querySelector('[data-act="back"]').addEventListener('click', actions.backToCoffee);
  el.querySelectorAll('[data-line]').forEach((b) => b.addEventListener('click', () => savePrefs({ lines: { ...prefs.lines, [b.dataset.line]: !prefs.lines[b.dataset.line] } })));
  el.querySelector('[data-act="ghost"]').addEventListener('click', () => savePrefs({ showGhost: !prefs.showGhost }));
  const sim = el.querySelector('[data-act="sim"]');
  if (sim) sim.addEventListener('click', () => api.simulateShot && api.simulateShot());
  patchBrew(el);
}

export function patchBrew(el) {
  const m = state.machine, shot = state.shot;
  const set = (k, html) => { const n = el.querySelector(`[data-live="${k}"]`); if (n) n.innerHTML = html; };
  const last = shot && shot.samples.length ? shot.samples[shot.samples.length - 1] : null;
  const yieldTarget = state.workflow && state.workflow.context && state.workflow.context.targetYield;
  set('time', `${fx(last ? last.t : 0)}<small> s</small>`);
  set('pressure', `${fx(m.pressure)}<small> bar</small>`);
  set('flow', `${fx(m.flow)}<small> ml/s</small>`);
  set('cupflow', state.scale.connected ? `${fx(state.scale.weightFlow)}<small> g/s</small>` : '–');
  set('weight', state.scale.connected ? `${fx(last && last.weight != null ? last.weight : state.scale.weight)}<small>${yieldTarget ? ' /' + fx(yieldTarget) : ' g'}</small>` : '–');
  set('temp', `${fx(m.mixTemp)}<small> °C</small>`);

  const back = el.querySelector('[data-live="back"]');
  if (back) back.disabled = !!shot, back.style.opacity = shot ? '.4' : ''; // not while a shot is running
  const box = el.querySelector('[data-live="readybox"]');
  if (box) {
    const r = readiness();
    const brewing = m.state === 'espresso';
    box.className = 'readybox ' + (brewing ? 'brewing' : r.ok ? '' : 'notready');
    box.querySelector('.t').innerHTML = brewing ? (m.substate === 'preinfusion' ? 'Preinfusion' : 'Pouring') : r.ok ? icon.check + ' Ready to brew' : 'Not ready yet';
    box.querySelector('.s').textContent = brewing ? 'Stops automatically at the target weight.' : r.ok ? 'Start the shot from the group head.' : 'Waiting for: ' + r.reasons.join(', ');
  }

  const chart = el.querySelector('[data-live="chart"]');
  if (chart) {
    drawChart(chart, {
      series: shot ? shot.samples : [],
      ghost: prefs.showGhost && state.previousShot ? state.previousShot.samples : null,
      lines: prefs.lines,
      message: shot ? '' : 'Start the shot from the group head · lines draw live',
    });
  }
}
