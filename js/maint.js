// Maintenance reminders: descale, water filter and backflush, each counted by
// shots or by litres of water the machine used. The counts live on the machine
// (Decaid store) so they survive skin updates and other tablets.

import { state, emit } from './store.js';
import { api } from './api.js';

export const ITEMS = [
  { key: 'backflush', name: 'Backflush with cleaner', unit: 'shots', every: 100,
    how: 'Puts the machine in its cleaning cycle. Fit the blind basket with a little espresso-machine cleaner (e.g. Cafiza) first.', start: 'cleaning' },
  { key: 'descale', name: 'Descale', unit: 'litres', every: 200,
    how: 'Runs the DE1 descale program. Fill the tank with descaling solution first (see Decent\'s descale guide), and rinse with fresh water after.', start: 'descaling' },
  { key: 'filter', name: 'Water filter', unit: 'litres', every: 50,
    how: 'Replace the filter in the tank, then mark it done.' },
];

const blank = () => Object.fromEntries(ITEMS.map((i) => [i.key, { shots: 0, litres: 0, last: null, unit: i.unit, every: i.every }]));
export const maint = { data: blank(), loaded: false };

export async function loadMaint() {
  const d = await api.storeGet('maintenance').catch(() => null);
  const base = blank();
  if (d && typeof d === 'object') for (const k of Object.keys(base)) base[k] = { ...base[k], ...(d[k] || {}) };
  maint.data = base; maint.loaded = true;
  emit();
}

let saveT = null;
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => api.storeSet('maintenance', maint.data).catch(() => {}), 2000);
}

export function countShot() {
  if (!maint.loaded) return;
  for (const k of Object.keys(maint.data)) maint.data[k].shots += 1;
  save(); emit();
}

// water the machine pushed, from the flow reading (ml/s) between snapshots
let lastT = 0;
const PUMPING = new Set(['espresso', 'hotWater', 'flush', 'steam', 'steamRinse', 'cleaning', 'descaling']);
export function countWater(m) {
  const now = Date.now();
  const dt = lastT ? Math.min(2, (now - lastT) / 1000) : 0;
  lastT = now;
  if (!maint.loaded || !PUMPING.has(m.state) || !(m.flow > 0)) return;
  const l = (m.flow * dt) / 1000;
  for (const k of Object.keys(maint.data)) maint.data[k].litres += l;
  save();
}

export function progress(key) {
  const d = maint.data[key];
  const used = d.unit === 'shots' ? d.shots : d.litres;
  return { used, every: d.every, unit: d.unit, pct: d.every ? used / d.every : 0, due: used >= d.every, last: d.last };
}

export const dueItems = () => ITEMS.filter((i) => maint.loaded && progress(i.key).due);

export function markDone(key) {
  maint.data[key] = { ...maint.data[key], shots: 0, litres: 0, last: new Date().toISOString() };
  api.storeSet('maintenance', maint.data).catch(() => {});
  emit();
}

export function setPlan(key, patch) {
  maint.data[key] = { ...maint.data[key], ...patch };
  save(); emit();
}

export const fmtUsed = (p) => (p.unit === 'shots' ? `${Math.floor(p.used)} of ${p.every} shots` : `${p.used.toFixed(1)} of ${p.every} L`);
