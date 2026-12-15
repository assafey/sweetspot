// Step 1: coffee, grind, dose, yield, profile, readiness.

import { state, prefs } from '../store.js';
import { actions, readiness } from '../controller.js';
import { esc, fx, icon, gestures } from '../util.js';
import { profilePreview } from './chart.js';
import { openSheet } from './overlays.js';

let query = '';

export function setupKey() {
  const ctx = (state.workflow && state.workflow.context) || {};
  return JSON.stringify([state.beans.map((b) => [b.id, b.ageDays]), state.selectedBeanId, state.selectedProfileId, state.yieldFromProfile, query, ctx.grinderSetting, ctx.targetDoseWeight, ctx.targetYield,
    state.workflow && state.workflow.profile && state.workflow.profile.title, state.quickProfiles, state.profiles.length]);
}

export function renderSetup(el) {
  const ctx = (state.workflow && state.workflow.context) || {};
  const chosen = state.profiles.find((p) => p.id === state.selectedProfileId);
  const q = query.trim().toLowerCase();
  const beans = state.beans.filter((b) => !q || `${b.name} ${b.roaster}`.toLowerCase().includes(q));
  const dose = ctx.targetDoseWeight, yld = ctx.targetYield;
  const quick = state.quickProfiles.map((id) => state.profiles.find((p) => p.id === id)).filter(Boolean);

  el.innerHTML = `
  <div class="setup">
    <section class="beans">
      <div class="row">
        <h1>Which coffee?</h1>
        <button class="btn ghost" style="height:44px;font-size:14px" data-act="add-coffee">${icon.plus}Add coffee</button>
      </div>
      <label class="row card" style="padding:0 14px;height:46px;border-radius:12px;justify-content:flex-start;gap:10px;color:var(--muted)">
        ${icon.search}<input class="search" placeholder="Search coffees" aria-label="Search coffees" value="${esc(query)}"
          style="flex:1;background:transparent;border:0;outline:none;color:var(--text);font-size:15px">
      </label>
      <div class="bean-list">
        ${beans.length ? beans.map((b) => `
          <button class="bean ${b.id === state.selectedBeanId ? 'on' : ''}" data-bean="${esc(b.id)}">
            <span class="row" style="width:100%"><span class="name">${esc(b.name)}</span>
              ${b.ageDays != null ? `<span class="age">roasted ${b.ageDays} d ago</span>` : ''}</span>
            <span class="meta">${esc([b.roaster, b.batch && b.batch.roastLevel, b.processing].filter(Boolean).join(' · '))}</span>
          </button>`).join('')
        : `<div class="empty">${state.beans.length ? 'No coffee matches your search.' : 'No coffees yet. Add the bag you are using now; its roast date lets Sweetspot show how many days it is off roast.'}</div>`}
      </div>
    </section>

    <section class="dial">
      <div class="dial-3">
        <div class="card">
          <div class="row label"><span>Grind</span></div>
          <div class="stepper"><button class="sbtn" data-nudge="grind" data-dir="-1" aria-label="Grind finer">−</button>
            <button class="bigval" data-open="grindDial" aria-label="Open the grind dial">${esc(ctx.grinderSetting || '–')}</button>
            <button class="sbtn" data-nudge="grind" data-dir="1" aria-label="Grind coarser">+</button></div>
          <div class="row" style="font-size:12px;color:var(--muted)"><span>finer</span><span>coarser</span></div>
        </div>
        <div class="card">
          <div class="row label"><span>Dose · g</span><span class="mono">in</span></div>
          <div class="stepper"><button class="sbtn" data-nudge="dose" data-dir="-1" aria-label="Less coffee">−</button>
            <button class="bigval" data-open="doseDrum" aria-label="Open the dose drum">${fx(dose)}</button>
            <button class="sbtn" data-nudge="dose" data-dir="1" aria-label="More coffee">+</button></div>
          <button data-act="dose-scale" style="height:28px;color:var(--green);font-size:12px" data-live="dose-scale">Read from scale</button>
        </div>
        <div class="card">
          <div class="row label"><span>Target yield · g</span><span class="mono" style="color:var(--text)">${dose && yld ? '1:' + (yld / dose).toFixed(2) : yld === 0 ? 'off' : ''}</span></div>
          <div class="stepper"><button class="sbtn" data-nudge="yield" data-dir="-1" aria-label="Less yield">−</button>
            <button class="bigval" data-open="yieldDrum" aria-label="Open the target yield drum">${fx(yld)}</button>
            <button class="sbtn" data-nudge="yield" data-dir="1" aria-label="More yield">+</button></div>
          <div class="ratios">${[2, 2.5, 3].map((r) => `<button class="pill" data-ratio="${r}">1:${r}</button>`).join('')}</div>
          ${yieldNote(yld)}
        </div>
      </div>

      <div class="card quick">
        <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:10px">
          <div class="row"><span class="label">Quick profiles · ${quick.length} of 6 · double-tap a slot to change it</span>
            <button class="pill" data-act="all-profiles">All profiles</button></div>
          <div class="quick-grid">
            ${quick.map((p, i) => `<button class="qslot ${p.id === state.selectedProfileId ? 'on' : ''}" data-slot="${i}" data-pid="${esc(p.id)}"><span>${esc(p.profile.title)}</span><span class="k">${i + 1}</span></button>`).join('')}
            ${quick.length < 6 ? `<button class="qslot add" data-act="add-slot"><span>+ Add profile</span><span class="k">${quick.length + 1}</span></button>` : ''}
          </div>
        </div>
        <div style="width:200px;flex-shrink:0;min-width:0;display:flex;flex-direction:column;gap:6px">
          <div style="font-size:17px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:${chosen ? 'var(--text)' : 'var(--faint)'}">${chosen ? esc(chosen.profile.title) : 'Choose a profile'}</div>
          ${chosen ? profilePreview(chosen.profile) : '<div style="height:92px;border-radius:12px;border:1px dashed var(--line-2)"></div>'}
        </div>
      </div>

      <div class="ready-row">
        <div class="card readiness">
          <div class="label">Ready to brew when everything is green</div>
          <div class="rline" data-live="r-pick"><span>This shot</span><span class="faint" style="font-size:13px"></span><span class="rval"></span></div>
          <div class="rline" data-live="r-group"><span>Group head</span><span class="bar"><i></i></span><span class="rval"></span></div>
          <div class="rline" data-live="r-tank"><span>Water tank</span><span class="bar"><i></i></span><span class="rval"></span></div>
          <div class="rline" data-live="r-scale"><span>Scale</span><span class="faint" style="font-size:13px"></span><span class="rval"></span></div>
          <div class="faint" style="font-size:12px">Minimums: group ${prefs.minGroupTemp}° · water ${prefs.minTankMl} ml${prefs.requireScale ? ' · scale connected' : ''}</div>
        </div>
        <button class="go" data-act="continue" data-live="go">
          <span class="t"><span>Continue to brew</span><span class="ic"></span></span>
          <span class="s"></span>
        </button>
      </div>
    </section>
  </div>`;

  const input = el.querySelector('.search');
  input.addEventListener('input', () => { query = input.value; renderSetup(el); const i = el.querySelector('.search'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); });
  // tap = choose this coffee for the shot; long-press = edit or delete
  el.querySelectorAll('[data-bean]').forEach((b) => gestures(b, {
    tap: () => actions.selectBean(b.dataset.bean),
    longPress: () => openSheet('beanMenu', { id: b.dataset.bean }),
  }));
  el.querySelectorAll('[data-nudge]').forEach((b) => b.addEventListener('click', () => actions.nudge(b.dataset.nudge, +b.dataset.dir)));
  el.querySelectorAll('[data-ratio]').forEach((b) => b.addEventListener('click', () => actions.setRatio(+b.dataset.ratio)));
  // tap = use this profile; double-tap or long-press = put a different profile in this slot
  el.querySelectorAll('[data-slot]').forEach((b) => gestures(b, {
    tap: () => actions.selectProfile(b.dataset.pid),
    doubleTap: () => openSheet('pickProfile', { slot: +b.dataset.slot }),
    longPress: () => openSheet('pickProfile', { slot: +b.dataset.slot }),
  }));
  const on = (act, fn) => { const b = el.querySelector(`[data-act="${act}"]`); b && b.addEventListener('click', fn); };
  on('add-coffee', () => openSheet('addCoffee'));
  el.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => openSheet(b.dataset.open)));
  on('yield-reset', actions.resetYieldToProfile);
  on('add-slot', () => openSheet('pickProfile', { slot: state.quickProfiles.length }));
  on('all-profiles', () => openSheet('pickProfile', {}));
  on('dose-scale', actions.doseFromScale);
  on('continue', actions.continueToBrew);
  patchSetup(el);
}

// Where the target yield comes from: the selected profile, or the user's change.
function yieldNote(yld) {
  const p = state.yieldFromProfile;
  if (!state.selectedProfileId) return '<div class="faint" style="font-size:12px;text-align:center">set by the profile you choose</div>';
  if (!p) return '<div class="faint" style="font-size:12px;text-align:center">profile has no target · yours is used</div>';
  if (Math.abs((yld || 0) - p) < 0.05) return '<div class="faint" style="font-size:12px;text-align:center">from profile · stops here</div>';
  return `<button data-act="yield-reset" style="font-size:12px;color:var(--amber);height:20px">changed · profile ${fx(p)} g · reset</button>`;
}

// Live values (several times a second) without rebuilding the screen.
export function patchSetup(el) {
  const m = state.machine, g = m.groupTemp, target = m.targetGroupTemp || 90;
  const row = (k, pct, cls, text, mid) => {
    const r = el.querySelector(`[data-live="${k}"]`);
    if (!r) return;
    r.className = 'rline ' + cls;
    const bar = r.querySelector('.bar i');
    if (bar) bar.style.width = Math.max(0, Math.min(100, pct)) + '%';
    r.querySelector('.rval').textContent = text;
    if (mid != null) r.children[1].textContent = mid;
  };
  row('r-group', (g / target) * 100, !g ? '' : g < prefs.minGroupTemp ? 'bad' : g < target - 0.5 ? 'warn' : 'ok',
    !g ? '–' : g >= target - 0.5 ? `${fx(g)}° ready` : `${fx(g)}° → ${fx(target, 0)}°`);
  const missing = [!state.selectedBeanId && 'coffee', !state.selectedProfileId && 'profile'].filter(Boolean);
  row('r-pick', 0, missing.length ? 'bad' : 'ok', missing.length ? 'choose' : 'chosen',
    missing.length ? `Choose ${missing.join(' and ')}` : 'coffee and profile');
  const ml = state.tank.ml;
  row('r-tank', ml == null ? 0 : (ml / 1500) * 100, ml == null ? '' : ml < prefs.minTankMl ? 'bad' : 'ok', ml == null ? '–' : `${ml} ml`);
  row('r-scale', 0, state.scale.connected ? 'ok' : 'bad', state.scale.connected ? `${fx(state.scale.weight)} g` : 'off',
    state.scale.connected ? 'connected' : 'not connected');
  const ds = el.querySelector('[data-live="dose-scale"]');
  if (ds) { ds.textContent = state.scale.connected ? `Read from scale · ${fx(state.scale.weight)} g` : 'Scale not connected'; ds.style.color = state.scale.connected ? 'var(--green)' : 'var(--faint)'; }

  const go = el.querySelector('[data-live="go"]');
  if (go) {
    const r = readiness();
    go.disabled = !r.ok;
    go.querySelector('.ic').innerHTML = r.ok ? icon.arrow : icon.lock;
    go.querySelector('.s').textContent = r.ok
      ? (g >= target - 0.5 ? 'Machine is at temperature.' : `Group reaches ${fx(target, 0)}° shortly. Prep the puck meanwhile.`)
      : 'Waiting for: ' + r.reasons.join(', ');
  }
}
