// Live steaming screen. Opens by itself when the machine starts steaming (from
// the group head or the header), shows the live readings and an estimate of
// the milk temperature, lets the steam settings be changed, and goes back to
// the previous screen a few seconds after steaming ends.

import { state, prefs, savePrefs, emit, set } from '../store.js';
import { api } from '../api.js';
import { actions } from '../controller.js';
import { fx, toast, debounce } from '../util.js';
import { steamStopDue } from '../steam.js';

const RUNNING = new Set(['steam', 'steamRinse']);
const S = { run: null, last: 0, endTimer: null };

// One step of the milk estimate: steam that condenses in the milk gives up its
// latent heat, part of which (the efficiency) reaches the milk. Same model as
// the Steam settings chart (js/steam.js), fed with the live flow.
function heat(T, flow, steamT, dt) {
  const ml = prefs.milk.ml || 250;
  const perGram = 2257 + 2.0 * Math.max(0, (steamT || 150) - 100) + 4.18 * Math.max(0, 100 - T);
  return Math.min(95, T + ((prefs.steamEfficiency || 0.45) * Math.max(0, flow) * perGram * dt) / (ml * 1.03 * 3.9));
}

// seconds until the milk reaches the target at this flow
function forecast(T, flow, steamT) {
  let t = 0, x = T;
  while (x < prefs.milk.targetC && t < 120 && flow > 0.05) { x = heat(x, flow, steamT, 0.5); t += 0.5; }
  return x >= prefs.milk.targetC ? t : null;
}

// called on every machine snapshot
export function onSteamSnapshot(m) {
  const now = Date.now();
  // the machine may stay in the steam state a while after the steam has stopped
  if (RUNNING.has(m.state) && m.substate !== 'pouringDone') {
    clearTimeout(S.endTimer); S.endTimer = null;
    if (!S.run || S.run.done) {
      S.run = { t0: now, samples: [], milk: prefs.milk.startC, prevView: state.view === 'steam' ? 'setup' : state.view, purge: false, done: false, flowing: false, heating: true };
      S.last = now;
      if (state.view !== 'steam') set({ view: 'steam' });
    }
    const dt = Math.min(1, (now - S.last) / 1000); S.last = now;
    const r = S.run;
    r.purge = m.state === 'steamRinse';
    // The machine first heats the steam; it may already report the substate 'pouring' then, so only the flow tells. The timer, the
    // graph and the milk estimate start at the first real steam, like a shot starts at the first flow.
    if (!r.flowing) {
      const tgt = (state.workflow && state.workflow.steamSettings && state.workflow.steamSettings.targetTemperature) || 0;
      const hot = !tgt || m.steamTemp == null || m.steamTemp >= tgt - 15; // still heating up to the set temperature
      // fallback: steam that flows for 3 s counts even if the temperature never looks hot, so the stop time always works
      if (m.flow > 0.2) r.flowSince = r.flowSince || now; else r.flowSince = 0;
      if (r.purge || (m.flow > 0.2 && (hot || now - r.flowSince >= 3000))) { r.flowing = true; r.t0 = now; r.samples = []; r.milk = prefs.milk.startC; }
      else { r.heating = true; return; }
    }
    r.heating = false;
    // The machine's own steam timer stops a few seconds late, so stop it here at the set time.
    const limit = (state.workflow && state.workflow.steamSettings && state.workflow.steamSettings.duration) || 0;
    if (!r.purge && steamStopDue((now - r.t0) / 1000, limit, r.stopped)) {
      r.stopped = true;
      api.requestState('idle').catch(() => {});
    }
    if (!r.purge) r.milk = heat(r.milk, m.flow, m.steamTemp, dt);
    r.samples.push({ t: (now - r.t0) / 1000, steamT: m.steamTemp, pressure: m.pressure, flow: m.flow, milk: r.milk });
    if (r.samples.length > 1500) r.samples.shift();
  } else if (S.run && !S.run.done) {
    S.run.done = true;
    S.run.endAt = (now - S.run.t0) / 1000;
    emit();
    // show the result for a moment, then go back
    S.endTimer = setTimeout(() => { if (state.view === 'steam') set({ view: S.run.prevView || 'setup' }); }, 4000);
  }
}

const wfSteam = () => ({ flow: 1.5, targetTemperature: 150, duration: 40, ...((state.workflow && state.workflow.steamSettings) || {}) });
const pushSteam = debounce(async (ss) => {
  try { state.workflow = await api.updateWorkflow({ steamSettings: ss }); emit(); }
  catch (e) { toast('Could not change steam: ' + e.message); }
}, 400);

const steaming = () => !!(S.run && !S.run.done);

export function steamKey() { return JSON.stringify([!!S.run, S.run && S.run.done, S.run && S.run.purge, S.run && S.run.heating, wfSteam(), prefs.milk]); }

const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// While steaming the setup is view only; it can be changed once steaming ends
// (or as always by double-tapping Steam in the header).
function row(k, label, val, unit, sub, locked) {
  return `<div class="ssrow"><span><span style="font-size:15px">${label}</span>${sub ? `<br><span class="faint" style="font-size:12px">${sub}</span>` : ''}</span>
    <span style="display:flex;align-items:center;gap:8px">${locked ? '' : `<button class="sbtn sm" data-ss="${k}" data-d="-1" aria-label="Less ${label}">−</button>`}
    <span class="mono" style="min-width:78px;text-align:${locked ? 'right' : 'center'};font-size:18px">${val}<small> ${unit}</small></span>
    ${locked ? '' : `<button class="sbtn sm" data-ss="${k}" data-d="1" aria-label="More ${label}">+</button>`}</span></div>`;
}

export function renderSteam(el) {
  const ss = wfSteam(), mk = prefs.milk, r = S.run;
  el.innerHTML = `
  <div class="steamlive">
    <div class="sstop">
      <span style="display:flex;align-items:center;gap:14px"><span class="sdot ${r && !r.done ? 'on' : ''}"></span>
        <span style="font-size:26px;font-weight:700" data-sl="title">Steaming</span>
        <span class="faint" style="font-size:14px" data-sl="sub"></span></span>
      <span style="display:flex;align-items:baseline;gap:8px"><span class="mono" style="font-size:44px;font-weight:500" data-sl="clock">0:00</span><span class="mono faint" style="font-size:16px">${ss.duration ? '/ ' + mmss(ss.duration) : 'manual'}</span></span>
    </div>
    <div class="ssleft">
      <div class="card" style="padding:12px 16px 6px;flex:1;min-height:0;display:flex;flex-direction:column">
        <div class="row" style="font-size:12px"><span class="label">LIVE</span>
          <span style="display:flex;gap:14px"><span style="color:var(--cream)">— milk (estimate)</span><span style="color:#ff7a7a">— steam temp</span><span style="color:#4c9bff">— pressure</span><span class="faint">· · · forecast</span></span></div>
        <div data-sl="chart" style="flex:1;min-height:0"></div>
      </div>
      <div class="ssstats">
        <div class="card sst"><span class="k"><i style="background:var(--cream)"></i>MILK</span><span class="mono v" data-sl="milk">–</span><span class="faint s" data-sl="milkSub"></span></div>
        <div class="card sst"><span class="k"><i style="background:#ff7a7a"></i>STEAM</span><span class="mono v" data-sl="steamT">–</span><span class="faint s">°C at the heater</span></div>
        <div class="card sst"><span class="k"><i style="background:#4c9bff"></i>PRESSURE</span><span class="mono v" data-sl="press">–</span><span class="faint s">bar</span></div>
        <div class="card sst"><span class="k"><i style="background:var(--green)"></i>FLOW</span><span class="mono v" data-sl="flow">–</span><span class="faint s">ml/s of water</span></div>
      </div>
    </div>
    <div class="ssright">
      <div class="card" style="padding:14px 18px;display:flex;flex-direction:column;gap:10px">
        <div class="row"><span class="label">MILK · ESTIMATE</span><span class="mono" style="font-size:22px"><span data-sl="milk2">–</span> <span class="faint" style="font-size:14px">→ ${mk.targetC}°</span></span></div>
        <div class="mbar2"><i data-sl="bar"></i><b style="left:${((mk.targetC - mk.startC) / (70 - mk.startC)) * 100}%"></b></div>
        <div class="row mono faint" style="font-size:12px"><span>${mk.startC}° start</span><span style="color:var(--amber)" data-sl="eta"></span></div>
      </div>
      <div class="card" style="padding:10px 18px">
        <div class="row" style="padding-bottom:4px"><span class="label">SETUP</span><span class="faint" style="font-size:11px">${steaming() ? 'view only while steaming' : 'for the next steam'}</span></div>
        ${row('flow', 'Steam flow', fx(ss.flow, 2), 'ml/s', 'more = faster, wetter', steaming())}
        ${row('targetTemperature', 'Steam temperature', ss.targetTemperature ? fx(ss.targetTemperature, 0) : 'off', ss.targetTemperature ? '°' : '', ss.targetTemperature ? '' : 'turn on in Steam settings', steaming())}
        ${row('duration', 'Stop after', ss.duration ? mmss(ss.duration) : 'off', '', 'or tap Stop', steaming())}
        ${row('ml', 'Milk', mk.ml, 'ml', `from ${mk.startC}°`, steaming())}
        ${row('targetC', 'Target', mk.targetC, '°', '', steaming())}
      </div>
      <button class="go" style="margin-top:auto;height:64px;flex-direction:row;align-items:center;justify-content:center;gap:10px;font-size:18px" data-sl="stop"><span style="width:14px;height:14px;border-radius:3px;background:currentColor"></span>Stop steam</button>
    </div>
  </div>`;
  el.querySelectorAll('[data-ss]').forEach((b) => b.addEventListener('click', () => {
    if (steaming()) return;
    const k = b.dataset.ss, d = +b.dataset.d;
    if (k === 'ml' || k === 'targetC') {
      const lim = k === 'ml' ? [50, 1000, 25] : [40, 75, 1];
      prefs.milk = { ...prefs.milk, [k]: Math.min(lim[1], Math.max(lim[0], prefs.milk[k] + d * lim[2])) };
      savePrefs(); emit(); return;
    }
    const s = wfSteam();
    if (k === 'flow') s.flow = Math.min(3, Math.max(0.4, +(s.flow + d * 0.1).toFixed(2)));
    if (k === 'targetTemperature') { if (!s.targetTemperature) return; s.targetTemperature = Math.min(170, Math.max(120, s.targetTemperature + d * 5)); }
    if (k === 'duration') s.duration = Math.min(180, Math.max(0, (s.duration || 0) + d * 5));
    state.workflow = { ...(state.workflow || {}), steamSettings: s };
    emit(); pushSteam(s);
  }));
  el.querySelector('[data-sl="stop"]').addEventListener('click', () => {
    if (S.run && !S.run.done) actions.toggle('steam');
    else set({ view: (S.run && S.run.prevView) || 'setup' });
  });
  patchSteam(el);
}

function chart(host, r) {
  const W = Math.max(300, host.clientWidth), H = Math.max(160, host.clientHeight);
  const L = 40, R = 46, T = 10, B = 24;
  const ss = wfSteam();
  const now = r ? (r.done ? r.endAt : (Date.now() - r.t0) / 1000) : 0;
  const eta = r && !r.done ? forecast(r.milk, state.machine.flow, state.machine.steamTemp) : null;
  const tot = Math.max(30, ss.duration || 0, now + (eta || 0) + 5);
  const X = (t) => L + (t / tot) * (W - L - R);
  const YT = (v) => T + (H - T - B) * (1 - Math.max(0, Math.min(180, v)) / 180);
  const YP = (v) => T + (H - T - B) * (1 - Math.max(0, Math.min(4, v)) / 4);
  const o = [`<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="display:block">`];
  for (const v of [0, 30, 60, 90, 120, 150, 180]) o.push(`<line x1="${L}" x2="${W - R}" y1="${YT(v)}" y2="${YT(v)}" stroke="#2A2421"/><text x="${L - 6}" y="${YT(v) + 4}" fill="#6F6862" font-size="11" text-anchor="end">${v}°</text>`);
  for (const b of [1, 2, 3]) o.push(`<text x="${W - R + 6}" y="${YP(b) + 4}" fill="#4c9bff" font-size="11">${b} bar</text>`);
  for (let s = 0; s <= tot; s += tot > 60 ? 15 : 5) o.push(`<text x="${X(s)}" y="${H - 6}" fill="#6F6862" font-size="11" text-anchor="middle">${s}s</text>`);
  const tg = prefs.milk.targetC;
  o.push(`<rect x="${L}" y="${YT(tg + 5)}" width="${W - L - R}" height="${YT(tg - 5) - YT(tg + 5)}" fill="#F5A524" opacity=".08"/><line x1="${L}" x2="${W - R}" y1="${YT(tg)}" y2="${YT(tg)}" stroke="#F5A524" stroke-dasharray="4 4" opacity=".7"/><text x="${W - R - 4}" y="${YT(tg) - 6}" fill="#F5A524" font-size="11" text-anchor="end">target ${tg}°</text>`);
  if (ss.duration) o.push(`<line x1="${X(ss.duration)}" x2="${X(ss.duration)}" y1="${T}" y2="${H - B}" stroke="#8d857e" stroke-dasharray="2 4"/>`);
  const sm = (r && r.samples) || [];
  const line = (f, Y) => sm.map((s, i) => `${i ? 'L' : 'M'}${X(s.t).toFixed(1)} ${Y(f(s)).toFixed(1)}`).join('');
  if (sm.length > 1) {
    o.push(`<path d="${line((s) => s.steamT || 0, YT)}" stroke="#ff7a7a" stroke-width="2.5" fill="none"/>`);
    o.push(`<path d="${line((s) => s.pressure || 0, YP)}" stroke="#4c9bff" stroke-width="2" fill="none"/>`);
    o.push(`<path d="${line((s) => s.milk, YT)}" stroke="#F2E8DC" stroke-width="3.5" fill="none" stroke-linecap="round"/>`);
    const lst = sm[sm.length - 1];
    if (eta) o.push(`<path d="M${X(lst.t)} ${YT(lst.milk)}L${X(lst.t + eta)} ${YT(tg)}" stroke="#F2E8DC" stroke-width="2" stroke-dasharray="3 5" opacity=".6"/><circle cx="${X(lst.t + eta)}" cy="${YT(tg)}" r="5" fill="none" stroke="#F5A524" stroke-width="2"/>`);
    o.push(`<circle cx="${X(lst.t)}" cy="${YT(lst.milk)}" r="6" fill="#F2E8DC"/>`);
  }
  o.push('</svg>');
  host.innerHTML = o.join('');
}

export function patchSteam(el) {
  const r = S.run, m = state.machine, ss = wfSteam();
  const q = (k) => el.querySelector(`[data-sl="${k}"]`);
  if (!q('clock')) return;
  const t = r && !r.heating ? (r.done ? r.endAt : (Date.now() - r.t0) / 1000) : 0;
  q('clock').textContent = mmss(t);
  q('title').textContent = !r ? 'Steam' : r.done ? 'Steam done' : r.heating ? 'Heating the steam' : r.purge ? 'Purging the wand' : 'Steaming';
  q('sub').textContent = r && r.heating ? 'the timer starts when the steam does' : r && r.done ? `milk ≈ ${Math.round(r.milk)}° · going back in a moment` : 'back to where you were when it ends';
  const milk = r ? r.milk : prefs.milk.startC;
  q('milk').textContent = `${Math.round(milk)}°`; q('milk2').textContent = `${Math.round(milk)}°`;
  const eta = r && !r.done ? forecast(r.milk, m.flow, m.steamTemp) : null;
  const tg = prefs.milk.targetC;
  q('milkSub').textContent = milk >= tg ? 'at target' : eta != null ? `→ ${tg}° in ≈ ${Math.round(eta)} s` : '';
  q('eta').textContent = milk >= tg ? 'target reached' : eta != null ? `${tg}° target · ≈ ${Math.round(eta)} s to go` : `${tg}° target`;
  q('bar').style.width = `${Math.max(0, Math.min(100, ((milk - prefs.milk.startC) / (70 - prefs.milk.startC)) * 100))}%`;
  q('steamT').textContent = m.steamTemp != null ? fx(m.steamTemp, 0) : '–';
  q('press').textContent = fx(m.pressure || 0);
  q('flow').textContent = fx(m.flow || 0, 2);
  q('stop').innerHTML = r && !r.done ? '<span style="width:14px;height:14px;border-radius:3px;background:currentColor"></span>Stop steam' : 'Back';
  chart(q('chart'), r);
  void ss;
}
