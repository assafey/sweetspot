// Decaid client: REST for commands, WebSockets for live data.
// Docs: decaid/doc/Skins.md, assets/api/rest_v1.yml, assets/api/websocket_v1.yml
//
// The skin is served by Decaid on its own port; the API is on :8080 of the same host.
// Overrides for development:  ?api=192.168.1.20:8080   ?demo   (simulated machine)

import { createDemo } from './demo.js';

const params = new URLSearchParams(location.search);
const host = params.get('api') || `${location.hostname || 'localhost'}:8080`;
const HTTP = `${location.protocol === 'https:' ? 'https' : 'http'}://${host}`;
const WS = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${host}`;

async function request(method, path, body, timeoutMs = 8000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(HTTP + path, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (!res.ok) {
      const err = new Error((data && (data.message || data.error)) || `HTTP ${res.status}`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

// WebSocket that reconnects with backoff. Machine sockets stay open across
// machine reconnects (per Decaid docs), so this only kicks in if Decaid itself
// restarts or the network drops.
function socket(path, onMessage, onStatus) {
  let ws, delay = 500, closed = false;
  const open = () => {
    ws = new WebSocket(WS + path);
    ws.onopen = () => { delay = 500; onStatus && onStatus(true); };
    ws.onmessage = (e) => { try { onMessage(JSON.parse(e.data)); } catch (err) { console.warn(path, err); } };
    ws.onclose = () => {
      onStatus && onStatus(false);
      if (!closed) setTimeout(open, delay = Math.min(delay * 2, 8000));
    };
    ws.onerror = () => ws.close();
  };
  open();
  return { close() { closed = true; ws && ws.close(); } };
}

const live = {
  mode: 'live',
  // machine
  machineState: () => request('GET', '/api/v1/machine/state'),
  info: () => request('GET', '/api/v1/info'),
  machineInfo: () => request('GET', '/api/v1/machine/info'),
  requestState: (s) => request('PUT', `/api/v1/machine/state/${s}`),
  waterLevels: () => request('GET', '/api/v1/machine/waterLevels', undefined, 6000),
  setRefillLevel: (refillLevel) => request('POST', '/api/v1/machine/waterLevels', { refillLevel }),
  tare: () => request('PUT', '/api/v1/scale/tare'),
  resetScaleTimer: () => request('PUT', '/api/v1/scale/timer/reset'),
  // workflow = profile + dose/grind/coffee + steam/hot water/rinse settings
  getWorkflow: () => request('GET', '/api/v1/workflow'),
  updateWorkflow: (patch) => request('PUT', '/api/v1/workflow', patch),
  // coffees
  listBeans: () => request('GET', '/api/v1/beans?includeArchived=false'),
  listBatches: (beanId) => request('GET', `/api/v1/beans/${encodeURIComponent(beanId)}/batches?includeArchived=false`),
  createBean: (bean) => request('POST', '/api/v1/beans', bean),
  createBatch: (beanId, batch) => request('POST', `/api/v1/beans/${encodeURIComponent(beanId)}/batches`, batch),
  updateBean: (id, patch) => request('PUT', `/api/v1/beans/${encodeURIComponent(id)}`, patch),
  updateBatch: (id, patch) => request('PUT', `/api/v1/bean-batches/${encodeURIComponent(id)}`, patch),
  deleteBean: (id) => request('DELETE', `/api/v1/beans/${encodeURIComponent(id)}`), // also deletes its batches
  // profiles
  createProfile: (body) => request('POST', '/api/v1/profiles', body),
  updateProfile: (id, body) => request('PUT', `/api/v1/profiles/${encodeURIComponent(id)}`, body),
  deleteProfile: (id) => request('DELETE', `/api/v1/profiles/${encodeURIComponent(id)}`),
  listProfiles: (visibility = 'visible') => request('GET', `/api/v1/profiles?visibility=${visibility}`),
  setProfileVisibility: (id, visibility) => request('PUT', `/api/v1/profiles/${encodeURIComponent(id)}/visibility`, { visibility }),
  // shots
  listShots: (q = 'limit=5') => request('GET', `/api/v1/shots?${q}`),
  getShot: (id) => request('GET', `/api/v1/shots/${encodeURIComponent(id)}`),
  deleteShot: (id) => request('DELETE', `/api/v1/shots/${encodeURIComponent(id)}`),
  updateShot: (id, patch) => request('PUT', `/api/v1/shots/${encodeURIComponent(id)}`, patch),
  // skin storage on the machine (survives reinstalls and is shared across browsers)
  storeGet: (key) => request('GET', `/api/v1/store/sweetspot/${encodeURIComponent(key)}`).catch((e) => { if (e.status === 404) return null; throw e; }),
  storeSet: (key, value) => request('POST', `/api/v1/store/sweetspot/${encodeURIComponent(key)}`, value),
  // over-the-air update: Decaid downloads the release asset and swaps the skin files
  installSkinFromRelease: (repo, asset) => request('POST', '/api/v1/webui/skins/install/github-release', { repo, asset, prerelease: false }, 120000),
  // Decaid app settings (charging mode etc.)
  getSettings: () => request('GET', '/api/v1/settings'),
  setSettings: (patch) => request('POST', '/api/v1/settings', patch),
  // Bluetooth devices (scales)
  listDevices: () => request('GET', '/api/v1/devices'),
  scanDevices: () => request('POST', '/api/v1/devices/scan?connect=false', {}, 30000),
  connectDevice: (id) => request('PUT', '/api/v1/devices/connect', { deviceId: id }, 30000),
  disconnectDevice: (id) => request('PUT', '/api/v1/devices/disconnect', { deviceId: id }, 15000),
  forgetDevice: (id) => request('PUT', '/api/v1/devices/forget', { deviceId: id }),
  scaleInfo: () => request('GET', '/api/v1/scale/info'),
  // DE1 flow calibration (privileged in Decaid: may be refused for skins)
  getCalibration: () => request('GET', '/api/v1/machine/calibration'),
  setCalibration: (flowMultiplier) => request('POST', '/api/v1/machine/calibration', { flowMultiplier }),
  // DE1 firmware: Decaid only lets a skin look for a newer version, not install it
  firmware: () => request('GET', '/api/v1/machine/firmware'),
  checkFirmware: () => request('POST', '/api/v1/machine/firmware/check', { machineFamily: 'de1', channel: 'stable' }, 20000),
  // screen
  setBrightness: (v) => request('PUT', '/api/v1/display/brightness', { brightness: v }),
  // Decaid plugins (Visualizer upload is built in: visualizer.reaplugin)
  listPlugins: () => request('GET', '/api/v1/plugins'),
  pluginSettings: (id) => request('GET', `/api/v1/plugins/${encodeURIComponent(id)}/settings`),
  setPluginSettings: (id, patch) => request('POST', `/api/v1/plugins/${encodeURIComponent(id)}/settings`, patch, 20000),
  enablePlugin: (id, on) => request('POST', `/api/v1/plugins/${encodeURIComponent(id)}/${on ? 'enable' : 'disable'}`, {}, 20000),
  installPluginRelease: (repo, assetName) => request('POST', '/api/v1/plugins/install/github-release', { repo, assetName }, 60000),
  pluginCall: (id, endpoint, body) => request('POST', `/api/v1/plugins/${encodeURIComponent(id)}/${endpoint}`, body, 60000),
  // machine sleep: auto-sleep timer and wake / keep-awake schedules (Decaid "presence")
  heartbeat: () => request('POST', '/api/v1/machine/heartbeat', {}),
  getPresence: () => request('GET', '/api/v1/presence/settings'),
  setPresence: (patch) => request('POST', '/api/v1/presence/settings', patch),
  addSchedule: (s) => request('POST', '/api/v1/presence/schedules', s),
  updateSchedule: (id, patch) => request('PUT', `/api/v1/presence/schedules/${encodeURIComponent(id)}`, patch),
  deleteSchedule: (id) => request('DELETE', `/api/v1/presence/schedules/${encodeURIComponent(id)}`),
  // live streams
  onMachine: (fn) => socket('/ws/v1/machine/snapshot', fn),
  onScale: (fn) => socket('/ws/v1/scale/snapshot', fn),
  onWaterLevels: (fn) => socket('/ws/v1/machine/waterLevels', fn),
  onAppEvents: (fn) => socket('/ws/v1/app/events', fn),
};

export let api = live;

// Reach the real gateway. The simulator is used only when asked for (?demo or
// the banner button), never as a silent fallback: fake readings on a real
// machine would be misleading.
export async function connect() {
  if (params.has('demo')) return startDemo();
  try {
    await request('GET', '/api/v1/machine/state', undefined, 2500);
    api = live;
    return 'live';
  } catch {
    return 'offline';
  }
}

export function startDemo() {
  api = createDemo();
  return 'demo';
}

export const gatewayAddress = HTTP;
