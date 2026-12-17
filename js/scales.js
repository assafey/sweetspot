// Bluetooth scales: list, search, connect (one at a time), remove, and switch
// to another known scale automatically when the battery runs low or the
// connected one drops out. Decaid does the Bluetooth work; this decides when.

import { state, prefs, emit } from './store.js';
import { api } from './api.js';
import { toast } from './util.js';

export const scales = { list: [], searching: false, busy: '', battery: null, error: '' };

const isScale = (d) => d && (d.type === 'scale' || d.type === 'DeviceType.scale');
const current = () => scales.list.find((d) => isScale(d) && d.state === 'connected');

export async function refreshScales() {
  try {
    const all = await api.listDevices();
    scales.list = (Array.isArray(all) ? all : []).filter(isScale);
    scales.error = '';
  } catch (e) { scales.error = e.message; }
  await readBattery();
  emit();
}

async function readBattery() {
  if (!state.scale.connected) { scales.battery = null; return; }
  try { const i = await api.scaleInfo(); scales.battery = i && i.batteryLevel != null ? i.batteryLevel : null; } catch { scales.battery = null; }
  state.scale.battery = scales.battery;
}

export async function searchScales() {
  scales.searching = true; emit();
  try {
    const found = await api.scanDevices();
    if (Array.isArray(found) && found.length) scales.list = found.filter(isScale);
    else await refreshScales();
  } catch (e) { scales.error = e.message; }
  scales.searching = false;
  await refreshScales();
}

// Only one scale at a time: drop the current one, connect the new one, and
// make it Decaid's preferred scale so it reconnects to it next time.
export async function connectScale(id, { quiet = false } = {}) {
  if (state.shot) { toast('Wait until the shot ends'); return false; }
  scales.busy = id; emit();
  try {
    const cur = current();
    if (cur && cur.id !== id) await api.disconnectDevice(cur.id).catch(() => {});
    await api.connectDevice(id);
    await api.setSettings({ preferredScaleId: id }).catch(() => {});
    if (!quiet) toast('Scale connected');
    return true;
  } catch (e) {
    if (!quiet) toast('Could not connect: ' + e.message);
    return false;
  } finally {
    scales.busy = '';
    await refreshScales();
  }
}

export async function disconnectScale(id) {
  scales.busy = id; emit();
  try { await api.disconnectDevice(id); } catch (e) { toast(e.message); }
  scales.busy = '';
  await refreshScales();
}

export async function forgetScale(id) {
  const d = scales.list.find((x) => x.id === id);
  if (d && d.state === 'connected') await api.disconnectDevice(id).catch(() => {});
  try { await api.forgetDevice(id); } catch (e) { toast(e.message); }
  await refreshScales();
}

// ---------------- automatic switching ----------------

let lastSwitch = 0, downSince = 0;

export async function maybeSwitch() {
  if (!prefs.autoSwitchScale || state.connection !== 'live' && state.connection !== 'demo') return;
  if (state.shot || state.machine.state === 'espresso') return; // never mid-shot
  if (Date.now() - lastSwitch < 5 * 60000) return;
  const connected = state.scale.connected;
  if (connected) { downSince = 0; await readBattery(); }
  else if (!downSince) { downSince = Date.now(); return; }
  const low = connected && scales.battery != null && scales.battery <= prefs.scaleLowBattery;
  // give Decaid 30 s to reconnect a scale that dropped out by itself
  const gone = !connected && Date.now() - downSince > 30000;
  if (!low && !gone) return;

  lastSwitch = Date.now();
  await refreshScales();
  const was = current();
  if (low) await api.scanDevices().catch(() => {});
  await refreshScales();
  const others = scales.list.filter((d) => d.state !== 'connected' && (!was || d.id !== was.id));
  for (const d of others) {
    if (await connectScale(d.id, { quiet: true })) {
      toast(`Switched to ${d.name || 'another scale'}${low ? ` (${was ? was.name : 'the scale'} battery ${scales.battery}%)` : ''}`, 5000);
      return;
    }
  }
  if (low) toast(`Scale battery ${scales.battery}%: no other scale found nearby`, 5000);
}

export function startScaleWatch() {
  refreshScales();
  setInterval(() => { maybeSwitch().catch(() => {}); }, 30000);
}
