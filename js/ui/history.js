// Shot history: every shot Decaid stored, newest first. Pick one to see its
// graph, numbers against its goals, notes and rating; compare it with another
// shot; brew it again; open it on Visualizer; or delete it.

import { state, prefs, emit, set } from '../store.js';
import { api } from '../api.js';
import { shotToSeries, uploadShot, loadVisStatus, fixShotSetup } from '../controller.js';
import { esc, fx, icon, toast, backButton, uploadIcon, gestures, menuSpot } from '../util.js';
import { openSheet } from './overlays.js';
import { drawChart, startSim } from './chart.js';
import { evaluate, goalText } from '../goals.js';

const playIcon = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4l13 8-13 8z"/></svg>';
const H = { items: [], total: 0, loading: false, q: '', sel: null, detail: null, cmp: null, picking: false, confirmDel: false, prevView: 'setup', uploading: null, menu: null };

export function openHistory() {
  if (state.shot) return;
  H.prevView = state.view === 'history' ? H.prevView : state.view;
  H.sel = null; H.detail = null; H.cmp = null; H.picking = false; H.confirmDel = false; H.menu = null;
  set({ view: 'history' });
  loadVisStatus();
  load(true);
}

async function load(reset) {
  H.loading = true; emit();
  try {
    const q = `limit=30&offset=${reset ? 0 : H.items.length}${H.q ? '&search=' + encodeURIComponent(H.q) : ''}`;
    const r = await api.listShots(q);
    const items = (r && r.items) || [];
    H.items = reset ? items : H.items.concat(items);
    H.total = r && r.total != null ? r.total : H.items.length;
    if (reset && !H.sel && H.items[0]) await pick(H.items[0].id);
  } catch (e) { toast('Could not load shots: ' + e.message); }
  H.loading = false; emit();
}

async function pick(id) {
  if (H.picking) { // choosing the shot to compare with
    H.picking = false;
    if (id === H.sel) return emit();
    try { H.cmp = shotToSeries(await api.getShot(id)); } catch (e) { toast(e.message); }
    return emit();
  }
  H.sel = id; H.detail = null; H.cmp = null; H.confirmDel = false; emit();
  try {
    const full = await api.getShot(id);
    if (H.sel !== id) return;
    H.detail = { raw: full, series: shotToSeries(full) };
  } catch (e) { toast('Could not open the shot: ' + e.message); }
  emit();
}

const when = (iso) => {
  const d = new Date(iso), today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const y = new Date(today); y.setDate(today.getDate() - 1);
  const day = sameDay ? 'Today' : d.toDateString() === y.toDateString() ? 'Yesterday' : d.toLocaleDateString([], { day: 'numeric', month: 'short' });
  return `${day} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
};
const ctxOf = (s) => (s && s.workflow && s.workflow.context) || {};
const stars = (e) => (e ? Math.round(e / 2) : 0);
const visId = (s) => { const x = (s && s.annotations && s.annotations.extras) || {}; return x.visualizerId != null ? String(x.visualizerId) : x.visualizer && x.visualizer.shot_id != null ? String(x.visualizer.shot_id) : null; };
const rpmNum = (s) => { const r = s && s.annotations && s.annotations.extras && s.annotations.extras.sweetspot && s.annotations.extras.sweetspot.rpm; return r ? +r : null; };
// The setup of a shot, as the list and the Setup card show it
const setupOf = (s) => { const c = ctxOf(s); return { grind: c.grinderSetting != null && c.grinderSetting !== '' ? String(c.grinderSetting) : null, rpm: rpmNum(s), dose: c.targetDoseWeight ? +c.targetDoseWeight : null, yield: c.targetYield ? +c.targetYield : null }; };
// The shot before this one with the same coffee, if it is in the loaded list: the setup is compared with it
const prevShot = (id) => { const i = H.items.findIndex((x) => x.id === id); if (i < 0) return null; const name = ctxOf(H.items[i]).coffeeName; for (let j = i + 1; j < H.items.length; j++) if (ctxOf(H.items[j]).coffeeName === name) return H.items[j]; return null; };
const differs = (a, b) => a != null && b != null && String(a) !== String(b);
const chip = (k, v, amb) => `<span class="schip${amb ? ' chg' : ''}">${k}<b class="mono">${v}</b></span>`;
const cell = (k, v, sub, amb, edit) => `<div class="scell${amb ? ' chg' : ''}"${edit ? ` data-h-fix="${edit}" role="button" style="cursor:pointer"` : ''}><div class="label">${k}</div><div class="mono">${v}</div><div class="faint">${sub || ''}</div></div>`;
const ratio = (y, d) => (y && d ? '1 : ' + (y / d).toFixed(1) : '');

export function historyKey() {
  return JSON.stringify([H.items.length, H.sel, !!H.detail, H.cmp && H.cmp.id, H.picking, H.confirmDel, H.loading, H.q, state.vis, H.uploading, H.detail && visId(H.detail.raw), H.menu, H.items.map((x) => visId(x)).join(), H.detail && setupOf(H.detail.raw), H.items.map((x) => { const u = setupOf(x); return `${u.grind}/${u.rpm}/${u.dose}`; }).join()]);
}

export function renderHistory(el) {
  const s = H.detail && H.detail.raw, se = H.detail && H.detail.series;
  const c = ctxOf(s), m = se && se.metrics, p = s && s.workflow && s.workflow.profile;
  const rows = m && p ? evaluate(m, p) : [];
  const vid = visId(s);
  const u = setupOf(s), pu = s ? setupOf(prevShot(s.id) || {}) : {};
  el.innerHTML = `
  <div class="history">
    <section class="hlist">
      <div class="ptop">${backButton('data-h="close"')}<h1>Shots</h1></div>
      <label class="row card" style="padding:0 14px;height:44px;border-radius:12px;justify-content:flex-start;gap:10px;color:var(--muted)">
        ${icon.search}<input class="search" placeholder="Search coffee, profile, notes" value="${esc(H.q)}" style="flex:1;background:transparent;border:0;outline:none;color:var(--text);font-size:15px"></label>
      ${H.picking ? '<div class="recipe new">Tap the shot to compare with.</div>' : ''}
      <div class="hitems">
        ${H.items.map((x) => { const xc = ctxOf(x); const e = x.annotations && x.annotations.enjoyment; const u = setupOf(x), pv = prevShot(x.id), pu = pv ? setupOf(pv) : {}; return `
          <button class="hitem ${x.id === H.sel ? 'on' : ''} ${H.cmp && H.cmp.id === x.id ? 'cmp' : ''}" data-shot="${esc(x.id)}">
            <span class="row" style="width:100%"><span class="t">${esc(xc.coffeeName || 'No coffee')}</span><span class="faint" style="font-size:12px">${when(x.timestamp)}</span></span>
            <span class="row" style="width:100%"><span class="prof">${esc((x.workflow && x.workflow.profile && x.workflow.profile.title) || '')}</span>
              <span class="hst">${e ? '★'.repeat(stars(e)) : ''}${state.vis.connected && visId(x) ? '<span class="vis" title="On Visualizer">V</span>' : ''}</span></span>
            <span class="schips">${u.grind != null ? chip('grind', esc(u.grind), differs(u.grind, pu.grind)) : ''}${u.rpm ? chip('rpm', u.rpm, differs(u.rpm, pu.rpm)) : ''}${u.dose ? chip('dose', `${fx(u.dose)}${u.yield ? ' → ' + fx(u.yield) : ''} g`, differs(u.dose, pu.dose) || differs(u.yield, pu.yield)) : ''}</span>
          </button>`; }).join('')}
        ${!H.items.length && !H.loading ? '<div class="empty">No shots yet.</div>' : ''}
        ${H.items.length < H.total ? `<button class="btn" data-h="more" ${H.loading ? 'disabled' : ''}>${H.loading ? 'Loading…' : `Load more (${H.total - H.items.length})`}</button>` : ''}
      </div>
    </section>
    <section class="hdetail">
      ${!s ? `<div class="empty" style="margin:auto">${H.loading || H.sel ? '<span class="spin"></span>' : 'Choose a shot.'}</div>` : `
      <div class="row" style="align-items:flex-start">
        <div><div style="font-size:22px;font-weight:600">${esc(c.coffeeName || 'No coffee')}</div>
          <div class="faint" style="font-size:13px;margin-top:4px">${when(s.timestamp)}${s.annotations && s.annotations.enjoyment ? ` · <span style="color:var(--amber)">${'★'.repeat(stars(s.annotations.enjoyment))}</span>` : ''}</div></div>
        <span style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end">
          <button class="btn" data-h="compare">${H.cmp ? 'Stop comparing' : 'Compare'}</button>
          ${!state.vis.connected ? '' : vid ? `<a class="btn" style="color:#5fd0c4;border:1px solid #2f5d58;background:transparent" href="https://visualizer.coffee/shots/${encodeURIComponent(vid)}" target="_blank" rel="noopener">✓ On Visualizer ↗</a>`
            : `<button class="btn" data-h="upload" style="gap:8px;color:#5fd0c4;border:1px solid #2f5d58;background:transparent" ${H.uploading === s.id ? 'disabled' : ''}>${H.uploading === s.id ? '<span class="spin"></span> Uploading…' : uploadIcon + 'Upload to Visualizer'}</button>`}
        </span>
      </div>
      <div class="card hsetup" data-h="setup">
        ${cell('Grind', u.grind != null ? esc(u.grind) : '–', pu.grind != null && u.grind != null ? (differs(u.grind, pu.grind) ? 'was ' + esc(pu.grind) : 'same') : '', differs(u.grind, pu.grind), 'grind')}
        ${cell('Rpm', u.rpm || '–', pu.rpm != null && u.rpm ? (differs(u.rpm, pu.rpm) ? 'was ' + pu.rpm : 'same') : '', differs(u.rpm, pu.rpm), 'rpm')}
        ${cell('Dose', u.dose ? fx(u.dose) + ' <small>g</small>' : '–', pu.dose != null && u.dose ? (differs(u.dose, pu.dose) ? 'was ' + fx(pu.dose) : 'same') : '', differs(u.dose, pu.dose), 'dose')}
        ${cell('Target yield', u.yield ? fx(u.yield) + ' <small>g</small>' : '–', ratio(u.yield, u.dose), differs(u.yield, pu.yield))}
        ${cell('Actual yield', m && m.yield != null ? fx(m.yield) + ' <small>g</small>' : '–', ratio(m && m.yield, u.dose), m && m.yield != null && u.yield && Math.abs(m.yield - u.yield) > 1)}
      </div>
      <div class="card hchart">
        <div class="hprof">${esc(p ? p.title : '')}</div>
        ${se && se.samples && se.samples.length > 1 ? `<button class="btn hsim" data-h="sim">${playIcon}Run simulation</button>` : ''}
        <div data-h="chart" class="hchartbox"></div>
      </div>
      ${H.cmp ? `<div class="faint" style="font-size:12px">Dashed: ${esc(ctxOf(H.items.find((x) => x.id === H.cmp.id)).coffeeName || '')} · ${when(H.cmp.timestamp)}</div>` : ''}
      <div class="goalrow">${rows.map((r) => `<span class="gchip ${r.status}"><span class="k">${r.label}</span><span class="mono">${r.actual != null ? r.actual.toFixed(r.digits) : '–'}<small> ${r.unit}</small></span><span class="g mono">${r.goal != null ? (r.fromProfile ? 'profile ' : 'goal ') + goalText(r) : ''}</span></span>`).join('')}</div>
      <div class="card hnotes"><span class="label">Notes</span>${s.annotations && s.annotations.espressoNotes ? `<span class="n">${esc(s.annotations.espressoNotes)}</span>` : '<span class="n faint">No notes.</span>'}</div>
`}
    </section>
    ${H.menu ? `<div class="pscrim" data-h="scrim"></div><div class="pmenu" style="top:${H.spot.top}px;left:${H.spot.left}px">
      ${state.vis.connected ? '<button data-h="share">Share</button>' : ''}
      ${H.confirmDel ? '<button class="danger" data-h="delyes">Confirm</button>' : '<button class="danger" data-h="del">Delete</button>'}
    </div>` : ''}
  </div>`;

  const input = el.querySelector('.search');
  let t = null;
  input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { H.q = input.value.trim(); H.sel = null; load(true); }, 400); });
  el.querySelectorAll('[data-shot]').forEach((b) => gestures(b, {
    tap: () => pick(b.dataset.shot),
    longPress: () => { H.spot = menuSpot(b, el.querySelector('.history')); H.menu = b.dataset.shot; H.confirmDel = false; emit(); },
  }));
  const on = (k, fn) => { const b = el.querySelector(`[data-h="${k}"]`); if (b) b.addEventListener('click', fn); };
  on('close', () => set({ view: H.prevView === 'history' ? 'setup' : H.prevView }));
  on('more', () => load(false));
  // Tap Grind, Rpm or Dose: the same window as on Brew setup, to fix what was not written down before the shot
  el.querySelectorAll('[data-h-fix]').forEach((c) => c.addEventListener('click', () => {
    const raw = H.detail && H.detail.raw;
    if (!raw) return;
    openSheet(c.dataset.hFix === 'dose' ? 'doseDrum' : 'grindDial', { shot: raw, onFix: async (fix) => {
      try {
        const fixed = await fixShotSetup(raw, fix);
        if (H.detail && H.detail.raw.id === raw.id) H.detail = { ...H.detail, raw: fixed };
        H.items = H.items.map((x) => (x.id === raw.id ? { ...x, workflow: fixed.workflow, annotations: fixed.annotations } : x));
        toast('Shot setup fixed');
      } catch (e) { toast('Could not fix the shot: ' + e.message, 6000); }
      emit();
    } });
  }));
  on('sim', async () => {
    // the dashed shot: the one picked with Compare, else the one before with the same coffee
    let g = H.cmp, label = g ? `${esc(ctxOf(H.items.find((x) => x.id === g.id)).coffeeName || 'compared shot')}<br>${when(g.timestamp)}` : '';
    if (!g) {
      const pv = prevShot(s.id);
      if (pv) { try { g = shotToSeries(await api.getShot(pv.id)); label = `previous shot<br>${when(pv.timestamp)}`; } catch (e) { g = null; } }
    }
    const host = el.querySelector('[data-h="chart"]');
    if (host) startSim(host, { ghost: g ? g.samples : null, ghostLabel: label.replace('Dashed: ', '') });
  });
  on('compare', () => { if (H.cmp) H.cmp = null; else { H.picking = true; toast('Tap the shot to compare with'); } emit(); });
  on('scrim', () => { H.menu = null; H.confirmDel = false; emit(); });
  on('share', async () => {
    const id = H.menu; H.menu = null; emit();
    let shot = H.detail && H.detail.raw && H.detail.raw.id === id ? H.detail.raw : null;
    try { if (!shot) shot = await api.getShot(id); } catch (e) { toast(e.message); return; }
    const mark = (vid) => { for (const x of [shot, H.items.find((y) => y.id === id)]) if (x) x.annotations = { ...(x.annotations || {}), extras: { ...((x.annotations || {}).extras || {}), visualizerId: vid } }; emit(); };
    openSheet('shareShot', { shot, onUploaded: mark });
  });
  on('upload', async () => {
    const id = s.id;
    H.uploading = id; emit();
    try {
      const vid = await uploadShot(id);
      // show it straight away, then re-read what Decaid stored
      const mark = (x) => { x.annotations = { ...(x.annotations || {}), extras: { ...((x.annotations || {}).extras || {}), visualizerId: vid } }; };
      if (H.detail && H.detail.raw.id === id) mark(H.detail.raw);
      const it = H.items.find((x) => x.id === id); if (it) mark(it);
      toast('Uploaded to Visualizer ✓', 3500);
    } catch (e) { toast('Could not upload: ' + e.message, 6000); }
    H.uploading = null; emit();
  });
  on('del', () => { H.confirmDel = true; emit(); });
  on('delno', () => { H.confirmDel = false; emit(); });
  on('delyes', async () => {
    const id = H.menu;
    try {
      await api.deleteShot(id);
      H.items = H.items.filter((x) => x.id !== id); H.total -= 1;
      H.menu = null; H.confirmDel = false;
      if (H.sel === id) { H.sel = null; H.detail = null; }
      toast('Shot deleted');
      if (!H.sel && H.items[0]) pick(H.items[0].id); else emit();
    } catch (e) { toast('Could not delete: ' + e.message); }
  });
  const ch = el.querySelector('[data-h="chart"]');
  if (ch && se) {
    drawChart(ch, { series: se.samples, ghost: H.cmp ? H.cmp.samples : null, lines: prefs.lines, steps: se.profileData && se.profileData.steps, preinfusionEnd: se.metrics ? se.metrics.preinfusion : null });
  }
}
