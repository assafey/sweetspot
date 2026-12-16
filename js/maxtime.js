// "Never longer than": a time limit for the whole shot, per profile.
// DE1 profiles have no such field, so Sweetspot keeps the limits itself
// (in its Decaid store, keyed by profile title) and stops the shot when
// the time is up. It only works while Sweetspot is running.
import { api } from './api.js';

let limits = {};

export async function loadMaxTimes() {
  const d = await api.storeGet('maxTime').catch(() => null);
  limits = d && typeof d === 'object' ? d : {};
}

export function maxTimeFor(title) {
  const v = title ? limits[title] : null;
  return v > 0 ? v : null;
}

// secs null/0 removes the limit; oldTitle moves it when a profile is renamed
export function setMaxTime(title, secs, oldTitle) {
  const next = { ...limits };
  if (oldTitle && oldTitle !== title) delete next[oldTitle];
  if (secs > 0) next[title] = secs; else delete next[title];
  if (JSON.stringify(next) === JSON.stringify(limits)) return Promise.resolve();
  limits = next;
  return api.storeSet('maxTime', limits).catch(() => {});
}
