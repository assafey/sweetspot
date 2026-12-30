// Step 2: live shot. Starts from the group head; the chart draws as it runs.

import { state, prefs, savePrefs, emit } from '../store.js';
import { api } from '../api.js';
import { actions, readiness } from '../controller.js';
import { esc, fx, icon, tv, tunit } from '../util.js';
import { LINES, drawChart } from './chart.js';
import { TIME_WINDOW, timeWindow, pauseTime, GOAL_KEYS, goalsFor, setGoal, expectedPeak, hasOverrides, isOverride, resetGoals } from '../goals.js';

export function brewKey() {
  const ctx = (state.workflow && state.workflow.context) || {};
  return JSON.stringify([ctx, state.goals, state.workflow && state.workflow.profile && state.workflow.profile.title, prefs.lines, prefs.showGhost, !!state.previousShot, state.selectedBeanId, state.grindRpm, state.connection]);
}

export function renderBrew(el) {
  const ctx = (state.workflow && state.workflow.context) || {};
  const prof = state.workflow && state.workflow.profile;
  const prev = state.previousShot;
  const rpm = state.selectedBeanId ? state.grindRpm[state.selectedBeanId] : null;
  el.innerHTML = `
  <div class="brew">
    <aside class="side">
      <button class="btn" data-act="back" data-live="back" style="height:48px;justify-content:flex-start;gap:10px;flex-shrink:0">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>Back to brew setup</button>
      <div class="card" style="display:flex;flex-direction:column;gap:10px;padding:16px">
        <span class="label">This shot</span>
        <div style="font-size:17px;font-weight:600;line-height:1.25">${esc(ctx.coffeeName || 'No coffee selected')}</div>
        <div class="faint" style="font-size:13px;margin-top:-6px">${esc(prof ? prof.title : '–')}${ctx.targetYield ? ' · stops at ' + fx(ctx.targetYield) + ' g' : ''}</div>
        <div class="kv">
          <div><div class="k">Grind</div><div class="v">${esc(ctx.grinderSetting || '–')}</div></div>
          <div><div class="k">Rpm</div><div class="v" data-rpm>${rpm == null ? '–' : rpm}</div></div>
          <div><div class="k">Dose</div><div class="v">${fx(ctx.targetDoseWeight)} g</div></div>
          <div><div class="k">Yield</div><div class="v">${ctx.targetYield ? fx(ctx.targetYield) + ' g' : 'off'}</div></div>
          <div><div class="k">Ratio</div><div class="v">${ctx.targetDoseWeight && ctx.targetYield ? '1:' + (ctx.targetYield / ctx.targetDoseWeight).toFixed(2) : '–'}</div></div>
        </div>
      </div>
      <div class="card goals" style="display:flex;flex-direction:column;gap:2px;padding:14px 16px">
        <div class="row"><span class="label">Goals</span>${hasOverrides(prof) ? '<button class="linkbtn" data-act="goalreset">Reset to profile</button>' : '<span class="faint" style="font-size:11px">from the profile</span>'}</div>
        ${GOAL_KEYS.map((d) => `<div class="grow" data-goal="${d.key}">
          <span class="gname">${d.label}</span>
          <button class="sbtn xs" data-g="${d.key}" data-dir="-1" aria-label="Less ${d.label}">−</button>
          <span class="mono gval${isOverride(prof, d.key) ? ' mine' : ''}"${d.key === 'time' ? ' data-gtime="1"' : ''}>${d.key === 'time' && !isOverride(prof, 'time') ? TIME_WINDOW.join('–') : goalsFor(prof)[d.key].toFixed(d.digits)}<small> ${d.unit}</small></span>
          <button class="sbtn xs" data-g="${d.key}" data-dir="1" aria-label="More ${d.label}">+</button>
          <span class="glive mono" data-glive="${d.key}"></span></div>`).join('')}
        <div class="grow" data-goal="peak"><span class="gname">Peak pressure</span><span class="mono gval" style="grid-column:2 / span 3;text-align:center">${expectedPeak(prof) != null ? fx(expectedPeak(prof)) + '<small> bar</small>' : '–'}</span><span class="glive mono" data-glive="peak"></span></div>
        <div class="faint" style="font-size:11px;margin-top:4px">Read from ${esc(prof ? prof.title : 'the profile')}. Amber values are ones you changed.</div>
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
  const gr = el.querySelector('[data-act="goalreset"]');
  if (gr) gr.addEventListener('click', () => { if (!state.shot) { resetGoals(prof); emit(); } });
  el.querySelectorAll('[data-g]').forEach((b) => b.addEventListener('click', () => {
    if (state.shot) return; // goals are set before the shot
    const d = GOAL_KEYS.find((x) => x.key === b.dataset.g);
    const v = goalsFor(prof)[d.key] + +b.dataset.dir * d.step;
    setGoal(prof, d.key, +Math.min(d.max, Math.max(d.min, v)).toFixed(d.digits));
    emit();
  }));
  el.querySelectorAll('[data-line]').forEach((b) => b.addEventListener('click', () => savePrefs({ lines: { ...prefs.lines, [b.dataset.line]: !prefs.lines[b.dataset.line] } })));
  el.querySelector('[data-act="ghost"]').addEventListener('click', () => savePrefs({ showGhost: !prefs.showGhost }));
  const sim = el.querySelector('[data-act="sim"]');
  if (sim) sim.addEventListener('click', () => api.simulateShot && api.simulateShot());
  patchBrew(el);
}

export function patchBrew(el) {
  const m = state.machine, shot = state.shot;
  // only touch the page when a value really changed (this runs 10× a second)
  const set = (k, html) => { const n = el.querySelector(`[data-live="${k}"]`); if (n && n._html !== html) { n.innerHTML = html; n._html = html; } };
  const last = shot && shot.samples.length ? shot.samples[shot.samples.length - 1] : null;
  const yieldTarget = state.workflow && state.workflow.context && state.workflow.context.targetYield;
  // the clock stops when the pour is done, even if the machine lingers in the shot
  const done = shot && shot.samples.find((x) => x.substate === 'pouringDone');
  const shotT = done ? done.t : last ? last.t : 0;
  set('time', `${fx(shotT)}<small> s</small>`);
  set('pressure', `${fx(m.pressure)}<small> bar</small>`);
  set('flow', `${fx(m.flow)}<small> ml/s</small>`);
  set('cupflow', state.scale.connected ? `${fx(state.scale.weightFlow)}<small> g/s</small>` : '–');
  set('weight', state.scale.connected ? `${fx(last && last.weight != null ? last.weight : state.scale.weight)}<small>${yieldTarget ? ' /' + fx(yieldTarget) : ' g'}</small>` : '–');
  set('temp', `${fx(tv(m.mixTemp))}<small> ${tunit()}</small>`);

  const back = el.querySelector('[data-live="back"]');
  if (back) back.disabled = !!shot, back.style.opacity = shot ? '.4' : ''; // not while a shot is running
  const box = el.querySelector('[data-live="readybox"]');
  if (box) {
    const r = readiness();
    const brewing = m.state === 'espresso';
    box.className = 'readybox ' + (brewing ? 'brewing' : r.ok ? '' : 'notready');
    const t = box.querySelector('.t'), th = brewing ? (m.substate === 'preinfusion' ? 'Preinfusion' : m.substate === 'pouring' ? 'Pouring' : 'Getting ready') : r.ok ? icon.check + ' Ready to brew' : 'Not ready yet';
    if (t._html !== th) { t.innerHTML = th; t._html = th; }
    box.querySelector('.s').textContent = brewing ? (m.substate === 'preparingForShot' ? 'Heating the water and taring the scale.' : 'Stops automatically at the target weight.') : r.ok ? 'Start the shot from the group head.' : 'Waiting for: ' + r.reasons.join(', ');
  }

  // live progress against the goals while the shot runs
  el.querySelectorAll('[data-g]').forEach((b) => { b.disabled = !!shot; });
  const prof = state.workflow && state.workflow.profile;
  const g = goalsFor(prof);
  const live = (k, txt, cls) => { const n = el.querySelector(`[data-glive="${k}"]`); if (n) { n.textContent = txt; n.className = 'glive mono ' + (cls || ''); } };
  if (shot && last) {
    const pour = shot.samples.find((x) => x.substate === 'pouring');
    const cup = shot.samples.some((x) => x.weight != null); // scale connected: until 0.5 g is in the cup
    const first = cup ? shot.samples.find((x) => x.weight > 0.5) : pour;
    const pre = first ? first.t : last.t;
    live('preinfusion', fx(pre), first ? (Math.abs(pre - g.preinfusion) <= 2 ? 'ok' : 'off') : pre > g.preinfusion + 2 ? 'off' : '');
    const gt = el.querySelector('[data-gtime]');
    if (gt && !isOverride(prof, 'time')) { const w = timeWindow(pauseTime(shot.samples)).join('–'); if (gt._w !== w) { gt._w = w; gt.innerHTML = `${w}<small> s</small>`; } }
    live('time', fx(shotT), shotT > (isOverride(prof, 'time') ? g.time + 3 : timeWindow(pauseTime(shot.samples))[1]) ? 'off' : '');
    const drops = shot.samples.find((x) => x.weight != null && x.weight > 0.5);
    const cf = drops && last.weight != null && last.t - drops.t > 2 ? last.weight / (last.t - drops.t) : null;
    live('cupFlow', cf != null ? cf.toFixed(1) : '', cf == null ? '' : Math.abs(cf - g.cupFlow) <= 0.3 ? 'ok' : 'off');
    const pk = Math.max(...shot.samples.map((x) => x.pressure || 0));
    const ep = expectedPeak(prof);
    live('peak', fx(pk), ep == null ? '' : pk > ep + 1 ? 'off' : Math.abs(pk - ep) <= 1 ? 'ok' : '');
  } else ['preinfusion', 'time', 'cupFlow', 'peak'].forEach((k) => live(k, ''));

  const chart = el.querySelector('[data-live="chart"]');
  if (chart) {
    drawChart(chart, {
      series: shot ? shot.samples : [],
      ghost: prefs.showGhost && state.previousShot ? state.previousShot.samples : null,
      lines: prefs.lines,
      steps: state.workflow && state.workflow.profile && state.workflow.profile.steps,
      message: shot ? '' : 'Start the shot from the group head · lines draw live',
    });
  }
}
