// Entry point: mounts the header and renders the current step on every state change.

import { state, prefs, subscribe, emit } from './store.js';
import { startSaver, imagesFor, themeToUse, probeThemes, BRIGHTNESS } from './saver.js';
import { boot, useDemo } from './controller.js';
import { gatewayAddress, api } from './api.js';
import { mountHeader, updateHeader } from './ui/header.js';
import { initKeybar } from './ui/keybar.js';
import { initOverlays, closeAll, settingsKey, renderSettingsPage } from './ui/overlays.js';
import { setupKey, renderSetup, patchSetup } from './ui/setup.js';
import { brewKey, renderBrew, patchBrew } from './ui/brew.js';
import { tasteKey, renderTaste, patchTaste } from './ui/taste.js';
import { historyKey, renderHistory } from './ui/history.js';
import { editorKey, renderEditor } from './ui/editor.js';
import { steamKey, renderSteam, patchSteam } from './ui/steamlive.js';
import { profilesKey, renderProfiles } from './ui/profiles.js';
import { patchNoWater } from './ui/nowater.js';
import { quickKey, renderQuick } from './ui/quick.js';

const VIEWS = {
  setup: { key: setupKey, render: renderSetup, patch: patchSetup },
  brew: { key: brewKey, render: renderBrew, patch: patchBrew },
  taste: { key: tasteKey, render: renderTaste, patch: patchTaste },
  history: { key: historyKey, render: renderHistory, patch: () => {} },
  editor: { key: editorKey, render: renderEditor, patch: () => {} },
  steam: { key: steamKey, render: renderSteam, patch: patchSteam },
  profiles: { key: profilesKey, render: renderProfiles, patch: () => {} },
  quick: { key: quickKey, render: renderQuick, patch: () => {} },
  settings: { key: settingsKey, render: renderSettingsPage, patch: () => {} },
};

const header = document.getElementById('header');
const view = document.getElementById('view');
const banner = document.getElementById('banner');
const noWaterEl = document.getElementById('nowater');
let shown = { name: null, key: null };

// The layout is designed at 1280×800. Scale it to fit whatever screen the
// tablet gives us (Decaid shows the skin at its real CSS size, which on many
// tablets is a little smaller), keeping proportions and filling any spare room.
const DESIGN_W = 1280, DESIGN_H = 800;
// The on-screen keyboard makes the window shorter; that must not shrink the
// app, so the tallest height seen at this width is kept (typing goes through
// the keyboard bar at the top instead, see keybar.js).
let fitW = 0, fitH = 0, fitS = 0;
function fitToScreen() {
  if (innerWidth !== fitW) { fitW = innerWidth; fitH = 0; }
  fitH = Math.max(fitH, innerHeight);
  const s = Math.min(fitW / DESIGN_W, fitH / DESIGN_H, 1.6);
  const changed = s !== fitS;
  fitS = s;
  document.body.style.zoom = s;
  const app = document.getElementById('app');
  app.style.width = Math.floor(fitW / s) + 'px';
  app.style.height = Math.floor(fitH / s) + 'px';
  return changed;
}
fitToScreen();

mountHeader(header);
initOverlays();
initKeybar();

// Machine asleep → a dark screen; Decaid also dims the tablet to off and lets
// Android turn the screen off. A tap wakes the machine and Decaid restores the brightness.
const sleepEl = document.getElementById('sleep');
let asleep = false;
let stopSaver = () => {};
probeThemes();
sleepEl.addEventListener('click', () => { api.requestState('idle').catch(() => {}); });
function renderSleep() {
  const now = state.machine.state === 'sleeping' && state.connection !== 'offline';
  if (now === asleep) return;
  asleep = now;
  sleepEl.hidden = !now;
  if (now) {
    closeAll();
    stopSaver = startSaver(sleepEl, prefs.saver, { clock: prefs.saverClock, images: imagesFor(themeToUse(prefs.saverTheme)) });
    api.setBrightness(BRIGHTNESS[prefs.saver] ?? 0).catch(() => {});
  } else {
    stopSaver();
    // with a screen saver the tablet stayed on: bring the normal brightness back (100 = the system's own)
    if (prefs.saver !== 'off') api.setBrightness(100).catch(() => {});
  }
}

function render() {
  renderSleep();
  updateHeader(header);
  renderBanner();
  patchNoWater(noWaterEl);
  const v = VIEWS[state.view] || VIEWS.setup;
  const key = v.key();
  if (shown.name !== state.view || shown.key !== key) {
    const again = shown.name === state.view;
    const sc = again && view.querySelector('.pscroll'), keep = sc ? sc.scrollTop : 0;
    shown = { name: state.view, key };
    v.render(view);
    // a late load (shots, maintenance) redraws the screen: the list stays where the user scrolled it
    if (keep) { const n = view.querySelector('.pscroll'); if (n) n.scrollTop = keep; }
  } else {
    v.patch(view);
  }
}

let bannerFor = null;
function renderBanner() {
  const c = state.connection;
  if (c === bannerFor) return;
  bannerFor = c;
  if (c === 'offline') {
    banner.hidden = false;
    banner.innerHTML = `Can't reach Decaid at ${gatewayAddress}. Retrying… <button style="margin-left:12px;text-decoration:underline" id="use-demo">Use a demo machine</button>`;
    document.getElementById('use-demo').addEventListener('click', useDemo);
  } else if (c === 'demo') {
    banner.hidden = false;
    banner.textContent = 'Demo machine – readings are simulated.';
  } else {
    banner.hidden = true;
  }
}

subscribe(render);
// charts depend on container size
addEventListener('resize', () => { if (fitToScreen()) { shown.key = null; emit(); } else scrollTo(0, 0); });
emit();
boot();
