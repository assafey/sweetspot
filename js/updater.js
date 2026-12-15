// Over-the-air updates.
//
// Every push to main publishes a GitHub release (see .github/workflows/release.yml)
// with the skin as `sweetspot.zip`. This module checks for a newer release and,
// when "Update automatically" is on, asks Decaid to install it, then reloads.
// It only installs while the machine is idle on the Coffee screen, so an update
// never lands mid-shot.
//
// Decaid ties a skin to the source it was installed from, so for updates to
// work Sweetspot must be installed once from "GitHub Release: assafey/sweetspot"
// (not from a ZIP file).

import { state, prefs, emit } from './store.js';
import { api } from './api.js';
import { toast } from './util.js';

export const REPO = 'assafey/sweetspot';
const ASSET = 'sweetspot.zip';
const CHECK_EVERY_MS = 3 * 60 * 60 * 1000; // 3 h (GitHub allows 60 anonymous checks an hour)

export const update = {
  current: null,      // version of the running skin (from manifest.json)
  latest: null,       // newest released version
  checking: false,
  installing: false,
  error: null,
  lastChecked: null,
};

export const isNewer = (a, b) => {
  // true when version a is newer than b ("0.1.12" vs "0.1.9")
  const pa = String(a || '').replace(/^v/, '').split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const pb = String(b || '').replace(/^v/, '').split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  }
  return false;
};

export const updateAvailable = () => !!(update.latest && update.current && isNewer(update.latest, update.current));

export async function checkForUpdate({ quiet = true } = {}) {
  if (update.checking) return;
  update.checking = true;
  update.error = null;
  emit();
  try {
    if (!update.current) {
      const m = await fetch('manifest.json', { cache: 'no-store' }).then((r) => r.json());
      update.current = m.version;
    }
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
    if (res.status === 404) throw new Error('No release published yet');
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    const rel = await res.json();
    update.latest = String(rel.tag_name || '').replace(/^v/, '');
    update.lastChecked = new Date();
    if (!quiet) toast(updateAvailable() ? `Sweetspot v${update.latest} is available` : 'Sweetspot is up to date');
  } catch (e) {
    update.error = navigator.onLine === false ? 'The tablet is offline' : e.message;
    if (!quiet) toast('Could not check for updates: ' + update.error);
  } finally {
    update.checking = false;
    emit();
  }
}

export async function installUpdate() {
  if (update.installing || !api.installSkinFromRelease) return;
  update.installing = true;
  emit();
  toast(`Updating Sweetspot to v${update.latest}…`, 8000);
  try {
    await api.installSkinFromRelease(REPO, ASSET);
    // Decaid now serves the new files; reload into them.
    setTimeout(() => location.reload(), 1500);
  } catch (e) {
    update.installing = false;
    update.error = e.status === 401 || e.status === 403
      ? 'Decaid requires authorization for skin installs (Settings → Security)'
      : e.message;
    toast('Update failed: ' + update.error, 6000);
    emit();
  }
}

// Safe moment = machine idle or asleep, on the Coffee screen, no sheet open.
function safeToInstall() {
  const idle = ['idle', 'sleeping'].includes(state.machine.state) && !state.shot;
  const sheetOpen = !document.getElementById('sheet').hidden;
  return idle && state.view === 'setup' && !sheetOpen;
}

export function startUpdater() {
  if (state.connection !== 'live') return; // nothing to update in demo or offline
  const tick = async () => {
    if (!prefs.autoUpdate) return;
    await checkForUpdate();
    maybeInstall();
  };
  setTimeout(tick, 20000);
  setInterval(tick, CHECK_EVERY_MS);
  // an update found earlier waits for a safe moment
  setInterval(maybeInstall, 30000);
}

function maybeInstall() {
  if (prefs.autoUpdate && updateAvailable() && !update.installing && safeToInstall()) installUpdate();
}
