// Move to the next profile step a little early.
//
// The DE1 (pressure, flow) and Decaid (cup weight) only act once a step's exit
// value is reached, and the "skip step" order then takes a moment to arrive, so
// the new step starts late. Here we look at how fast the value is changing and
// skip when it is about to reach the exit, instead of after it did.
//
// How far ahead (the lead) is the real delay between sending the order and the
// machine reporting the next step. It is measured after every skip and the lead
// follows it, so it fits this tablet, this machine and this scale.

export const LEAD_START = 0.6, LEAD_MIN = 0.2, LEAD_MAX = 1.5; // seconds
const FOLLOW = 0.3;           // how much of each new measurement the lead takes over
const WINDOW = 0.6;           // seconds of readings to measure a rate from
const SETTLE = 0.6;           // seconds after a new step before the next skip
const MIN_POINTS = 3;
const ANSWER_MAX = 3;         // seconds: a next step later than this was not our skip

// Rate of change per second (least squares over the last WINDOW seconds), or null.
export function slope(points, now) {
  const p = points.filter(([t]) => now - t <= WINDOW * 1000);
  if (p.length < MIN_POINTS) return null;
  const n = p.length;
  const mt = p.reduce((a, q) => a + q[0], 0) / n, mv = p.reduce((a, q) => a + q[1], 0) / n;
  let num = 0, den = 0;
  for (const [t, v] of p) { num += (t - mt) * (v - mv); den += (t - mt) ** 2; }
  return den > 0 ? (num / den) * 1000 : null;
}

const num = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : 0; };

// Will `value`, moving at `rate`, reach `target` within `lead` seconds (and has not yet)?
function reaches(value, rate, target, dir, lead) {
  if (rate == null) return false;
  const projected = value + rate * lead;
  return dir === 'over' ? value < target && rate > 0 && projected >= target
    : value > target && rate < 0 && projected <= target;
}

export function createStepAhead(startLead = LEAD_START) {
  let frame = -1, changedAt = 0, fired = -1, sentAt = 0, lead = clampLead(startLead);
  const hist = { pressure: [], flow: [], weight: [] };

  function clampLead(v) { return Math.min(LEAD_MAX, Math.max(LEAD_MIN, Number.isFinite(v) ? v : LEAD_START)); }
  const trim = (k, now) => { while (hist[k].length && now - hist[k][0][0] > WINDOW * 1000) hist[k].shift(); };
  const reset = () => { frame = -1; fired = -1; sentAt = 0; hist.pressure = []; hist.flow = []; hist.weight = []; };

  // now: ms. snap: { frame, pressure, flow, weight (g in the cup or null) }.
  // src: 'machine' (pressure, flow, frame: about 10 times a second) or 'scale'
  // (weight: as often as the scale sends). Evaluating on every reading of either
  // keeps the wait for the next reading out of the delay.
  // steps: the profile's steps. Returns { go, lead, learned } : go is true when the
  // next step should start now; learned is the new lead when this reading showed how
  // long our last skip took.
  function feed(now, snap, steps, src = 'machine') {
    let learned = null;
    if (src === 'machine') {
      if (snap.frame !== frame) {
        if (sentAt && snap.frame === fired + 1 && now - sentAt <= ANSWER_MAX * 1000) {
          // the machine reports the step our order started: that is the real delay
          learned = clampLead(lead * (1 - FOLLOW) + ((now - sentAt) / 1000) * FOLLOW);
          lead = learned;
        }
        sentAt = 0;
        frame = snap.frame; changedAt = now; hist.pressure = []; hist.flow = []; hist.weight = [];
      }
      hist.pressure.push([now, snap.pressure]); hist.flow.push([now, snap.flow]);
      trim('pressure', now); trim('flow', now);
    } else if (snap.weight != null) {
      hist.weight.push([now, snap.weight]); trim('weight', now);
    }

    const step = steps && steps[frame];
    // never from the last step: that would end the shot
    if (!step || frame >= steps.length - 1 || fired === frame || now - changedAt < SETTLE * 1000) return { go: false, lead, learned };

    let go = false;
    const ex = step.exit;
    if (ex && ex.type && num(ex.value) > 0) {
      const k = ex.type === 'pressure' ? 'pressure' : 'flow';
      go = reaches(snap[k] ?? hist[k][hist[k].length - 1]?.[1], slope(hist[k], now), num(ex.value), ex.condition, lead);
    }
    const w = num(step.weight);
    if (!go && w > 0 && hist.weight.length) go = reaches(hist.weight[hist.weight.length - 1][1], slope(hist.weight, now), w, 'over', lead);
    if (go) { fired = frame; sentAt = now; }
    return { go, lead, learned };
  }

  return { feed, reset, get lead() { return lead; } };
}
