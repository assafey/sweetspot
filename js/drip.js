// Automatic "Stop early for drips": after a shot that Decaid stopped at the
// target weight, work out how much the cup went over (or under) the target and
// nudge Decaid's weightFlowMultiplier (seconds of flow to stop early) by part
// of the correction. Pure functions; controller.js applies the result.

export const DRIP_MIN = 0, DRIP_MAX = 3;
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
  const next = Math.max(DRIP_MIN, Math.min(DRIP_MAX, Math.round((current + delta) * 10) / 10));
  return { over, next };
}
