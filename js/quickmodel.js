// Quick profiles: the simple Pressure and Flow profiles of Decent's own app.
// Three phases (preinfuse, hold, decline) and a weight to stop at.
//
// A DE1 profile is a list of steps. A Quick profile has `type` "pressure" or
// "flow" and steps in the exact shape the Decent app generates from its simple
// editor (profile.tcl): a flow preinfusion that ends when the pressure rises,
// then hold and decline in pressure (or flow). parseQuick() reads them back;
// a profile whose steps don't fit returns null and opens in the Steps editor.

const n = (v, d = 0) => (v === '' || v == null || isNaN(+v) ? d : +v);
const r1 = (v) => Math.round(v * 10) / 10;
const clone = (x) => JSON.parse(JSON.stringify(x));

export function blankQuick(kind = 'pressure') {
  const pressure = kind === 'pressure';
  return {
    kind, title: 'New profile', notes: '', weight: 36, temps: [92, 92, 92],
    pre: { secs: 20, flow: pressure ? 8 : 4, exitP: 4 },
    hold: { secs: pressure ? 16 : 8, level: pressure ? 6 : 2.2, limit: pressure ? 0 : 8.6 },
    decline: { secs: pressure ? 30 : 17, to: pressure ? 4 : 1.2 },
  };
}

// Switching between Pressure and Flow keeps times, temperatures and weight.
export function switchKind(m, kind) {
  if (m.kind === kind) return m;
  const b = blankQuick(kind);
  return { ...m, kind, pre: { ...m.pre, flow: b.pre.flow }, hold: { ...b.hold, secs: m.hold.secs }, decline: { ...b.decline, secs: m.decline.secs } };
}

const exitOver = (s) => s.exit && s.exit.type === 'pressure' && s.exit.condition === 'over';
const limitOf = (s) => (s.limiter && n(s.limiter.value) > 0 ? n(s.limiter.value) : 0);

// Decaid does not keep the `type` field, so a real profile arrives without it: then the shape of the steps
// decides (Pressure first, then Flow). A `type` that is there is respected ("advanced" is never Quick).
export function parseQuick(profile) {
  if (!profile || !Array.isArray(profile.steps) || !profile.steps.length) return null;
  const t = profile.type;
  if (t === 'pressure' || t === 'flow') return parseAs(profile, t);
  if (t) return null;
  return parseAs(profile, 'pressure') || parseAs(profile, 'flow');
}

function parseAs(profile, kind) {
  const steps = profile.steps;
  const m = blankQuick(kind);
  m.title = profile.title || ''; m.notes = profile.notes || ''; m.weight = n(profile.target_weight, 0);
  let i = 0;
  // preinfusion: one or two flow steps that end on pressure (the second is the first's temperature boost)
  const pre = [];
  while (i < steps.length && pre.length < 2 && steps[i].pump === 'flow' && exitOver(steps[i])) pre.push(steps[i++]);
  m.pre = pre.length ? { secs: r1(pre.reduce((a, s) => a + n(s.seconds), 0)), flow: n(pre[0].flow), exitP: n(pre[0].exit.value) } : { ...m.pre, secs: 0 };
  const t0 = pre.length ? n(pre[0].temperature) : null;
  let limit = 0, tHold = null, tDecline = null;
  m.hold.secs = 0; m.decline.secs = 0;
  if (kind === 'pressure') {
    let rise = 0;
    if (i < steps.length && /forced rise/i.test(steps[i].name || '') && steps[i].pump === 'pressure') { const s = steps[i++]; rise = n(s.seconds); limit = limitOf(s); m.hold.level = n(s.pressure); tHold = n(s.temperature); }
    if (i < steps.length && steps[i].pump === 'pressure' && steps[i].transition !== 'smooth') { const s = steps[i++]; m.hold = { secs: r1(rise + n(s.seconds)), level: n(s.pressure), limit: limitOf(s) || limit }; limit = m.hold.limit; tHold = tHold ?? n(s.temperature); } else if (rise) return null;
    if (i < steps.length && steps[i].pump === 'pressure' && steps[i].transition === 'smooth') { const s = steps[i++]; m.decline = { secs: n(s.seconds), to: n(s.pressure) }; limit = limit || limitOf(s); tDecline = n(s.temperature); }
    m.hold.limit = limit;
  } else {
    if (i < steps.length && steps[i].pump === 'flow' && steps[i].transition !== 'smooth' && !steps[i].exit) { const s = steps[i++]; m.hold = { secs: n(s.seconds), level: n(s.flow), limit: limitOf(s) }; limit = m.hold.limit; tHold = n(s.temperature); }
    if (i < steps.length && steps[i].pump === 'flow' && steps[i].transition === 'smooth' && !steps[i].exit) { const s = steps[i++]; m.decline = { secs: n(s.seconds), to: n(s.flow) }; limit = limit || limitOf(s); tDecline = n(s.temperature); }
    m.hold.limit = limit;
  }
  if (i < steps.length) return null; // anything else is not a Quick profile
  if (!pre.length && !m.hold.secs && !m.decline.secs) return null;
  const any = t0 ?? tHold ?? tDecline ?? 92;
  m.temps = [t0 ?? any, tHold ?? any, tDecline ?? any];
  return m;
}

// metadata: the profile record's `metadata`. Sweetspot writes `editor` there on every save; "steps" wins over the shape.
export const profileKind = (profile, metadata) => (metadata && metadata.editor === 'steps' ? 'steps' : parseQuick(profile) ? 'quick' : 'steps');

// What to send as `metadata` with a saved profile: keeps what the record has and says which editor saved it.
export const withEditor = (rec, editor) => ({ ...((rec && rec.metadata) || {}), editor });

const step = (name, pump, value, seconds, temp, o = {}) => ({
  name, pump, transition: o.smooth ? 'smooth' : 'fast', temperature: r1(temp), sensor: 'coffee', seconds: r1(seconds), volume: 0, weight: 0,
  flow: pump === 'flow' ? r1(value) : 0, pressure: pump === 'pressure' ? r1(value) : 1,
  ...(o.exit ? { exit: o.exit } : {}),
  limiter: { value: r1(o.limit || 0), range: 0.6 },
});

export function quickSteps(m) {
  const out = [], [t0, t1, t2] = m.temps, pressure = m.kind === 'pressure';
  if (m.pre.secs > 0) out.push(step('preinfusion', 'flow', m.pre.flow, m.pre.secs, t0, { exit: { type: 'pressure', condition: 'over', value: r1(m.pre.exitP) } }));
  if (m.hold.secs > 0) {
    if (pressure) {
      let secs = m.hold.secs;
      if (secs > 3) { out.push(step('forced rise', 'pressure', m.hold.level, 3, t1, { limit: m.hold.limit })); secs -= 3; }
      out.push(step('rise and hold', 'pressure', m.hold.level, secs, t1, { limit: m.hold.limit }));
    } else out.push(step('hold', 'flow', m.hold.level, m.hold.secs, t1, { limit: m.hold.limit }));
  }
  if (m.decline.secs > 0) out.push(step('decline', pressure ? 'pressure' : 'flow', m.decline.to, m.decline.secs, t2, { smooth: true, limit: m.hold.limit }));
  if (!out.length) out.push(step('empty', 'flow', 0, 0, t0));
  return out;
}

// base: the profile this one was opened from (keeps author and anything else we don't edit)
export function toQuickProfile(m, base = {}) {
  return {
    ...clone(base), version: '2', title: m.title, notes: m.notes || '', author: base.author || '', beverage_type: base.beverage_type || 'espresso',
    type: m.kind, steps: quickSteps(m), tank_temperature: n(base.tank_temperature, 0), target_weight: r1(m.weight), target_volume: 0, target_volume_count_start: 0,
  };
}

// The curve for the chart: segments of {phase, kind, pts:[[t, v]]} on one axis (bar for Pressure, ml/s for Flow).
export function quickCurve(m) {
  const pressure = m.kind === 'pressure', segs = [];
  let t = 0;
  if (m.pre.secs > 0) {
    segs.push({ phase: 0, pts: pressure ? [[t, 1], [t + m.pre.secs * 0.4, m.pre.exitP * 0.8], [t + m.pre.secs, m.pre.exitP]] : [[t, m.pre.flow], [t + m.pre.secs, m.pre.flow]] });
    t += m.pre.secs;
  }
  let prev = pressure ? m.pre.exitP : m.pre.flow;
  if (m.hold.secs > 0) {
    segs.push({ phase: 1, jump: [t, prev, m.hold.level], pts: [[t, m.hold.level], [t + m.hold.secs, m.hold.level]] });
    t += m.hold.secs; prev = m.hold.level;
  }
  if (m.decline.secs > 0) {
    segs.push({ phase: 2, pts: [[t, prev], [t + m.decline.secs * 0.5, (prev + m.decline.to) / 2 + (prev - m.decline.to) * 0.05], [t + m.decline.secs, m.decline.to]] });
    t += m.decline.secs;
  }
  return { segs, total: Math.max(t, 20) };
}
