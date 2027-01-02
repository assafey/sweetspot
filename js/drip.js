// Automatic "Stop early for drips": after a shot that Decaid stopped at the
// target weight, work out how much the cup went over (or under) the target and
// nudge Decaid's weightFlowMultiplier (seconds of flow to stop early) by part
// of the correction. Pure functions; controller.js applies the result.

export const DRIP_MIN = -3, DRIP_MAX = 3; // below 0 the machine stops that long after the target
const DEAD_ZONE_G = 0.3;   // closer to the target than this: leave it
const MAX_STEP_S = 0.3;    // never change more than this in one shot
const GAIN = 0.5;          // correct half of the error each time, so one odd shot can't throw it off
const MIN_FLOW = 0.5;      // g/s at the end of the shot; slower is too noisy to divide by

// shot: { samples, metrics } as built by controller.finishShot. Returns
// { over, next } or null when this shot says nothing about the drip setting.
export function dripCorrection({ samples, yieldG, target, current, stoppedForTime }) {
  if (stoppedForTime || !(target > 0) || yieldG == null || current == null) return null;
  const over = yieldG - target;
  // stopped well short of the target: someone stopped it by hand, not the weight
  if (over < -Math.max(2, target * 0.08)) return null;
  const poured = (samples || []).filter((x) => x.substate !== 'pouringDone' && x.cupFlow != null);
  const tail = poured.slice(-5);
  const flow = tail.length ? tail.reduce((a, x) => a + x.cupFlow, 0) / tail.length : 0;
  if (flow < MIN_FLOW) return { over, next: current };
  if (Math.abs(over) < DEAD_ZONE_G) return { over, next: current };
  const delta = Math.max(-MAX_STEP_S, Math.min(MAX_STEP_S, (over / flow) * GAIN));
  const next = Math.max(DRIP_MIN, Math.min(DRIP_MAX, Math.round((current + delta) * 10) / 10)) + 0; // + 0: never "-0"
  return { over, next };
}

// Watches the scale after a shot while the last drips land. Feed it one reading
// (grams, tare removed) every 250 ms. It answers 'more' (keep watching), 'done'
// (settled, or the cup was lifted: use .yieldG) or 'bad' (a hand or a knock moved
// the scale: don't learn from this shot). Drips are slow, so a jump of over 1 g in
// one reading (after the first) is not coffee; neither is a total of more than 5 g after the shot.
export const SETTLE_MAX_JUMP_G = 1, SETTLE_MAX_EXTRA_G = 5, SETTLE_STILL_READS = 6;
export function makeSettler(recordedYield) {
  let best = recordedYield, prev = null, still = 0; // the first reading may sit a little above the last recorded sample
  return (w) => {
    if ((prev != null && w - prev > SETTLE_MAX_JUMP_G) || w - recordedYield > SETTLE_MAX_EXTRA_G) return { state: 'bad' };
    if (w < best - 1) return { state: 'done', yieldG: best }; // cup lifted off
    if (w > best + 0.05) { best = w; still = 0; } else still++;
    prev = w;
    return still >= SETTLE_STILL_READS ? { state: 'done', yieldG: best } : { state: 'more', yieldG: best };
  };
}

// A stored shot stops recording when the machine leaves the shot, but drips keep falling. The yield saved
// with the shot (annotations.actualYield, written after the scale settled) is the real one when it is larger.
export function applySavedYield(mt, annotations) {
  const saved = annotations && +annotations.actualYield;
  // only a little more than was recorded is drips; a bigger number is a hand or a knock on the scale
  if (mt && saved > (mt.yield || 0) && saved - (mt.yield || 0) <= SETTLE_MAX_EXTRA_G) { mt.yield = saved; if (mt.dose) mt.ratio = saved / mt.dose; }
  return mt;
}

// The weight in the cup at the end of a recording. Drips add a little after the pour ends; a hand on the cup or a
// knock on the scale adds far more, and must not count as coffee. So: start from the weight when the pour ended and
// take the highest reading that is at most SETTLE_MAX_EXTRA_G above it.
export function trustedYield(samples) {
  const w = (samples || []).filter((x) => x.weight != null);
  if (!w.length) return null;
  const poured = w.filter((x) => x.substate !== 'pouringDone');
  const ref = (poured.length ? poured[poured.length - 1] : w[w.length - 1]).weight;
  return Math.max(...w.map((x) => x.weight).filter((x) => x <= ref + SETTLE_MAX_EXTRA_G));
}
