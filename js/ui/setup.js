// Steps 1 and 2: coffee selection, then brew setup (grind, dose, yield, profile, goals, readiness).

import { state, prefs } from '../store.js';
import { actions, readiness } from '../controller.js';
import { esc, fx, icon, gestures, tdeg, fmtDate } from '../util.js';
import { profilePreview } from './chart.js';
import { openSheet } from './overlays.js';
import { tagOf } from '../tags.js';
import { dialIn, evaluate } from '../goals.js';
import { bagHtml } from '../bag.js';
import { dueItems, progress, fmtUsed } from '../maint.js';

let query = '';

const rpmNow = () => (state.selectedBeanId ? state.grindRpm[state.selectedBeanId] : null) ?? null;

export function setupKey() {
  const ctx = (state.workflow && state.workflow.context) || {};
  return JSON.stringify([sortBy, activeFilter(), dueItems().map((i) => i.key), state.beans.map((b) => [b.id, b.ageDays]), prefs.showBagLeft, prefs.bagLowG, state.bagLeft, state.bagTotal, state.lastByBean, state.coffeeTags, state.recipe, state.filled, state.selectedBeanId, state.grindRpm, state.selectedProfileId, state.yieldFromProfile, query, ctx.grinderSetting, ctx.targetDoseWeight, ctx.targetYield,
    state.workflow && state.workflow.profile && state.workflow.profile.title, state.quickProfiles, state.profiles.length, state.lastInfo, state.goals]);
}

const ago = (iso) => {
  const d = (Date.now() - new Date(iso)) / 86400000;
  return d < 1 ? 'today' : d < 2 ? 'yesterday' : `${Math.floor(d)} days ago`;
};
function lastLine(s) {
  const c = (s && s.workflow && s.workflow.context) || {}, p = s && s.workflow && s.workflow.profile;
  if (!p) return '<span class="new">New · no shots yet</span>';
  return `<span>${esc(p.title)}</span>${c.grinderSetting ? `<span>grind <b class="mono">${esc(c.grinderSetting)}</b></span>` : ''}${c.targetDoseWeight ? `<span class="mono">${fx(c.targetDoseWeight)}→${fx(c.targetYield)} g</span>` : ''}<span class="faint">${ago(s.timestamp)}</span>`;
}

// Step 1a: only the coffees. Choosing one loads its last recipe.
// Coffee order on the selection screen: most recently brewed first (then
// coffees never brewed, freshest roast first), or by name, or by roast date.
let sortBy = (() => { try { return localStorage.getItem('sweetspot.coffeeSort') || 'recent'; } catch { return 'recent'; } })();
// Tag filter: 'all', a tag id, or 'none' (coffees without a tag). Remembered like the sort.
let tagFilter = (() => { try { return localStorage.getItem('sweetspot.coffeeTag') || 'all'; } catch { return 'all'; } })();
const activeFilter = () => (tagFilter === 'all' || tagFilter === 'none' || state.coffeeTags.tags.some((t) => t.id === tagFilter) ? tagFilter : 'all');
const matchesTag = (b) => { const f = activeFilter(); return f === 'all' || (f === 'none' ? !tagOf(state.coffeeTags, b.id) : state.coffeeTags.owners[b.id] === f); };
const lastAt = (b) => { const s = state.lastByBean[b.id]; return s ? new Date(s.timestamp).getTime() : 0; };
const roastAt = (b) => (b.batch && b.batch.roastDate ? new Date(b.batch.roastDate).getTime() : 0);
function sorted(list) {
  const a = list.slice();
  if (sortBy === 'name') return a.sort((x, y) => x.name.localeCompare(y.name));
  if (sortBy === 'roast') return a.sort((x, y) => roastAt(y) - roastAt(x));
  return a.sort((x, y) => lastAt(y) - lastAt(x) || roastAt(y) - roastAt(x));
}

function renderPicker(el) {
  const q = query.trim().toLowerCase();
  const beans = sorted(state.beans.filter((b) => matchesTag(b) && (!q || `${b.name} ${b.roaster}`.toLowerCase().includes(q))));
  const nOf = (f) => state.beans.filter((b) => (f === 'none' ? !tagOf(state.coffeeTags, b.id) : state.coffeeTags.owners[b.id] === f)).length;
  const filterRow = state.coffeeTags.tags.length ? `<div class="tagrow" style="margin-top:-4px">
      <button class="tchip none${activeFilter() === 'all' ? ' on' : ''}" data-tagfilter="all">All <span class="mono faint">${state.beans.length}</span></button>
      ${state.coffeeTags.tags.map((t) => `<button class="tchip tg-${t.color}${activeFilter() === t.id ? ' on' : ''}" data-tagfilter="${esc(t.id)}"><span class="otag" style="background:none;padding:0"><i></i>${esc(t.name)}</span> <span class="mono" style="opacity:.7;font-weight:500">${nOf(t.id)}</span></button>`).join('')}
      <button class="tchip none${activeFilter() === 'none' ? ' on' : ''}" data-tagfilter="none">No tag <span class="mono faint">${nOf('none')}</span></button></div>` : '';
  el.innerHTML = `
  <div class="picker">
    <div class="row" style="gap:16px">
      <h1>Which coffee?</h1>
      <label class="row card" style="flex:1;max-width:420px;padding:0 14px;height:48px;border-radius:12px;justify-content:flex-start;gap:10px;color:var(--muted)">
        ${icon.search}<input class="search" placeholder="Search coffees" aria-label="Search coffees" value="${esc(query)}"
          style="flex:1;background:transparent;border:0;outline:none;color:var(--text);font-size:15px"></label>
      <span class="seg sortseg">${[['recent', 'Recent'], ['name', 'A–Z'], ['roast', 'Freshest']].map(([k, n]) => `<button class="${sortBy === k ? 'on' : ''}" data-sort="${k}">${n}</button>`).join('')}</span>
      <button class="btn primary" style="height:48px" data-act="add-coffee">${icon.plus}Add coffee</button>
    </div>
    ${dueItems().length ? `<div class="duebar">${icon.bulb}<span>${dueItems().map((i) => `<b>${i.name}</b> is due (${fmtUsed(progress(i.key))})`).join(' · ')}</span><button data-act="maint">Open maintenance</button></div>` : ''}
    ${filterRow}
    <div class="pscroll">
    <div class="pgrid">
      ${beans.map((b) => { const tg = tagOf(state.coffeeTags, b.id); return `
        <button class="pcard${tg ? ' owned tg-' + tg.color : ''}" data-bean="${esc(b.id)}">
          <span class="row" style="width:100%;align-items:flex-start;gap:10px"><span class="name">${esc(b.name)}</span>
            ${b.ageDays != null ? `<span class="age">${b.ageDays} d off roast</span>` : ''}${tg ? `<span class="otag"><i></i>${esc(tg.name)}</span>` : ''}</span>
          <span class="meta">${esc([b.roaster, b.batch && b.batch.roastLevel, b.processing].filter(Boolean).join(' · '))}</span>
          ${bagLine(b)}
          <span class="last">${lastLine(state.lastByBean[b.id])}</span>
        </button>`; }).join('')}
      <button class="pcard add" data-act="add-coffee2">${icon.plus}<span>Add a coffee</span><span class="faint" style="font-size:13px">Scan the bag, paste a link or type it</span></button>
    </div>
    ${!beans.length && state.beans.length ? '<div class="empty">No coffee matches your search or tag.</div>' : ''}
    <div class="faint" style="font-size:13px">Tap a coffee to load the recipe from its last shot. Hold a coffee to edit or delete it.</div>
    </div>
  </div>`;
  const input = el.querySelector('.search');
  input.addEventListener('input', () => { query = input.value; renderPicker(el); const i = el.querySelector('.search'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); });
  el.querySelectorAll('[data-bean]').forEach((b) => gestures(b, {
    tap: () => actions.selectBean(b.dataset.bean),
    longPress: () => openSheet('beanMenu', { id: b.dataset.bean }),
  }));
  el.querySelectorAll('[data-sort]').forEach((b) => b.addEventListener('click', () => {
    sortBy = b.dataset.sort;
    try { localStorage.setItem('sweetspot.coffeeSort', sortBy); } catch { /* keep in memory */ }
    renderPicker(el);
  }));
  el.querySelectorAll('[data-tagfilter]').forEach((b) => b.addEventListener('click', () => {
    tagFilter = b.dataset.tagfilter;
    try { localStorage.setItem('sweetspot.coffeeTag', tagFilter); } catch { /* keep in memory */ }
    renderPicker(el);
  }));
  const mb = el.querySelector('[data-act="maint"]');
  if (mb) mb.addEventListener('click', () => openSheet('settings', { tab: 'machine', sec: 'MAINTENANCE' }));
  el.querySelectorAll('[data-act="add-coffee"],[data-act="add-coffee2"]').forEach((b) => b.addEventListener('click', () => openSheet('addCoffee')));
}

function recipeBanner() {
  const r = state.recipe;
  if (!r) return '';
  if (r.kind === 'loading') return '<div class="recipe"><span class="spin"></span> Loading the last recipe for this coffee…</div>';
  if (r.kind === 'new') return '<div class="recipe new"><b>New coffee.</b> Choose a profile and set grind, dose and target yield. Next time they load by themselves.</div>';
  if (r.again) return `<div class="recipe"><b>Brewing again</b> the shot from ${new Date(r.date).toLocaleDateString()} · ${esc(r.profileTitle)}</div>`;
  if (!r.nextGrind) return ''; // the coffee card on the left shows the last shot
  return `<div class="recipe"><b>From your last shot</b> of this coffee, ${ago(r.date)} · ${esc(r.profileTitle)}${r.nextGrind ? ' · <span style="color:var(--amber)">grind from the dial-in hint</span>' : ''}</div>`;
}

export function renderSetup(el) {
  if (!state.selectedBeanId) return renderPicker(el);
  const ctx = (state.workflow && state.workflow.context) || {};
  const chosen = state.profiles.find((p) => p.id === state.selectedProfileId);
  const dose = ctx.targetDoseWeight, yld = ctx.targetYield;
  const quick = state.quickProfiles.map((id) => state.profiles.find((p) => p.id === id)).filter(Boolean);

  el.innerHTML = `
  <div class="setup">
    <section class="beans">
      <button class="btn" data-act="all-coffees" style="height:48px;justify-content:flex-start;gap:10px;flex-shrink:0">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>Back to coffee selection</button>
      ${chosenCard()}
    </section>

    <section class="dial">
      ${recipeBanner()}
      <div class="dial-3">
        <div class="card">
          <div class="row label"><span>Grind</span><button class="mono" data-open="grindDial" aria-label="Open the grind dial to set the grinder speed" style="height:28px;padding:0 10px;border-radius:14px;background:var(--surface-3);color:var(--text);font-size:13px">${rpmNow() == null ? '–' : rpmNow()} <small>rpm</small></button></div>
          <div class="stepper"><button class="sbtn" data-nudge="grind" data-dir="-1" aria-label="Grind finer">−</button>
            <button class="bigval${unset('grind')}" data-open="grindDial" aria-label="Open the grind dial">${state.filled.grind || !isNew() ? esc(ctx.grinderSetting || '–') : '–'}</button>
            <button class="sbtn" data-nudge="grind" data-dir="1" aria-label="Grind coarser">+</button></div>
          <div class="row" style="font-size:12px;color:var(--muted)"><span>finer</span><span>coarser</span></div>
          ${(() => { const a = grindAdvice(); return a ? `<div class="grindadv${a.warn ? ' warn' : ''}">${a.lines.map((l) => `<span>${l}</span>`).join('')}</div>` : ''; })()}
        </div>
        <div class="card">
          <div class="row label"><span>Dose · g</span><span class="mono">in</span></div>
          <div class="stepper"><button class="sbtn" data-nudge="dose" data-dir="-1" aria-label="Less coffee">−</button>
            <button class="bigval${unset('dose')}" data-open="doseDrum" aria-label="Open the dose drum">${dose ? fx(dose) : '–'}</button>
            <button class="sbtn" data-nudge="dose" data-dir="1" aria-label="More coffee">+</button></div>
          <button data-act="dose-scale" style="height:28px;color:var(--green);font-size:12px" data-live="dose-scale">Read from scale</button>
        </div>
        <div class="card">
          <div class="row label"><span>Target yield · g</span><span class="mono" style="color:var(--text)">${dose && yld ? '1:' + (yld / dose).toFixed(2) : yld === 0 && !isNew() ? 'off' : ''}</span></div>
          <div class="stepper"><button class="sbtn" data-nudge="yield" data-dir="-1" aria-label="Less yield">−</button>
            <button class="bigval${unset('yield')}" data-open="yieldDrum" aria-label="Open the target yield drum">${yld ? fx(yld) : '–'}</button>
            <button class="sbtn" data-nudge="yield" data-dir="1" aria-label="More yield">+</button></div>
          <div class="ratios">${[2, 2.5, 3].map((r) => `<button class="pill" data-ratio="${r}">1:${r}</button>`).join('')}</div>
          ${yieldNote(yld)}
        </div>
      </div>

      <div class="card favs">
        <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:10px">
          <div class="row"><span class="label">Favorite profiles · ${quick.length} of 6 · double-tap a slot to change it</span>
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
          <div class="faint" style="font-size:12px">Minimums: group ${tdeg(prefs.minGroupTemp)} · water ${prefs.minTankMl} ml${prefs.requireScale ? ' · scale connected' : ''}</div>
        </div>
        <button class="go" data-act="continue" data-live="go">
          <span class="t"><span>Continue to brew</span><span class="ic"></span></span>
          <span class="s"></span>
        </button>
      </div>
    </section>
  </div>`;

  el.querySelectorAll('[data-nudge]').forEach((b) => b.addEventListener('click', () => actions.nudge(b.dataset.nudge, +b.dataset.dir)));
  el.querySelectorAll('[data-ratio]').forEach((b) => b.addEventListener('click', () => actions.setRatio(+b.dataset.ratio)));
  // tap = use this profile; double-tap = put a different profile in this slot; long-press = drag to a new place
  el.querySelectorAll('[data-slot]').forEach((b) => gestures(b, {
    tap: () => actions.selectProfile(b.dataset.pid),
    doubleTap: () => openSheet('pickProfile', { slot: +b.dataset.slot }),
    longPress: () => dragSlot(el, b),
  }));
  const on = (act, fn) => { const b = el.querySelector(`[data-act="${act}"]`); b && b.addEventListener('click', fn); };
  on('add-coffee', () => openSheet('addCoffee'));
  on('all-coffees', actions.clearBean);
  el.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => openSheet(b.dataset.open)));
  on('yield-reset', actions.resetYieldToProfile);
  on('add-slot', () => openSheet('pickProfile', { slot: state.quickProfiles.length }));
  on('all-profiles', () => openSheet('pickProfile', {}));
  on('dose-scale', actions.doseFromScale);
  on('continue', actions.continueToBrew);
  patchSetup(el);
}

// Long-press a favorite, then drag: it is inserted at the new place and the others shift along.
function dragSlot(el, slotEl) {
  const slots = [...el.querySelectorAll('.qslot[data-slot]')];
  const from = +slotEl.dataset.slot;
  if (slots.length < 2) return;
  const rects = slots.map((b) => b.getBoundingClientRect());
  const r0 = rects[from];
  const ghost = slotEl.cloneNode(true);
  ghost.classList.add('qghost');
  ghost.style.cssText = `left:${r0.left}px;top:${r0.top}px;width:${r0.width}px;height:${r0.height}px`;
  document.body.appendChild(ghost);
  slotEl.classList.add('lifted');
  slots.forEach((b) => b.classList.add('shifting'));
  let to = from, ox = null, oy = null;
  const layout = () => {
    const order = slots.map((_, i) => i);
    order.splice(to, 0, order.splice(from, 1)[0]); // order[newPlace] = old index
    order.forEach((old, place) => {
      if (old === from) return;
      const a = rects[old], b = rects[place];
      slots[old].style.transform = `translate(${b.left - a.left}px,${b.top - a.top}px)`;
    });
    const a = rects[from], b = rects[to];
    slotEl.style.transform = `translate(${b.left - a.left}px,${b.top - a.top}px)`;
  };
  const move = (e) => {
    if (ox == null) { ox = e.clientX - r0.left; oy = e.clientY - r0.top; }
    ghost.style.left = `${e.clientX - ox}px`;
    ghost.style.top = `${e.clientY - oy}px`;
    let best = to, bd = Infinity;
    rects.forEach((r, i) => {
      const d = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
      if (d < bd) { bd = d; best = i; }
    });
    if (best !== to) { to = best; layout(); }
  };
  const end = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    ghost.remove();
    slots.forEach((b) => { b.classList.remove('shifting', 'lifted'); b.style.transform = ''; });
    if (to !== from) actions.moveQuickSlot(from, to);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
  if (navigator.vibrate) try { navigator.vibrate(15); } catch (e) { /* no haptics */ }
}

// The coffee chosen for this shot (the list is on the coffee selection screen).
// The last shot of this coffee, with its numbers (the same ones Taste showed).
const lastMetrics = (s) => (state.lastInfo && s && state.lastInfo.shotId === s.id ? state.lastInfo.metrics : null);

function lastShotPanel(s, c, p, stars) {
  const m = lastMetrics(s) || {};
  const rpm = s.annotations && s.annotations.extras && s.annotations.extras.sweetspot && s.annotations.extras.sweetspot.rpm;
  const tr = m.time != null ? evaluate(m, p).find((r) => r.key === 'time') : null;
  const late = tr && tr.status !== 'ok' && tr.status !== 'na';
  const cell = (k, v, unit = '', cls = '') => `<div><small>${k}</small><b class="mono${cls}">${v}${v !== '–' && unit ? `<i>${unit}</i>` : ''}</b></div>`;
  return `<div class="clast"><span class="label">Last shot · ${ago(s.timestamp)} · ${esc(p.title)}${stars ? ` <span style="color:var(--amber)">${stars}</span>` : ''}</span>
    <div class="lastgrid">${cell('Grind', c.grinderSetting ? esc(c.grinderSetting) : '–')}${cell('Rpm', rpm ? rpm : '–')}
      ${cell('Dose', c.targetDoseWeight ? fx(c.targetDoseWeight) : '–', 'g')}${cell('Target yield', c.targetYield ? fx(c.targetYield) : '–', 'g')}
      ${cell('Actual yield', m.yield != null ? fx(m.yield) : '–', 'g')}${cell('Shot time', m.time != null ? fx(m.time, 0) : '–', 's', late ? ' warn' : '')}</div></div>`;
}

// What to do with the grind, from the coffee's last shot. Only when this shot is
// repeated (same profile, dose and target yield, grind untouched): otherwise the
// numbers would not compare. Returns { warn, lines } or null.
function grindAdvice() {
  const b = state.beans.find((x) => x.id === state.selectedBeanId);
  const s = b && state.lastByBean[b.id], m = lastMetrics(s);
  const wf = s && s.workflow, lc = (wf && wf.context) || {}, p = wf && wf.profile;
  if (!p || state.recipe == null || state.recipe.kind === 'new' || state.recipe.kind === 'loading') return null;
  const ctx = (state.workflow && state.workflow.context) || {};
  const cur = state.workflow && state.workflow.profile;
  if (!cur || cur.title !== p.title) return { lines: [`Last shot was ${esc(p.title)} · no advice for this profile`] };
  if (+ctx.targetDoseWeight !== +lc.targetDoseWeight || +ctx.targetYield !== +lc.targetYield) return { lines: ['Dose or yield changed since the last shot · no advice'] };
  if (!m || String(ctx.grinderSetting) !== String(lc.grinderSetting)) return null; // grind already changed (or its hint is applied): nothing to add
  const sw = s.annotations && s.annotations.extras && s.annotations.extras.sweetspot;
  const h = dialIn(m, p, lc, (sw && sw.balance) || 0);
  if (h.grind != null && h.grind !== +lc.grinderSetting) {
    const bad = (k) => h.rows.find((x) => x.key === k && x.status !== 'ok' && x.status !== 'na');
    const r = bad('time') || bad('cupFlow') || bad('peak') || bad('preinfusion'); // the clearest reason first
    const finer = h.grind < +lc.grinderSetting;
    const d = r && (r.digits == null ? 1 : r.digits), goal = r && (r.window ? r.window.join('–') : fx(r.goal, d));
    const why = r ? `Last shot ${r.key === 'time' ? '' : r.label.toLowerCase() + ' '}${fx(r.actual, d)} ${r.unit}, goal ${goal} ${r.unit}` : `Last shot tasted ${finer ? 'sour' : 'bitter'}`;
    return { warn: true, lines: [`Recommended ${h.grind.toFixed(1)} (${finer ? 'finer' : 'coarser'})`, why] };
  }
  if (h.grind == null && /^On target/.test(h.title)) return { lines: [`Last shot on target (${fx(m.time, 0)} s) · keep ${esc(lc.grinderSetting)}`] };
  return null;
}

// Coffee left in the bag, or '' when it is off or the coffee has no bag weight.
function bagLine(b) {
  const left = state.bagLeft[b.id];
  return prefs.showBagLeft && left != null && b.batch ? bagHtml(left, state.bagTotal[b.id] || +b.batch.weight, prefs.bagLowG) : '';
}

function chosenCard() {
  const b = state.beans.find((x) => x.id === state.selectedBeanId);
  if (!b) return '';
  const bt = b.batch || {};
  const list = (v) => (Array.isArray(v) ? v.join(', ') : v);
  const origin = [b.region, b.country].filter(Boolean).join(', ');
  const rows = [['Origin', origin], ['Producer', b.producer], ['Variety', list(b.variety)], ['Altitude', Array.isArray(b.altitude) && b.altitude.length ? b.altitude.join('–') + ' m' : ''],
    ['Roasted', fmtDate(bt.roastDate)], ['Notes', b.notes || bt.notes]].filter((r) => r[1]);
  const left = state.bagLeft[b.id], dose = +((state.workflow && state.workflow.context) || {}).targetDoseWeight || 0;
  const bagRow = prefs.showBagLeft && left != null && b.batch
    ? `<span class="faint">In the bag</span><span class="bagcell">${bagHtml(left, state.bagTotal[b.id] || +b.batch.weight, prefs.bagLowG)}${left > 0 && dose ? `<span class="faint" style="font-size:12px">after this shot (${fx(dose)} g): ${Math.max(0, Math.round(left - dose))} g</span>` : ''}</span>` : '';
  const s = state.lastByBean[b.id], c = (s && s.workflow && s.workflow.context) || {}, p = s && s.workflow && s.workflow.profile;
  const stars = s && s.annotations && s.annotations.enjoyment ? '★'.repeat(Math.round(s.annotations.enjoyment / 2)) : '';
  return `<div class="card chosen">
      <span class="label">This shot's coffee</span>
      <div class="cname">${esc(b.name)}</div>
      <div class="faint" style="font-size:14px;margin-top:-6px">${esc([b.roaster, bt.roastLevel, b.processing].filter(Boolean).join(' · '))}</div>
      ${b.ageDays != null ? `<span class="age" style="align-self:flex-start">${b.ageDays} d off roast</span>` : ''}
      ${rows.length || bagRow ? `<div class="cgrid">${rows.map(([k, v]) => `<span class="faint">${k}</span><span>${esc(v)}</span>`).join('')}${bagRow}</div>` : ''}
      ${p ? lastShotPanel(s, c, p, stars) : `<div class="clast"><span class="label">New coffee</span><span class="faint" style="font-size:14px">No shots yet. Choose a profile and set grind, dose and yield.</span></div>`}
    </div>`;
}

const isNew = () => state.recipe && state.recipe.kind === 'new';
const unset = (k) => (isNew() && !state.filled[k] ? ' unset' : '');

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
    !g ? '–' : g >= target - 0.5 ? `${tdeg(g, 1)} ready` : `${tdeg(g, 1)} → ${tdeg(target)}`);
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
    const ic = go.querySelector('.ic'), want = r.ok ? 'arrow' : 'lock';
    if (ic.dataset.icon !== want) { ic.innerHTML = icon[want]; ic.dataset.icon = want; } // not 10× a second
    go.querySelector('.s').textContent = r.ok
      ? (g >= target - 0.5 ? 'Machine is at temperature.' : `Group reaches ${tdeg(target)} shortly. Prep the puck meanwhile.`)
      : 'Waiting for: ' + r.reasons.join(', ');
  }
}
