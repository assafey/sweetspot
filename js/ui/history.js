// Shot history: every shot Decaid stored, newest first. Pick one to see its
// graph, numbers against its goals, notes and rating; compare it with another
// shot; brew it again; open it on Visualizer; or delete it.

import { state, prefs, emit, set } from '../store.js';
import { api } from '../api.js';
import { actions, shotToSeries, uploadShot, loadVisStatus } from '../controller.js';
import { esc, fx, icon, toast, backButton, uploadIcon, gestures } from '../util.js';
import { openSheet } from './overlays.js';
import { drawChart } from './chart.js';
import { evaluate } from '../goals.js';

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

export function historyKey() {
  return JSON.stringify([H.items.length, H.sel, !!H.detail, H.cmp && H.cmp.id, H.picking, H.confirmDel, H.loading, H.q, state.vis, H.uploading, H.detail && visId(H.detail.raw), H.menu, H.items.map((x) => visId(x)).join()]);
}

export function renderHistory(el) {
  const s = H.detail && H.detail.raw, se = H.detail && H.detail.series;
  const c = ctxOf(s), m = se && se.metrics, p = s && s.workflow && s.workflow.profile;
  const rows = m && p ? evaluate(m, p) : [];
  const vid = visId(s);
  el.innerHTML = `
  <div class="history">
    <section class="hlist">
      <div class="ptop">${backButton('data-h="close"')}<h1>Shots</h1></div>
      <label class="row card" style="padding:0 14px;height:44px;border-radius:12px;justify-content:flex-start;gap:10px;color:var(--muted)">
        ${icon.search}<input class="search" placeholder="Search coffee, profile, notes" value="${esc(H.q)}" style="flex:1;background:transparent;border:0;outline:none;color:var(--text);font-size:15px"></label>
      ${H.picking ? '<div class="recipe new">Tap the shot to compare with.</div>' : ''}
      <div class="hitems">
        ${H.items.map((x) => { const xc = ctxOf(x); const e = x.annotations && x.annotations.enjoyment; return `
          <button class="hitem ${x.id === H.sel ? 'on' : ''} ${H.cmp && H.cmp.id === x.id ? 'cmp' : ''}" data-shot="${esc(x.id)}">
            <span class="row" style="width:100%"><span class="t">${esc(xc.coffeeName || 'No coffee')}</span><span class="faint" style="font-size:12px">${when(x.timestamp)}</span></span>
            <span class="row" style="width:100%"><span class="meta">${esc((x.workflow && x.workflow.profile && x.workflow.profile.title) || '')}${xc.grinderSetting ? ' · grind ' + esc(xc.grinderSetting) : ''}${xc.targetDoseWeight ? ` · ${fx(xc.targetDoseWeight)}→${fx(xc.targetYield)} g` : ''}</span>
              <span class="hst">${e ? '★'.repeat(stars(e)) : ''}${state.vis.connected && visId(x) ? '<span class="vis" title="On Visualizer">V</span>' : ''}</span></span>
          </button>`; }).join('')}
        ${!H.items.length && !H.loading ? '<div class="empty">No shots yet.</div>' : ''}
        ${H.items.length < H.total ? `<button class="btn" data-h="more" ${H.loading ? 'disabled' : ''}>${H.loading ? 'Loading…' : `Load more (${H.total - H.items.length})`}</button>` : ''}
      </div>
    </section>
    <section class="hdetail">
      ${!s ? `<div class="empty" style="margin:auto">${H.loading || H.sel ? '<span class="spin"></span>' : 'Choose a shot.'}</div>` : `
      <div class="row" style="align-items:flex-start">
        <div><div style="font-size:22px;font-weight:600">${esc(c.coffeeName || 'No coffee')}</div>
          <div class="faint" style="font-size:13px;margin-top:4px">${when(s.timestamp)} · ${esc(p ? p.title : '')}${c.grinderSetting ? ' · grind ' + esc(c.grinderSetting) : ''}${c.targetDoseWeight ? ` · ${fx(c.targetDoseWeight)} g in` : ''}</div></div>
        <span style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end">
          <button class="btn" data-h="compare">${H.cmp ? 'Stop comparing' : 'Compare'}</button>
          ${!state.vis.connected ? '' : vid ? `<a class="btn" style="color:#5fd0c4;border:1px solid #2f5d58;background:transparent" href="https://visualizer.coffee/shots/${encodeURIComponent(vid)}" target="_blank" rel="noopener">✓ On Visualizer ↗</a>`
            : `<button class="btn" data-h="upload" style="gap:8px;color:#5fd0c4;border:1px solid #2f5d58;background:transparent" ${H.uploading === s.id ? 'disabled' : ''}>${H.uploading === s.id ? '<span class="spin"></span> Uploading…' : uploadIcon + 'Upload to Visualizer'}</button>`}
        </span>
      </div>
      <div class="card" style="flex:1;min-height:0;padding:10px 10px 6px;position:relative">
        <div data-h="chart" style="position:absolute;inset:10px"></div>
      </div>
      ${H.cmp ? `<div class="faint" style="font-size:12px">Dashed: ${esc(ctxOf(H.items.find((x) => x.id === H.cmp.id)).coffeeName || '')} · ${when(H.cmp.timestamp)}</div>` : ''}
      <div class="goalrow">${rows.map((r) => `<span class="gchip ${r.status}"><span class="k">${r.label}</span><span class="mono">${r.actual != null ? r.actual.toFixed(r.digits) : '–'}<small> ${r.unit}</small></span><span class="g mono">${r.goal != null ? (r.fromProfile ? 'profile ' : 'goal ') + r.goal.toFixed(r.digits) : ''}</span></span>`).join('')}</div>
      <div class="row" style="gap:16px;align-items:flex-start">
        <div style="flex:1;min-width:0;font-size:14px;color:var(--text-2)">
          <div><span class="label">Yield</span> <span class="mono">${m && m.yield != null ? fx(m.yield) + ' g' : '–'}</span>${m && m.yield && c.targetDoseWeight ? ` <span class="faint">(1:${(m.yield / c.targetDoseWeight).toFixed(2)})</span>` : ''}
            ${s.annotations && s.annotations.enjoyment ? ` · <span style="color:var(--amber)">${'★'.repeat(stars(s.annotations.enjoyment))}</span>` : ''}</div>
          ${s.annotations && s.annotations.espressoNotes ? `<div style="margin-top:6px">${esc(s.annotations.espressoNotes)}</div>` : '<div class="faint" style="margin-top:6px">No notes.</div>'}
        </div>
      </div>`}
    </section>
    ${H.menu ? (() => { const x = H.items.find((y) => y.id === H.menu) || {}; const xc = ctxOf(x); return `<div class="pscrim" data-h="scrim"></div><div class="pmenu">
      <div class="faint" style="font-size:13px;padding:8px 12px">${esc(xc.coffeeName || 'Shot')} · ${when(x.timestamp)}</div>
      ${state.vis.connected ? '<button data-h="share">⇪ Share profile <span class="faint" style="font-size:12px">· a code for a friend</span></button>' : ''}
      ${H.confirmDel ? '<div class="row" style="padding:6px 12px;gap:8px"><span style="color:var(--red);font-size:13px">Delete this shot for good?</span><span style="display:flex;gap:6px"><button class="btn" data-h="delno">Keep</button><button class="btn" style="background:var(--red);color:#fff" data-h="delyes">Delete</button></span></div>' : '<button data-h="del" style="color:var(--red)">🗑 Delete</button>'}
    </div>`; })() : ''}
  </div>`;

  const input = el.querySelector('.search');
  let t = null;
  input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { H.q = input.value.trim(); H.sel = null; load(true); }, 400); });
  el.querySelectorAll('[data-shot]').forEach((b) => gestures(b, {
    tap: () => pick(b.dataset.shot),
    longPress: () => { H.menu = b.dataset.shot; H.confirmDel = false; emit(); },
  }));
  const on = (k, fn) => { const b = el.querySelector(`[data-h="${k}"]`); if (b) b.addEventListener('click', fn); };
  on('close', () => set({ view: H.prevView === 'history' ? 'setup' : H.prevView }));
  on('more', () => load(false));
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
    const pre = se.samples.find((x) => x.substate === 'pouring');
    drawChart(ch, { series: se.samples, ghost: H.cmp ? H.cmp.samples : null, lines: prefs.lines, preinfusionEnd: pre ? pre.t : null });
  }
}
