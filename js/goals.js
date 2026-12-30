// Shot goals and the dial-in helper.
//
// Three goals the user sets on the Brew screen (saved per profile, on the
// machine): preinfusion time, total shot time and cup flow (g/s, how fast the
// coffee runs into the cup once it starts dripping). The fourth, peak pressure,
// is read from the profile itself.

import { state, prefs } from './store.js';
import { api } from './api.js';

export const GOAL_KEYS = [
  { key: 'preinfusion', label: 'Preinfusion', unit: 's', step: 1, min: 0, max: 40, tol: 2, digits: 0 },
  { key: 'time', label: 'Total time', unit: 's', step: 1, min: 10, max: 90, tol: 3, digits: 0 },
  { key: 'cupFlow', label: 'Cup flow', unit: 'g/s', step: 0.1, min: 0.5, max: 5, tol: 0.3, digits: 1 },
];
const TOL_PEAK = 1; // bar
// Most shots should end 25-30 s after the water starts to flow. Until the user sets a time
// goal for a profile, that window is the goal (the profile's own steps can't tell: a long
// preinfusion + the pour of a pressure profile used to add up to 37 s).
export const TIME_WINDOW = [25, 30];
const TIME_DEFAULT = 28;
const PRE_FALLBACK = 8;
const preDefault = () => +prefs.preinfusionGoal || PRE_FALLBACK; // Settings → Brewing
// A pause after the preinfusion (pump off or nearly: pressure or flow under 0.5) is not extraction
// time: the window grows by 65% of it. Low flow with high pressure is a choked puck, not a pause,
// so flow only counts below 3 bar. At most 15 s count.
export const PAUSE_SHARE = 0.65;
export function pauseTime(samples) {
  const pour = (samples || []).findIndex((x) => x.substate === 'pouring');
  if (pour < 0) return 0; // the measured end of the preinfusion
  let sum = 0;
  for (let i = pour + 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i];
    if (b.substate === 'pouringDone') break;
    const low = (+b.pressure || 0) < 0.5 || ((+b.flow || 0) < 0.5 && (+b.pressure || 0) < 3);
    if (low) sum += Math.max(0, b.t - a.t);
  }
  return Math.min(15, sum);
}
export const timeWindow = (pause = 0) => TIME_WINDOW.map((v) => Math.round(v + PAUSE_SHARE * pause));
// How a goal reads on screen: the window for the default time goal, else the number.
export const goalText = (r) => (r.window ? r.window.join('–') : r.goal.toFixed(r.digits));

const PRE_NAME = /pre.?inf|fill|soak|bloom|wet/i;

function steps(profile) { return (profile && profile.steps) || []; }

// Peak pressure the profile asks for: the highest pressure step (or pressure
// limit on a flow step). null when the profile never sets a pressure.
export function expectedPeak(profile) {
  let peak = null;
  for (const s of steps(profile)) {
    const v = s.pump === 'pressure' ? +s.pressure : (s.limiter && +s.limiter.value) || null;
    if (v && (peak == null || v > peak)) peak = v;
  }
  return peak;
}

// Goals read from the profile:
//  preinfusion – the default from Settings (8 s) for every profile, until the user sets one; it is the time to the first 0.5 g in the cup
//  cup flow    – flow profiles: the pour steps' flow, less ~10% the puck holds back;
//                pressure profiles: the yield spread over a typical 20 s pour
//  total time  – preinfusion + the time to reach the yield at that cup flow
export function defaultGoals(profile, yieldG) {
  const all = steps(profile);
  let i = 0; // the opening preinfusion / fill / soak / bloom steps: the pour starts after them
  while (i < all.length && PRE_NAME.test(all[i].name || '')) i++;
  const y = +yieldG || +(profile && profile.target_weight) || 36;
  const pour = all.slice(i).filter((s) => s.pump === 'flow' && +s.flow > 0);
  const pourPressure = all.slice(i).some((s) => s.pump === 'pressure');
  let cupFlow;
  if (pour.length && !pourPressure) {
    const secs = pour.reduce((a, s) => a + (+s.seconds || 1), 0);
    cupFlow = pour.reduce((a, s) => a + +s.flow * (+s.seconds || 1), 0) / secs * 0.9;
  } else cupFlow = y / Math.max(8, TIME_DEFAULT - preDefault());
  cupFlow = Math.round(Math.min(5, Math.max(0.8, cupFlow)) * 10) / 10;
  return { preinfusion: preDefault(), time: TIME_DEFAULT, cupFlow };
}

const yieldNow = () => state.workflow && state.workflow.context && state.workflow.context.targetYield;

const profileKey = (p) => (p && p.title) || '';

export function goalsFor(profile) {
  const saved = (state.goals || {})[profileKey(profile)];
  const g = { ...defaultGoals(profile, yieldNow()), ...(saved || {}) };
  // Keep the three goals consistent: if the user set the time or preinfusion
  // but not the cup flow, the cup flow follows from them (yield over the pour
  // time). Otherwise a 24 s goal with a 2.0 g/s goal can't both be met.
  if (saved && !('cupFlow' in saved) && ('time' in saved || 'preinfusion' in saved)) {
    const y = +yieldNow() || +(profile && profile.target_weight) || 36, pour = g.time - g.preinfusion;
    if (pour > 4) g.cupFlow = Math.round(Math.min(5, Math.max(0.5, y / pour)) * 10) / 10;
  }
  return g;
}

let saveTimer = null;
export function setGoal(profile, key, value) {
  const k = profileKey(profile);
  if (!k) return;
  // keep only what the user changed; the rest keeps following the profile
  state.goals = { ...(state.goals || {}), [k]: { ...((state.goals || {})[k] || {}), [key]: value } };
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => api.storeSet('goals', state.goals).catch(() => {}), 600);
}

export function hasOverrides(profile) { const g = (state.goals || {})[profileKey(profile)]; return !!(g && Object.keys(g).length); }
export function isOverride(profile, key) { const g = (state.goals || {})[profileKey(profile)]; return !!(g && key in g); }
export function resetGoals(profile) {
  const next = { ...(state.goals || {}) }; delete next[profileKey(profile)];
  state.goals = next;
  api.storeSet('goals', state.goals).catch(() => {});
}

export async function loadGoals() {
  const g = await api.storeGet('goals').catch(() => null);
  state.goals = g && typeof g === 'object' ? g : {};
}

// What the shot actually did, in goal terms.
export function actuals(m) {
  if (!m) return {};
  const pourTime = m.firstDrops != null ? m.time - m.firstDrops : null;
  return {
    preinfusion: m.preinfusion,
    time: m.time,
    cupFlow: m.yield != null && pourTime > 2 ? m.yield / pourTime : null,
    peak: m.peak,
    pause: m.pause || 0,
    preSource: m.preSource,
  };
}

// Compare actuals with the goals. Each row: { key, label, unit, goal, actual, off, status }
// status: 'ok' | 'low' | 'high' | 'na'
export function evaluate(m, profile) {
  const g = goalsFor(profile), a = actuals(m);
  const own = (state.goals || {})[profileKey(profile)] || {};
  const rows = GOAL_KEYS.map((d) => {
    const goal = g[d.key], actual = a[d.key];
    if (actual == null || goal == null) return { ...d, goal, actual, status: 'na' };
    if (d.key === 'time' && !('time' in own)) { // the default is a window, not one number
      const [lo, hi] = timeWindow(a.pause), off = actual < lo ? actual - lo : actual > hi ? actual - hi : 0;
      return { ...d, goal, actual, off, window: [lo, hi], status: off === 0 ? 'ok' : off < 0 ? 'low' : 'high' };
    }
    const off = actual - goal;
    // The preinfusion goal is read from the profile's steps, but with a scale the actual is the time to the first
    // 0.5 g in the cup, so the two don't measure the same thing: shown, but not used for advice or the rating.
    const advisory = d.key === 'preinfusion' && a.preSource === 'cup' && !('preinfusion' in own);
    return { ...d, goal, actual, off, advisory, status: Math.abs(off) <= d.tol ? 'ok' : off < 0 ? 'low' : 'high' };
  });
  const peakGoal = expectedPeak(profile);
  const pa = a.peak;
  rows.push({ key: 'peak', label: 'Peak pressure', unit: 'bar', digits: 1, tol: TOL_PEAK, goal: peakGoal, actual: pa, fromProfile: true,
    off: peakGoal != null && pa != null ? pa - peakGoal : null,
    status: peakGoal == null || pa == null ? 'na' : Math.abs(pa - peakGoal) <= TOL_PEAK ? 'ok' : pa < peakGoal ? 'low' : 'high' });
  return rows;
}

// The dial-in hint. Grind is the main lever, and every measurement votes:
//   too coarse → go finer:   pressure too low, shot too short, cup flow too fast, preinfusion too short
//   too fine   → go coarser: pressure too high, shot too long, cup flow too slow, preinfusion too long Taste balance breaks ties when the numbers are on target.
export function dialIn(m, profile, ctx = {}, balance = 0) {
  const rows = evaluate(m, profile);
  const by = Object.fromEntries(rows.map((r) => [r.key, r]));
  let score = 0; // < 0 → ran fast → finer, > 0 → ran slow → coarser
  const why = [];
  const add = (r, w, fastWhen, txt) => {
    if (!r || r.status === 'na' || r.status === 'ok' || r.advisory) return;
    const fast = r.status === fastWhen;
    score += fast ? -w : w;
    why.push(txt(fast));
  };
  add(by.time, 1, 'low', (fast) => `shot ${fast ? 'ended' : 'ran'} ${Math.abs(by.time.off).toFixed(0)} s ${fast ? 'early' : 'long'}`);
  add(by.cupFlow, 1.2, 'high', (fast) => `cup flow ${by.cupFlow.actual.toFixed(1)} g/s, ${fast ? 'faster' : 'slower'} than ${by.cupFlow.goal.toFixed(1)}`);
  add(by.preinfusion, 0.5, 'low', (fast) => `preinfusion ${fast ? 'shorter' : 'longer'} than planned (${by.preinfusion.actual.toFixed(0)} s)`);
  add(by.peak, 1, 'low', (fast) => fast ? `pressure only reached ${by.peak.actual.toFixed(1)} of ${by.peak.goal.toFixed(1)} bar` : `pressure went over the profile (${by.peak.actual.toFixed(1)} bar)`);

  const g = parseFloat(ctx.grinderSetting);
  const big = Math.abs(score) >= 2 || (by.time.status !== 'ok' && by.time.status !== 'na' && Math.abs(by.time.off) > 6);
  const stepG = big ? 0.2 : 0.1;
  const counted = rows.filter((r) => !r.advisory);
  const met = counted.filter((r) => r.status === 'ok').length, measured = counted.filter((r) => r.status !== 'na').length;

  if (Math.abs(score) >= 0.8) {
    const finer = score < 0;
    const next = Number.isFinite(g) ? +(g + (finer ? -stepG : stepG)).toFixed(1) : null;
    return {
      rows, met, measured, grind: next,
      title: `Missed the goals: grind ${finer ? 'finer' : 'coarser'}${next != null ? ` → ${next.toFixed(1)}` : ''}`,
      text: `The shot ran ${finer ? 'fast' : 'slow'}: ${why.join('; ')}. Keep dose and yield the same so only one thing changes.`,
    };
  }
  if (why.length >= 2) {
    return {
      rows, met, measured, grind: null,
      title: 'Mixed signals: check dose and puck prep first',
      text: `Some numbers say the grind was too fine and others too coarse (${why.join('; ')}). Uneven distribution or channeling does this. Check the dose and tamp, then pull again before changing the grind.`,
    };
  }
  if (balance !== 0) {
    const finer = balance < 0;
    const next = Number.isFinite(g) ? +(g + (finer ? -0.1 : 0.1)).toFixed(1) : null;
    return {
      rows, met, measured, grind: next,
      title: measured ? `Goals met, but ${finer ? 'sour' : 'bitter'}: grind a touch ${finer ? 'finer' : 'coarser'}` : `Tastes ${finer ? 'sour' : 'bitter'}: grind a touch ${finer ? 'finer' : 'coarser'}`,
      text: finer ? 'Or raise the brew temperature 1–2° in the profile, or stop at a slightly higher yield.' : 'Or lower the brew temperature 1–2°, or stop at a slightly lower yield.',
    };
  }
  return {
    rows, met, measured, grind: null,
    title: measured ? 'On target: keep this recipe' : 'Rate the shot to get a hint',
    text: measured ? `${met} of ${measured} goals met. Grind, dose and yield are saved with the shot.` : 'Connect the scale to compare cup flow with your goal.',
  };
}
