// Profiles screen: the list on the left (search, filters), a preview of the
// tapped profile on the right. Double-tap opens it in the editor; hold opens
// a menu (edit, duplicate, quick profiles, delete); + New profile starts blank.

import { state, emit, set } from '../store.js';
import { api } from '../api.js';
import { actions } from '../controller.js';
import { esc, fx, toast, gestures, backButton, menuSpot } from '../util.js';
import { maxTimeFor, setMaxTime } from '../maxtime.js';
import { fromProfile, toProfile, describe, phaseLine, timeline, stepPhases } from '../profilemodel.js';
import { profileChart, LEGEND, BANDS } from './pchart.js';
import { openQuick } from './quick.js';
import { profileKind } from '../quickmodel.js';
import { openSheet } from './overlays.js';
import { openEditor } from './editor.js';

const P = { q: '', filter: 'all', sel: null, menu: null, confirmDel: null, quick: null, prevView: 'setup' };

export function openProfiles() {
  if (state.shot) return;
  if (state.view !== 'profiles') P.prevView = state.view;
  P.menu = null; P.confirmDel = null; P.quick = null;
  if (!P.sel || !state.profiles.find((r) => r.id === P.sel)) P.sel = (state.profiles.find((r) => r.id === state.selectedProfileId) || state.profiles[0] || {}).id || null;
  set({ view: 'profiles' });
}
export const closeProfiles = () => set({ view: P.prevView && P.prevView !== 'profiles' && P.prevView !== 'quick' && P.prevView !== 'editor' ? P.prevView : 'setup' });

const pool = () => [...state.profiles, ...state.hiddenProfiles];
const own = (r) => r && !r.isDefault;
const isQuick = (r) => state.quickProfiles.includes(r.id);
const cache = new Map();
function parsed(r) {
  const key = r.id + ':' + JSON.stringify(r.profile).length;
  if (!cache.has(key)) cache.set(key, fromProfile(r.profile));
  return cache.get(key);
}

const kinds = new Map();
export function kindOf(r) {
  const key = r.id + ':' + JSON.stringify(r.profile).length + ':' + ((r.metadata && r.metadata.editor) || '');
  if (!kinds.has(key)) kinds.set(key, profileKind(r.profile, r.metadata));
  return kinds.get(key);
}

// A Quick profile (Decent's simple Pressure or Flow type) opens in the Quick editor, every other profile in Steps.
export function openRecord(r) {
  if (!r) return;
  if (kindOf(r) === 'quick') openQuick(r); else openEditor(r.id);
}

export function profilesKey() {
  return JSON.stringify([P, state.profiles.length, state.profiles.map((r) => r.id + r.profile.title + kindOf(r)).join(), state.quickProfiles, state.hiddenProfiles.map((r) => r.id)]);
}

function previewHtml(r) {
  if (!r) return '<div class="empty" style="margin:auto">No profile selected.</div>';
  const { model, reason } = parsed(r);
  const p = r.profile;
  const segs = model ? timeline(toProfile(model).steps, stepPhases(model)) : timeline(p.steps || []);
  const words = model ? describe({ ...model, finish: { ...model.finish, maxOn: !!maxTimeFor(r.profile.title), maxSecs: maxTimeFor(r.profile.title) } }).map(([, t]) => t).join(' ') : `This profile has ${(p.steps || []).length} steps that don't fit the phases (${esc(reason)}). It opens in the step editor.`;
  const tw = +p.target_weight || 0;
  const cards = model ? [
    ['Fill', model.fill.on ? `${model.fill.mode === 'flow' ? fx(model.fill.flow) + ' ml/s' : fx(model.fill.pressure) + ' bar'}${model.fill.exitPressure.on ? ' until ' + fx(model.fill.exitPressure.v) + ' bar' : ''}` : 'Off'],
    ['Pause', model.pause.on ? { soak: `Soak ${fx(model.pause.pressure)} bar`, bloom: `Bloom${model.pause.exitBelowOn !== false ? ' until ' + fx(model.pause.exitBelow) + ' bar' : ' ' + fx(model.pause.secs) + ' s'}`, compress: `Compress until ${fx(model.pause.flowUnder)} ml/s` }[model.pause.kind] : 'Off'],
    ['Pour', phaseLine({ ...model, fill: { on: false }, pause: { on: false } })],
    ['Finish', [tw ? `${fx(tw)} g` : '', model.finish.volumeOn ? `${fx(model.finish.volume)} ml` : '', maxTimeFor(r.profile.title) ? `${maxTimeFor(r.profile.title)} s` : ''].filter(Boolean).join(' or ') || 'Stop by hand'],
  ] : [];
  return `
    <div class="row" style="align-items:flex-start">
      <div style="min-width:0"><div style="font-size:24px;font-weight:700">${esc(p.title)}</div>
        <div class="faint" style="font-size:13px;margin-top:2px">${own(r) ? 'Yours' : 'Built-in'}${tw ? ` · stops at ${fx(tw)} g` : ''} · ${(p.steps || []).length} steps${isQuick(r) ? ' · quick profile' : ''}</div></div>
      <button class="btn primary" data-p="edit">Edit</button>
    </div>
    <div class="card" style="padding:12px 14px 6px"><div class="row" style="justify-content:flex-end;margin-bottom:4px">${LEGEND}</div><div data-p="chart"></div></div>
    ${cards.length ? `<div class="pcards">${cards.map(([k, v]) => `<div class="pcard2" style="border-top-color:${BANDS[k]}"><b>${k}</b><span>${esc(v)}</span></div>`).join('')}</div>` : ''}
    <div class="card" style="padding:14px 16px;font-size:15px;line-height:1.6"><div class="label" style="margin-bottom:4px">IN PLAIN WORDS</div>${words}</div>
    <script type="application/json" data-p="segs">${JSON.stringify(segs).replace(/</g, '\\u003c')}</script>`;
}

export function renderProfiles(el) {
  const q = P.q.trim().toLowerCase();
  const hiddenTab = P.filter === 'hidden';
  const list = (hiddenTab ? state.hiddenProfiles : state.profiles)
    .filter((r) => !q || (r.profile.title || '').toLowerCase().includes(q))
    .filter((r) => P.filter === 'all' || hiddenTab || (P.filter === 'yours' ? own(r) : P.filter === 'builtin' ? !own(r) : isQuick(r)))
    .sort((a, b) => (a.profile.title || '').localeCompare(b.profile.title || ''));
  const sel = pool().find((r) => r.id === P.sel);
  const menuR = pool().find((r) => r.id === P.menu);
  const quickR = state.profiles.find((r) => r.id === P.quick);
  const oldList = el.querySelector('.pitems'), keepTop = oldList ? oldList.scrollTop : null;
  el.innerHTML = `
  <div class="profiles">
    <section class="plist">
      <div class="ptop">${backButton('data-p="close"')}<h1>Profiles</h1><button class="btn primary" data-p="new" style="margin-left:auto">+ New profile</button></div>
      <input class="input" data-p="q" placeholder="Search profiles" value="${esc(P.q)}" style="height:44px">
      <span class="seg">${[['all', 'All'], ['yours', 'Yours'], ['builtin', 'Built-in'], ['quick', `Quick (${state.quickProfiles.length})`], ...(state.hiddenProfiles.length ? [['hidden', `Hidden (${state.hiddenProfiles.length})`]] : [])].map(([k, t]) => `<button class="${P.filter === k ? 'on' : ''}" data-f="${k}">${t}</button>`).join('')}</span>
      <div class="pitems">
        ${list.map((r) => { const m = parsed(r).model; return `
          <button class="pitem ${r.id === P.sel ? 'on' : ''}" data-id="${esc(r.id)}">
            <span style="flex:1;min-width:0"><span class="t">${esc(r.profile.title)}</span><span class="d">${m ? esc(phaseLine(m)) : 'Raw steps'}</span></span>
            <span class="tag">${kindOf(r) === 'quick' ? 'Quick' : 'Steps'}</span><span class="tag ${own(r) ? 'yours' : ''}">${hiddenTab ? 'Hidden' : own(r) ? 'Yours' : 'Built-in'}</span>${isQuick(r) ? '<span class="qstar" title="Quick profile">★</span>' : ''}
          </button>`; }).join('')}
        ${!list.length ? '<div class="empty">No profile matches.</div>' : ''}
      </div>
      <div class="faint" style="font-size:12px">${hiddenTab ? 'Hold a hidden profile to show it again' : 'Tap to preview · double-tap to edit · hold for more'}</div>
    </section>
    <section class="ppreview">${previewHtml(sel)}</section>
    ${menuR ? `<div class="pscrim" data-p="scrim"></div><div class="pmenu" style="top:${P.spot.top}px;left:${P.spot.left}px">
      ${hiddenTab ? '<button data-m="show">Show</button>' : `<button data-m="edit">Edit</button>
      <button data-m="dup">Duplicate</button>
      <button data-m="hide">Hide</button>
      ${isQuick(menuR) ? '<button data-m="unquick">Unpin</button>' : '<button data-m="quick">Pin</button>'}`}
      ${!hiddenTab && own(menuR) ? (P.confirmDel === menuR.id ? '<button class="danger" data-m="delyes">Confirm</button>' : '<button class="danger" data-m="del">Delete</button>') : ''}
    </div>` : ''}
    ${quickR ? `<div class="pscrim" data-p="scrim"></div><div class="pquick card">
      <div style="font-size:20px;font-weight:700">Quick profiles are full</div>
      <div class="faint" style="font-size:13px">Choose which slot <b style="color:var(--text)">${esc(quickR.profile.title)}</b> replaces. The one replaced stays in your list.</div>
      <div class="qgrid">${state.quickProfiles.map((id, i) => { const r = state.profiles.find((x) => x.id === id); return `<button data-slot="${i}"><span>${esc(r ? r.profile.title : '–')}</span><span class="faint">${i + 1}</span></button>`; }).join('')}</div>
      <div style="display:flex;justify-content:flex-end"><button class="btn" data-p="qcancel">Cancel</button></div>
    </div>` : ''}
  </div>`;
  bind(el);
  // keep the list where it was; only jump to a profile chosen from elsewhere
  // (just saved, or opening the screen)
  const listEl = el.querySelector('.pitems');
  if (listEl && keepTop != null && !P.reveal) listEl.scrollTop = keepTop;
  const onRow = el.querySelector('.pitem.on');
  if (onRow && (P.reveal || keepTop == null)) {
    const lr = listEl.getBoundingClientRect(), rr = onRow.getBoundingClientRect();
    if (rr.top < lr.top || rr.bottom > lr.bottom) listEl.scrollTop += rr.top - lr.top - (lr.height - rr.height) / 2;
  }
  P.reveal = false;
  const ch = el.querySelector('[data-p="chart"]'), sj = el.querySelector('[data-p="segs"]');
  if (ch && sj) ch.innerHTML = profileChart(JSON.parse(sj.textContent), Math.max(400, ch.clientWidth || 740), 280, null);
}

function bind(el) {
  const on = (k, fn) => { const b = el.querySelector(`[data-p="${k}"]`); if (b) b.addEventListener('click', fn); };
  on('close', closeProfiles);
  on('new', () => openSheet('newProfile'));
  on('edit', () => openRecord(state.profiles.find((r) => r.id === P.sel)));
  on('scrim', () => { P.menu = null; P.quick = null; P.confirmDel = null; emit(); });
  on('qcancel', () => { P.quick = null; emit(); });
  const qi = el.querySelector('[data-p="q"]');
  qi.addEventListener('input', () => { P.q = qi.value; emit(); const i = el.querySelector('[data-p="q"]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } });
  el.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => {
    P.filter = b.dataset.f;
    if (P.filter === 'hidden' && !state.hiddenProfiles.some((r) => r.id === P.sel)) P.sel = state.hiddenProfiles[0] && state.hiddenProfiles[0].id;
    else if (P.filter !== 'hidden' && !state.profiles.some((r) => r.id === P.sel)) P.sel = state.profiles[0] && state.profiles[0].id;
    emit();
  }));
  el.querySelectorAll('[data-id]').forEach((b) => gestures(b, {
    tap: () => { P.sel = b.dataset.id; emit(); },
    doubleTap: () => { if (P.filter !== 'hidden') openRecord(state.profiles.find((r) => r.id === b.dataset.id)); },
    longPress: () => { P.spot = menuSpot(b, el.querySelector('.profiles')); P.sel = b.dataset.id; P.menu = b.dataset.id; P.confirmDel = null; emit(); },
  }));
  const mr = pool().find((r) => r.id === P.menu);
  const m = (k, fn) => { const b = el.querySelector(`[data-m="${k}"]`); if (b) b.addEventListener('click', fn); };
  m('edit', () => { P.menu = null; openRecord(mr); });
  m('dup', async () => {
    P.menu = null; emit();
    try {
      const prof = { ...JSON.parse(JSON.stringify(mr.profile)), title: `Copy of ${mr.profile.title}` };
      const rec = await api.createProfile({ profile: prof, parentId: mr.id, metadata: mr.metadata });
      const mx = maxTimeFor(mr.profile.title); if (mx) await setMaxTime(prof.title, mx);
      await actions.reloadProfiles();
      P.sel = rec && rec.id; P.reveal = true; toast(`Made “${prof.title}”`); emit();
    } catch (e) { toast('Could not duplicate: ' + e.message); }
  });
  m('hide', async () => {
    try {
      if (isQuick(mr)) await actions.setQuickSlot(state.quickProfiles.indexOf(mr.id), null);
      await api.setProfileVisibility(mr.id, 'hidden'); await actions.reloadProfiles();
      P.menu = null; if (P.sel === mr.id) P.sel = state.profiles[0] && state.profiles[0].id;
      toast(`Hid “${mr.profile.title}”. Find it under Hidden.`); emit();
    } catch (e) { toast('Could not hide: ' + e.message); }
  });
  m('show', async () => {
    try {
      await api.setProfileVisibility(mr.id, 'visible'); await actions.reloadProfiles();
      P.menu = null; if (!state.hiddenProfiles.length) P.filter = 'all'; P.sel = mr.id; P.reveal = true;
      toast(`“${mr.profile.title}” is back in the list`); emit();
    } catch (e) { toast('Could not show: ' + e.message); }
  });
  m('quick', () => {
    if (state.quickProfiles.length < 6) { actions.setQuickSlot(state.quickProfiles.length, mr.id); P.menu = null; toast('Pinned to quick profiles'); emit(); }
    else { P.quick = mr.id; P.menu = null; emit(); }
  });
  m('unquick', () => { actions.setQuickSlot(state.quickProfiles.indexOf(mr.id), null); P.menu = null; toast('Unpinned from quick profiles'); emit(); });
  m('del', () => { P.confirmDel = mr.id; emit(); });
  m('delno', () => { P.confirmDel = null; emit(); });
  m('delyes', async () => {
    try {
      if (isQuick(mr)) await actions.setQuickSlot(state.quickProfiles.indexOf(mr.id), null);
      await api.deleteProfile(mr.id); await actions.reloadProfiles();
      P.menu = null; P.confirmDel = null; P.sel = state.profiles[0] && state.profiles[0].id; toast('Profile deleted'); emit();
    } catch (e) { toast('Could not delete: ' + e.message); }
  });
  el.querySelectorAll('[data-slot]').forEach((b) => b.addEventListener('click', () => {
    const qr = state.profiles.find((r) => r.id === P.quick), i = +b.dataset.slot;
    const old = state.profiles.find((r) => r.id === state.quickProfiles[i]);
    actions.setQuickSlot(i, qr.id); P.quick = null; toast(`${qr.profile.title} replaced ${old ? old.profile.title : 'slot ' + (i + 1)}`); emit();
  }));
}

export function selectAfterSave(id) { P.sel = id; P.reveal = true; }
