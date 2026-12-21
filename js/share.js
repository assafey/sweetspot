// Sharing profiles through Visualizer share codes (4 letters, valid 1–2 hours).
//
// Getting a code: Visualizer makes codes only on its website, and the skin is
// not allowed to read that answer from the tablet's browser, so Sweetspot's
// own small Decaid plugin (sweetspot-visualizer.reaplugin, shipped with every
// Sweetspot release as sweetspot-visualizer-plugin.zip) fetches it.
// Importing a code: Decaid's Visualizer plugin does that already.

import { api } from './api.js';
import { uploadShot } from './controller.js';

export const SHARE_PLUGIN = 'sweetspot-visualizer.reaplugin';
export const VIS_PLUGIN = 'visualizer.reaplugin';
export const PLUGIN_SOURCE = { repo: 'assafey/sweetspot', assetName: 'sweetspot-visualizer-plugin.zip' };

export const visIdOf = (s) => { const x = (s && s.annotations && s.annotations.extras) || {}; return x.visualizerId != null ? String(x.visualizerId) : x.visualizer && x.visualizer.shot_id != null ? String(x.visualizer.shot_id) : null; };

async function findPlugin(id) {
  const list = await api.listPlugins();
  return (Array.isArray(list) ? list : []).find((p) => p.id === id) || null;
}

// Make sure the share plugin is installed and running. onStep(text) reports progress.
export async function ensureSharePlugin(onStep = () => {}) {
  let p = await findPlugin(SHARE_PLUGIN);
  // version 0.1 had no login settings: install the new one over it
  const outdated = p && !(p.settings && p.settings.Username);
  if (!p || outdated) {
    onStep(outdated ? 'Updating the Sweetspot Visualizer plugin…' : 'Installing the Sweetspot Visualizer plugin…');
    try { await api.installPluginRelease(PLUGIN_SOURCE.repo, PLUGIN_SOURCE.assetName); } catch (e) {
      const err = new Error(`Decaid did not install the plugin (${e.message}).`);
      err.needsManualInstall = true;
      throw err;
    }
    p = await findPlugin(SHARE_PLUGIN);
  }
  if (p && !(p.loaded || p.autoLoad)) { onStep('Starting the plugin…'); await api.enablePlugin(SHARE_PLUGIN, true); }
}

// Visualizer gives share codes only to a signed-in website session, so the share
// plugin signs in itself. Decaid never hands a saved password to another plugin,
// so the sign-in sheet (Settings > Visualizer) also saves the login here,
// installing or updating the plugin first if needed.
export async function saveShareLogin(username, password) {
  try {
    await ensureSharePlugin();
    const s = { Username: username };
    if (password) s.Password = password;
    await api.setPluginSettings(SHARE_PLUGIN, s);
  } catch { /* sharing reports a missing login itself */ }
}

async function hasShareLogin() {
  const s = await api.pluginSettings(SHARE_PLUGIN);
  return !!(s && s.Username && s.Password && s.Password.isSet);
}

// A share code for one stored shot: uploads it to Visualizer first if needed.
export async function shareCodeFor(shot, onStep = () => {}) {
  let vid = visIdOf(shot);
  if (!vid) { onStep('Uploading the shot to Visualizer…'); vid = await uploadShot(shot.id); }
  await ensureSharePlugin(onStep);
  if (!(await hasShareLogin())) {
    const err = new Error('Sharing signs in to Visualizer. Open Settings → App → Visualizer → Change and save your email and password once more.');
    err.needsVisualizer = true;
    throw err;
  }
  onStep('Getting a code from Visualizer…');
  const r = await api.pluginCall(SHARE_PLUGIN, 'share', { visualizerId: vid });
  if (!r || !r.code) throw new Error((r && r.error) || 'Visualizer did not return a code');
  return { code: String(r.code).toUpperCase(), visualizerId: vid };
}

// Import the profile behind a share code (from Sweetspot, DYE or Visualizer).
export async function importCode(code) {
  const p = await findPlugin(VIS_PLUGIN);
  if (!p || !(p.loaded || p.autoLoad)) {
    const err = new Error('Turn on Visualizer in Settings → App → Visualizer first. Importing a code uses it.');
    err.needsVisualizer = true;
    throw err;
  }
  const r = await api.pluginCall(VIS_PLUGIN, 'import', { shareCode: code.trim().toUpperCase() });
  if (!r || r.success === false) throw new Error((r && r.error) || 'The code did not work');
  return { id: r.profileId, title: r.profileTitle };
}
