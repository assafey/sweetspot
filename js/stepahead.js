// Move to the next profile step a little early.
//
// The DE1 (pressure, flow) and Decaid (cup weight) only act once a step's exit
// value is reached, and the "skip step" order then takes a moment to arrive, so
// the new step starts late. Here we look at how fast the value is changing and
// skip when it is about to reach the exit, instead of after it did.

export const LEAD = 0.5;      // seconds ahead: what the skip order and the machine need
const WINDOW = 0.5;           // seconds of history to measure a rate from
const SETTLE = 0.6;           // seconds after a new step before the next skip
const MIN_POINTS = 3;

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

// Will `value`, moving at `rate`, reach `target` within LEAD seconds (and has not yet)?
function reaches(value, rate, target, dir) {
  if (rate == null) return false;
  const projected = value + rate * LEAD;
  return dir === 'over' ? value < target && rate > 0 && projected >= target
    : value > target && rate < 0 && projected <= target;
}

export function createStepAhead() {
  let frame = -1, changedAt = 0, fired = -1;
  const hist = { pressure: [], flow: [] };

  const reset = () => { frame = -1; fired = -1; hist.pressure = []; hist.flow = []; };

  // now: ms. snap: { frame, pressure, flow, weight (g in the cup or null), cupFlow (g/s) }.
  // steps: the profile's steps. Returns true when the next step should start now.
  function feed(now, snap, steps) {
    if (snap.frame !== frame) {
      frame = snap.frame; changedAt = now; hist.pressure = []; hist.flow = [];
    }
    hist.pressure.push([now, snap.pressure]); hist.flow.push([now, snap.flow]);
    for (const k of ['pressure', 'flow']) while (hist[k].length && now - hist[k][0][0] > WINDOW * 1000) hist[k].shift();

    const step = steps && steps[frame];
    // never from the last step: that would end the shot
    if (!step || frame >= steps.length - 1 || fired === frame || now - changedAt < SETTLE * 1000) return false;

    let go = false;
    const ex = step.exit;
    if (ex && ex.type && num(ex.value) > 0) {
      const k = ex.type === 'pressure' ? 'pressure' : 'flow';
      go = reaches(snap[k], slope(hist[k], now), num(ex.value), ex.condition);
    }
    const w = num(step.weight);
    if (!go && w > 0 && snap.weight != null) go = reaches(snap.weight, snap.cupFlow, w, 'over');
    if (go) fired = frame;
    return go;
  }

  return { feed, reset };
}
