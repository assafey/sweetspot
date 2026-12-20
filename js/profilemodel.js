// Profiles as phases: Fill → Pause → Pour → Finish.
//
// A DE1 profile is a list of steps. The step-by-step editor works on four
// phases instead and turns them back into steps when saving. Each phase keeps
// the original steps it was read from; a phase the user doesn't touch is saved
// exactly as it was, so opening and saving a profile never changes it by
// accident. Profiles whose steps don't fit the phases open in the raw editor.

const n = (v, d = 0) => (v === '' || v == null || isNaN(+v) ? d : +v);
const r1 = (v) => Math.round(v * 10) / 10;
const clone = (x) => JSON.parse(JSON.stringify(x));

const isFillName = (s) => /pre.?fill|fill|pre.?inf|temp boost|start/i.test(s.name || '');
const exitOf = (s) => (s.exit && s.exit.type ? { type: s.exit.type, condition: s.exit.condition, value: n(s.exit.value) } : null);
const limitOf = (s) => (s.limiter && n(s.limiter.value) > 0 ? n(s.limiter.value) : null);
const val = (s) => (s.pump === 'pressure' ? n(s.pressure) : n(s.flow));

// ---------------- defaults ----------------

export function blankModel() {
  return {
    title: 'New profile', notes: '', temp: 92, perPhaseTemp: false,
    fill: { on: true, mode: 'flow', flow: 4, pressure: 4, cap: 0, prefill: 0, exitPressure: { on: true, v: 4 }, exitWeight: { on: false, v: 4 }, exitDrops: { on: false, v: 0.5 }, maxSecs: 15, temp: 92, dirty: true },
    pause: { on: false, kind: 'soak', pressure: 3, secs: 8, exitBelow: 2.2, flowUnder: 3, exitWeight: { on: false, v: 4 }, exitDrops: { on: false, v: 0.5 }, relax: { on: false, pressure: 0.1, secs: 6 }, temp: 92, dirty: true },
    pour: { shape: 'flat', pressure: 9, rise: 'jump', riseSecs: 0, holdSecs: 0, endPressure: 6, declineSecs: 25, flow: 2, ceiling: 9, capOn: false, cap: 4, capAfterRise: false, scan: { start: 3.5, end: 1.0, step: 0.2, maxP: 6 }, pressurize: { on: false, to: 7.7, maxFlow: 3.5 }, latch: false, latchSecs: 60, temp: 92, dirty: true },
    finish: { weight: 36, volumeOn: false, volume: 0 },
    meta: { kind: 'espresso' },
  };
}

// ---------------- reading a profile ----------------

export function fromProfile(p) {
  const steps = (p.steps || []).map(clone);
  const m = blankModel();
  m.title = p.title || 'Untitled';
  m.notes = p.notes || '';
  m.finish = { weight: n(p.target_weight, 0), volumeOn: n(p.target_volume, 0) > 0 && n(p.target_weight, 0) === 0 ? true : n(p.target_volume, 0) > n(p.target_weight, 0) + 0.5, volume: n(p.target_volume, 0) };
  m.meta = { kind: p.beverage_type || 'espresso', base: clone(p) };
  ['fill', 'pause', 'pour'].forEach((k) => { m[k].dirty = false; m[k].steps = []; });
  let i = 0;
  const at = (k) => steps[k];

  // ---- Fill: leading steps that fill the puck (named fill/preinfusion, or ending on pressure over)
  const fillSteps = [];
  const fillLike = (x) => x && !/pressur|ramp|rise/i.test(x.name || '') && (isFillName(x) || /^pi$/i.test(x.name || '')
    || (exitOf(x) && exitOf(x).type === 'pressure' && exitOf(x).condition === 'over' && (x.pump === 'flow' ? n(x.flow) >= 3 : n(x.pressure) <= 6)));
  while (fillLike(at(i)) && fillSteps.length < 4) { fillSteps.push(at(i)); i += 1; }
  if (fillSteps.length) {
    const main = fillSteps[fillSteps.length - 1], ex = exitOf(main);
    m.fill = {
      ...m.fill, on: true, mode: main.pump, flow: n(main.flow), pressure: n(main.pressure), cap: limitOf(main) || 0,
      prefill: fillSteps.length > 1 ? n(fillSteps[0].seconds) : 0,
      exitPressure: { on: !!(ex && ex.type === 'pressure'), v: ex && ex.type === 'pressure' ? ex.value : 4 },
      exitWeight: { on: n(main.weight) > 0, v: n(main.weight) > 0 ? n(main.weight) : 4 },
      exitDrops: { on: false, v: 0.5 }, maxSecs: n(main.seconds), temp: n(main.temperature, 92), dirty: false, steps: fillSteps,
    };
  } else m.fill = { ...m.fill, on: false, dirty: false, steps: [] };

  // ---- Pause: bloom (pump off until pressure falls), compress (hold until flow drops), soak
  const s = at(i);
  if (s) {
    const ex = exitOf(s);
    let kind = null;
    if (s.pump === 'flow' && n(s.flow) === 0 && (!ex || (ex.type === 'pressure' && ex.condition === 'under'))) kind = 'bloom';
    else if (s.pump === 'pressure' && ex && ex.type === 'flow' && ex.condition === 'under' && n(s.pressure) <= 4.5 && !limitOf(s)) kind = 'compress';
    else if (s.pump === 'pressure' && n(s.pressure) <= 4.5 && (/soak|infus|pause|bloom|wait/i.test(s.name || '') || n(s.weight) > 0)) kind = 'soak';
    else if (s.pump === 'pressure' && n(s.pressure) <= 1.5 && n(s.flow) === 0 && n(s.seconds) <= 30) kind = 'soak';
    if (kind) {
      const ps = [s]; i += 1;
      const relaxStep = at(i) && at(i).pump === 'pressure' && n(at(i).pressure) <= 0.5 && !exitOf(at(i)) ? at(i) : null;
      if (relaxStep) { ps.push(relaxStep); i += 1; }
      m.pause = {
        ...m.pause, on: true, kind, pressure: n(s.pressure), secs: n(s.seconds),
        exitBelow: kind === 'bloom' && ex ? ex.value : 2.2, exitBelowOn: kind !== 'bloom' || !!ex, flowUnder: kind === 'compress' ? ex.value : 3,
        exitWeight: { on: n(s.weight) > 0, v: n(s.weight) > 0 ? n(s.weight) : 4 }, exitDrops: { on: false, v: 0.5 },
        relax: { on: !!relaxStep, pressure: relaxStep ? n(relaxStep.pressure) : 0.1, secs: relaxStep ? n(relaxStep.seconds) : 6 },
        temp: n(s.temperature, 92), dirty: false, steps: ps,
      };
    } else m.pause = { ...m.pause, on: false, dirty: false, steps: [] };
  }

  // ---- Pour: everything left must match one of the shapes
  const rest = steps.slice(i);
  const pour = readPour(rest, p.title);
  if (!pour) return { model: null, reason: `${rest.length} step${rest.length === 1 ? '' : 's'} after the fill don't match a pour shape` };
  m.pour = { ...m.pour, ...pour, dirty: false, steps: rest };
  const temps = new Set(steps.map((x) => n(x.temperature)));
  m.perPhaseTemp = temps.size > 1;
  m.temp = n((steps[0] || {}).temperature, 92);
  return { model: m };
}

function readPour(rest, title) {
  if (!rest.length) return null;
  let k = 0;
  const out = {};
  // optional Pressurize: a pressure step that ends on "pressure over", usually smooth
  const pz = rest[0];
  if (rest.length > 1 && pz.pump === 'pressure' && exitOf(pz) && exitOf(pz).type === 'pressure' && exitOf(pz).condition === 'over' && n(pz.pressure) >= 6) {
    out.pressurize = { on: true, to: exitOf(pz).value, maxFlow: limitOf(pz) || 0 };
    k = 1;
  }
  const r = rest.slice(k).filter((s, j, a) => !(n(s.seconds) === 0 && a.length > 1 && j < a.length - 1)) // 0-second latch steps
    .filter((s, j, a) => !(j === a.length - 1 && a.length > 1 && val(s) === 0 && n(s.seconds) <= 2)); // a short 'reset' step at the end
  const latch = rest.slice(k).some((s) => n(s.seconds) === 0);
  const T = n((r[0] || rest[0]).temperature, 92);
  // Flow scan: many flow steps, each ending when flow drops under a value just below it
  const flows = r.filter((s) => s.pump === 'flow');
  if (flows.length >= 5 && flows.length >= r.length - 2) {
    const scanned = flows.filter((s) => exitOf(s) && exitOf(s).type === 'flow');
    if (scanned.length < 3) return null;
    const pre = r.filter((s) => s.pump === 'pressure');
    return {
      ...out, shape: 'scan', temp: T, pressure: pre.length ? n(pre[0].pressure) : 0, riseSecs: pre.length ? n(pre[0].seconds) : 0,
      scan: { start: n(scanned[0].flow), end: n(scanned[scanned.length - 1].flow), step: r1(Math.abs(n(scanned[0].flow) - n(scanned[1].flow))) || 0.2, maxP: limitOf(scanned[0]) || n(scanned[0].pressure) || 6, list: flows.map((s) => n(s.flow)) },
    };
  }
  // rise-and-hold before a scan (Gagné): pressure step then scan
  if (r.length >= 6 && r[0].pump === 'pressure' && r.slice(1).every((s) => s.pump === 'flow')) {
    const sc = readPour(r.slice(1), title);
    if (sc && sc.shape === 'scan') return { ...out, ...sc, pressure: n(r[0].pressure), riseSecs: n(r[0].seconds) };
  }
  if (r.every((s) => s.pump === 'flow')) {
    const last = r.reduce((a, s) => (n(s.seconds) > n(a.seconds) ? s : a), r[r.length - 1]);
    const ceiling = limitOf(last) || Math.max(0, ...r.map((s) => limitOf(s) || 0)) || null;
    return { ...out, shape: ceiling ? 'adaptive' : 'flow', flow: n(last.flow), ceiling: ceiling || 9, latch, latchSecs: n(last.seconds), smooth: last.transition === 'smooth', temp: n(last.temperature, T), riseSecs: 0 };
  }
  if (r.every((s) => s.pump === 'pressure') && r.length <= 4) {
    // rise (optional) · hold (optional) · decline (optional)
    const capStep = r.find((s) => limitOf(s));
    const cap = capStep ? limitOf(capStep) : 0;
    const firstNoCap = cap && !limitOf(r[0]);
    let rise = null, hold = null, dec = null;
    const peak = Math.max(...r.map((s) => n(s.pressure)));
    for (const s of r) {
      const p = n(s.pressure);
      if (p === peak && !hold && !rise && !dec && (s.transition === 'smooth' || r.length > 1 && n(s.seconds) <= 5 && (firstNoCap || r.indexOf(s) === 0))) rise = s;
      else if (p === peak && !dec) hold = hold ? { ...hold, seconds: n(hold.seconds) + n(s.seconds) } : s;
      else if (p < peak && (hold || rise) && !dec) dec = s;
      else if (dec && p === n(dec.pressure)) continue; // holding at the end pressure
      else return null;
    }
    const endP = dec ? n(dec.pressure) : peak;
    const shape = dec ? (/turbo/i.test(title || '') ? 'turbo' : 'declining') : 'flat';
    return {
      ...out, shape, pressure: peak, rise: rise && rise.transition === 'smooth' ? 'ramp' : 'jump', riseSecs: rise ? n(rise.seconds) : 0,
      holdSecs: hold ? n(hold.seconds) : 0, endPressure: endP, declineSecs: dec ? n(dec.seconds) : 0,
      capOn: !!cap, cap: cap || 4, capAfterRise: !!firstNoCap, temp: n(r[r.length - 1].temperature, T),
    };
  }
  return null;
}

// ---------------- writing steps ----------------

const step = (name, pump, value, seconds, temp, o = {}) => ({
  name, pump, transition: o.smooth ? 'smooth' : 'fast', temperature: r1(temp), sensor: 'coffee', seconds: r1(seconds),
  volume: o.volume != null ? o.volume : 100, weight: o.weight || 0,
  flow: pump === 'flow' ? r1(value) : o.flow != null ? r1(o.flow) : 0,
  pressure: pump === 'pressure' ? r1(value) : o.pressure != null ? r1(o.pressure) : 0,
  ...(o.exit ? { exit: o.exit } : {}),
  limiter: { value: r1(o.limit || 0), range: 0.6 },
});

const tempFor = (m, ph) => (m.perPhaseTemp ? m[ph].temp : m.temp);

function fillSteps(m) {
  const f = m.fill;
  if (!f.on) return [];
  if (!f.dirty && f.steps) return f.steps.map((s) => ({ ...clone(s), temperature: r1(tempFor(m, 'fill')) }));
  const v = f.mode === 'flow' ? f.flow : f.pressure, T = tempFor(m, 'fill');
  const o = { limit: f.cap, weight: f.exitWeight.on ? f.exitWeight.v : f.exitDrops.on ? f.exitDrops.v : 0, flow: f.mode === 'pressure' ? f.cap || 8 : undefined, pressure: f.mode === 'flow' ? f.exitPressure.v : undefined };
  const out = [];
  if (f.prefill > 0) out.push(step('Prefill', f.mode, v, f.prefill, T, { ...o, weight: 0 }));
  out.push(step('Fill', f.mode, v, f.maxSecs || 15, T, { ...o, exit: f.exitPressure.on ? { type: 'pressure', condition: 'over', value: f.exitPressure.v } : undefined }));
  return out;
}

function pauseSteps(m) {
  const p = m.pause;
  if (!p.on) return [];
  const T = tempFor(m, 'pause');
  if (!p.dirty && p.steps) return p.steps.map((s) => ({ ...clone(s), temperature: r1(T) }));
  const w = p.exitWeight.on ? p.exitWeight.v : p.exitDrops.on ? p.exitDrops.v : 0;
  const out = [];
  if (p.kind === 'bloom') out.push(step('Bloom', 'flow', 0, p.secs || 40, T, { weight: w, exit: p.exitBelowOn !== false ? { type: 'pressure', condition: 'under', value: p.exitBelow } : undefined }));
  else if (p.kind === 'compress') out.push(step('Compress', 'pressure', p.pressure, p.secs || 12, T, { weight: w, exit: { type: 'flow', condition: 'under', value: p.flowUnder } }));
  else out.push(step('Soak', 'pressure', p.pressure, p.secs, T, { weight: w }));
  if (p.relax.on) out.push(step('Relax', 'pressure', p.relax.pressure, p.relax.secs, T, { volume: 0 }));
  return out;
}

function pourSteps(m) {
  const p = m.pour, T = tempFor(m, 'pour');
  if (!p.dirty && p.steps) return p.steps.map((s) => ({ ...clone(s), temperature: r1(T) }));
  const out = [];
  if (p.pressurize && p.pressurize.on) out.push(step('Pressurize', 'pressure', Math.max(p.pressurize.to + 1, 9), 6, T, { smooth: true, limit: p.pressurize.maxFlow, exit: { type: 'pressure', condition: 'over', value: p.pressurize.to } }));
  const cap = p.capOn ? p.cap : 0;
  if (p.shape === 'flat') out.push(step('Pour', 'pressure', p.pressure, 127, T, { limit: cap, smooth: p.rise === 'ramp' }));
  if (p.shape === 'declining' || p.shape === 'turbo') {
    if (p.riseSecs > 0) out.push(step('Rise', 'pressure', p.pressure, p.riseSecs, T, { smooth: p.rise === 'ramp', limit: p.capAfterRise ? 0 : cap }));
    if (p.holdSecs > 0 || p.riseSecs === 0) out.push(step('Hold', 'pressure', p.pressure, Math.max(p.holdSecs, p.riseSecs === 0 ? 1 : 0), T, { limit: cap }));
    out.push(step('Decline', 'pressure', p.endPressure, p.declineSecs || 30, T, { smooth: true, limit: cap }));
  }
  if (p.shape === 'flow') out.push(step('Pour', 'flow', p.flow, 127, T, { smooth: p.rise === 'ramp' }));
  if (p.shape === 'adaptive') {
    if (p.latch) out.push(step('Start from current flow', 'flow', Math.min(p.flow, 1.5), 0, T, { limit: p.ceiling, exit: { type: 'pressure', condition: 'over', value: 0 } }));
    out.push(step('Pour', 'flow', p.flow, p.latch ? p.latchSecs || 60 : 127, T, { smooth: p.latch || p.rise === 'ramp', limit: p.ceiling }));
  }
  if (p.shape === 'scan') {
    if (p.pressure > 0 && p.riseSecs > 0) out.push(step('Rise and hold', 'pressure', p.pressure, p.riseSecs, T));
    for (const f of scanList(p.scan)) out.push(step(`Scan ${f.toFixed(1)} ml/s`, 'flow', f, 127, T, { limit: p.scan.maxP, exit: { type: 'flow', condition: 'under', value: r1(f - 0.1) } }));
    out.push(step('Last resort', 'flow', Math.max(0.5, p.scan.end / 2), 127, T, { limit: p.scan.maxP }));
  }
  return out;
}

export function scanList(sc) {
  if (sc.list && !sc.edited) return sc.list.slice(0, -1).length >= 3 ? sc.list.filter((v, i, a) => i < a.length - 1 || v >= sc.end) : sc.list;
  const out = [];
  for (let f = sc.start; f >= sc.end - 1e-9 && out.length < 40; f = r1(f - Math.max(0.1, sc.step))) out.push(r1(f));
  if (out.length && out[out.length - 1] > sc.end + 1e-9) out.push(r1(sc.end));
  return out;
}

export function toProfile(m) {
  const base = (m.meta && m.meta.base) || {};
  const steps = [...fillSteps(m), ...pauseSteps(m), ...pourSteps(m)];
  return {
    ...clone(base),
    version: '2', title: m.title, notes: m.notes || '', author: base.author || '', beverage_type: m.meta.kind || 'espresso',
    type: 'advanced', steps,
    target_weight: r1(m.finish.weight), target_volume: m.finish.volumeOn ? r1(m.finish.volume) : 0,
    target_volume_count_start: base.target_volume_count_start != null ? base.target_volume_count_start : 0,
    tank_temperature: base.tank_temperature != null ? base.tank_temperature : 0,
  };
}

// which phase each generated step belongs to (for the preview bands)
export function stepPhases(m) {
  return [...fillSteps(m).map(() => 'Fill'), ...pauseSteps(m).map(() => 'Pause'), ...pourSteps(m).map(() => 'Pour')];
}

// ---------------- plain words ----------------

const b = (x) => `<b>${x}</b>`;
const fx = (v) => (Math.round(v * 10) / 10).toString();

export function describe(m) {
  const parts = [];
  const T = (ph) => (m.perPhaseTemp ? ` at ${b(fx(m[ph].temp) + '°')}` : '');
  const f = m.fill;
  if (f.on) {
    const how = f.mode === 'flow' ? `Fill at ${b(fx(f.flow) + ' ml/s')}` : `Fill at up to ${b(fx(f.pressure) + ' bar')}${f.cap ? ` (no faster than ${b(fx(f.cap) + ' ml/s')})` : ''}`;
    const until = [f.exitPressure.on && `${b(fx(f.exitPressure.v) + ' bar')}`, f.exitWeight.on && `${b(fx(f.exitWeight.v) + ' g')} in the cup`, f.exitDrops.on && 'the first drops'].filter(Boolean);
    parts.push(['Fill', `${how}${until.length ? ' until ' + until.join(' or ') : ` for ${b(fx(f.maxSecs) + ' s')}`}${T('fill')},`]);
  }
  const p = m.pause;
  if (p.on) {
    const w = p.exitWeight.on ? ` or ${b(fx(p.exitWeight.v) + ' g')} in the cup` : p.exitDrops.on ? ' or the first drops' : '';
    let t = '';
    if (p.kind === 'bloom') t = p.exitBelowOn !== false ? `stop the pump and let it bloom until pressure falls below ${b(fx(p.exitBelow) + ' bar')} (at most ${fx(p.secs)} s)${w}` : `stop the pump and let it bloom for ${b(fx(p.secs) + ' s')}${w}`;
    if (p.kind === 'compress') t = `hold ${b(fx(p.pressure) + ' bar')} until flow drops under ${b(fx(p.flowUnder) + ' ml/s')}${w}`;
    if (p.kind === 'soak') t = `soak at ${b(fx(p.pressure) + ' bar')} for ${b(fx(p.secs) + ' s')}${w}`;
    if (p.relax.on) t += `, then relax for ${b(fx(p.relax.secs) + ' s')}`;
    parts.push(['Pause', `${parts.length ? t : t[0].toUpperCase() + t.slice(1)}${T('pause')},`]);
  }
  const o = m.pour;
  let t = '';
  if (o.pressurize && o.pressurize.on) t += `pressurize to ${b(fx(o.pressurize.to) + ' bar')}${o.pressurize.maxFlow ? ` (flow ≤ ${b(fx(o.pressurize.maxFlow))})` : ''}, then `;
  const cap = o.capOn ? `, flow capped at ${b(fx(o.cap) + ' ml/s')}` : '';
  if (o.shape === 'flat') t += `pour at ${b(fx(o.pressure) + ' bar')}${cap}`;
  if (o.shape === 'declining' || o.shape === 'turbo') t += `${o.rise === 'ramp' && o.riseSecs ? `rise to ${b(fx(o.pressure) + ' bar')} over ${b(fx(o.riseSecs) + ' s')}` : `jump to ${b(fx(o.pressure) + ' bar')}`}${o.holdSecs ? `, hold ${b(fx(o.holdSecs) + ' s')}` : ''}, ease down to ${b(fx(o.endPressure) + ' bar')} over ${b(fx(o.declineSecs) + ' s')}${cap}${o.capOn && o.capAfterRise ? ' after the rise' : ''}`;
  if (o.shape === 'flow') t += `pour at a steady ${b(fx(o.flow) + ' ml/s')}`;
  if (o.shape === 'adaptive') t += `${o.latch ? 'start from the flow the puck allows and rise to' : 'pour at'} ${b(fx(o.flow) + ' ml/s')}, never above ${b(fx(o.ceiling) + ' bar')}`;
  if (o.shape === 'scan') t += `${o.pressure && o.riseSecs > 0 ? `rise to ${b(fx(o.pressure) + ' bar')} for ${b(fx(o.riseSecs) + ' s')}, then ` : ''}pour at ${b(fx(o.scan.start) + ' ml/s')} and step down to ${b(fx(o.scan.end))} whenever the puck can't keep up (${scanList(o.scan).length} steps), never above ${b(fx(o.scan.maxP) + ' bar')}`;
  parts.push(['Pour', `${parts.length ? t : t[0].toUpperCase() + t.slice(1)}${T('pour')},`]);
  const fn = m.finish;
  const stops = [fn.weight > 0 && `${b(fx(fn.weight) + ' g')} in the cup`, fn.volumeOn && fn.volume > 0 && `${b(fx(fn.volume) + ' ml')} of water`].filter(Boolean);
  const maxT = fn.maxOn && fn.maxSecs > 0 ? ` Never longer than ${b(Math.round(fn.maxSecs) + ' s')}.` : '';
  parts.push(['Finish', (stops.length ? `stop at ${stops.join(' or ')}.` : 'stop when you tap Stop.') + maxT]);
  if (!m.perPhaseTemp) parts.push(['', `Water at ${b(fx(m.temp) + '°')}.`]);
  return parts;
}

// short line for the profile list
export function phaseLine(m) {
  const P = { soak: 'Soak', bloom: 'Bloom', compress: 'Compress' };
  const S = { flat: 'Flat', declining: 'Declining', flow: 'Steady flow', adaptive: 'Adaptive pour', turbo: 'Turbo pour', scan: 'Flow scan' };
  return [m.fill.on && (m.fill.mode === 'pressure' ? 'Pressure fill' : 'Fill'), m.pause.on && P[m.pause.kind], S[m.pour.shape]].filter(Boolean).join(' · ');
}

// ---------------- preview timeline from steps ----------------
// Steps that end on a condition get a typical duration so the shape reads well.

export function timeline(steps, phases = []) {
  const out = [];
  let prev = { pressure: 0, flow: 0 };
  steps.forEach((s, i) => {
    const ex = exitOf(s), sec = n(s.seconds);
    let d = sec;
    if (sec === 0) return;
    if (ex || n(s.weight) > 0) d = Math.min(sec, ex && ex.type === 'pressure' && ex.condition === 'under' ? 10 : /scan/i.test(s.name || '') ? 2.5 : 6);
    if (d >= 60) d = 22;
    if (d > 40) d = 30;
    const k = s.pump === 'pressure' ? 'pressure' : 'flow';
    const v = val(s);
    const seg = { phase: phases[i] || '', kind: k === 'flow' && v === 0 ? 'off' : k, v0: s.transition === 'smooth' ? prev[k] : v, v1: v, secs: d, temp: n(s.temperature, 92) };
    if (seg.kind === 'off') { seg.decay0 = prev.pressure || 4; seg.decay1 = ex ? ex.value : 2; }
    const lim = limitOf(s);
    if (lim) seg.cap = [k === 'pressure' ? 'flow' : 'pressure', lim];
    out.push(seg);
    prev = { ...prev, [k]: v };
    if (seg.kind === 'off') prev.pressure = seg.decay1;
    // what the uncontrolled value is when the step ends, if the exit tells us
    if (ex && ex.type === 'pressure' && k !== 'pressure') prev.pressure = ex.value;
    if (ex && ex.type === 'flow' && k !== 'flow') prev.flow = ex.value;
  });
  return out;
}

// "In plain words" for any profile: one sentence per step, then what stops the shot.
export function stepsInWords(p, maxSecs = 0) {
  const n = (v) => (+v || 0), f = (v) => String(Math.round(n(v) * 10) / 10);
  const out = (p.steps || []).map((s, i) => {
    const flow = s.pump !== 'pressure';
    let t = `${i + 1}. ${s.name || 'Step ' + (i + 1)}: ${s.transition === 'smooth' ? 'ramps to' : 'jumps to'} ${flow ? f(s.flow) + ' ml/s' : f(s.pressure) + ' bar'} at ${f(s.temperature)}°`;
    if (s.limiter && n(s.limiter.value) > 0) t += `, never above ${f(s.limiter.value)} ${flow ? 'bar' : 'ml/s'}`;
    t += `, for up to ${f(s.seconds)} s`;
    const ends = [];
    if (s.exit && s.exit.type) ends.push(`${s.exit.type} goes ${s.exit.condition} ${f(s.exit.value)} ${s.exit.type === 'pressure' ? 'bar' : 'ml/s'}`);
    if (n(s.weight) > 0) ends.push(`${f(s.weight)} g is in the cup`);
    if (n(s.volume) > 0 && n(s.volume) < 500) ends.push(`${f(s.volume)} ml is pumped`);
    return t + (ends.length ? `, moving on early when ${ends.join(' or ')}` : '') + '.';
  });
  const stops = [n(p.target_weight) > 0 ? `${f(p.target_weight)} g in the cup` : '', maxSecs > 0 ? `${f(maxSecs)} s` : ''].filter(Boolean);
  out.push(stops.length ? `The shot stops at ${stops.join(' or ')}.` : 'The shot does not stop by itself: stop it by hand.');
  return out;
}
