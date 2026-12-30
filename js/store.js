// Tiny reactive store: one state object, listeners called on every change.
// Kept deliberately small so the skin has no build step and no dependencies.

const listeners = new Set();

export const state = {
  connection: 'connecting',   // connecting | live | demo | offline
  view: 'setup',              // setup | brew | taste
  vis: { connected: false, auto: false }, // Visualizer: signed in / uploads automatically
  machine: {
    state: 'idle', substate: 'idle',
    pressure: 0, flow: 0, mixTemp: 0, groupTemp: 0,
    targetGroupTemp: 90, steamTemp: 0, profileFrame: 0,
  },
  scale: { connected: false, weight: 0, weightFlow: 0 },
  tank: { mm: null, ml: null },
  workflow: null,             // Decaid workflow object
  beans: [],                  // [{ id, name, roaster, processing, batch, ageDays }]
  profiles: [],               // [{ id, profile }] the visible ones
  hiddenProfiles: [],         // profiles the user hid (still on the machine)
  coffeeTags: { tags: [], owners: {} }, // optional coloured owner tags on coffees (js/tags.js)
  quickProfiles: [],          // profile ids, max 6
  selectedBeanId: null,       // chosen for this shot (reset after every shot)
  selectedProfileId: null,    // chosen for this shot (reset after every shot)
  // where this shot's recipe came from: { kind: 'loading' } | { kind: 'last', date, profileTitle } | { kind: 'new' }
  recipe: null,
  filled: {},                 // grind / dose / yield the user has set for a new coffee
  bagStart: {},               // beanId → { batchId, since }: when "New bag" was last pressed (store key `bags`)
  bagTotal: {},               // beanId → grams the current bag started with (for the bar)
  bagLeft: {},                // beanId → grams left in the current bag (only coffees with a bag weight)
  lastByBean: {},             // beanId → newest shot with that coffee (for the coffee cards)
  lastInfo: null,             // { beanId, shotId, metrics } of the selected coffee's last shot (Brew setup)
  grindRpm: {},               // beanId → grinder speed (rpm) used with that coffee
  nextGrind: {},              // beanId → grind the dial-in helper suggested for next time
  yieldFromProfile: null,     // the selected profile's own target weight (g), for 'reset to profile'
  shot: null,                 // live shot recording { startedAt, samples: [] }
  lastShot: null,             // finished shot for the Taste screen
  previousShot: null,         // ghost overlay (samples)
  ghc: null,                  // machine has a group head controller (from /machine/info)
  running: null,              // 'steam' | 'water' | 'flush' while one of those runs
};

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

let queued = false;
export function emit() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    listeners.forEach((fn) => { try { fn(state); } catch (e) { console.error(e); } });
  });
}

export function set(patch) {
  Object.assign(state, patch);
  emit();
}

// ---- user preferences, kept in localStorage (per skin origin) ----
const PREF_KEY = 'sweetspot.prefs.v1';
const defaults = {
  minGroupTemp: 80,      // °C – Continue to brew stays locked below this
  minTankMl: 300,        // ml
  requireScale: true,
  showGhost: true,
  lines: { pressure: true, waterFlow: true, cupFlow: true, temp: true },
  tankOffsetMm: 5,       // added to the machine's reading before mm→ml lookup (de1app does the same: the sensor sits 5 mm above the pump intake)
  waterMode: 'volume',   // hot water stops by 'volume' or by 'time'
  waterVolume: 120,      // the volume to go back to when switching from time to volume
  steamEfficiency: 0.45, // share of steam heat that reaches the milk (estimate)
  milk: { ml: 250, startC: 4, targetC: 60 },
  autoUpdate: true,      // install new Sweetspot releases automatically
  showBagLeft: true,     // show the coffee left in the bag (bag weight minus the doses of its shots)
  bagLowG: 40,           // g: the number turns yellow below this
  skipTaste: false,      // after a shot, save it without a rating and go straight to the next one
  autoSaveTaste: true,   // Taste screen: save without rating when nobody touches it for autoSaveSecs
  autoSaveSecs: 30,
  preinfusionGoal: 8,   // s: the default preinfusion goal of every profile (a goal set on a profile wins)
  autoSwitchScale: true, // connect another known scale when this one's battery is low or it drops out
  scaleLowBattery: 15,   // % at which to switch
  steamTempOn: 150,      // °C the steam heater goes back to when it is switched on again
  dripAuto: false,       // Stop early for drips: Manual (you set the seconds) or Automatic (adjusted by itself after every shot)
  dripLast: null,        // { over: g the last shot went over the target, mult: seconds it was set to }
  tempUnit: 'C',         // C | F, how temperatures are shown (the app and Decaid always use °C)
  saver: 'paintings',    // while the machine sleeps: off (screen off) | clock | paintings
  saverTheme: 'vangogh', // which set of paintings (see THEMES in saver.js)
  saverClock: true,      // show the time over the paintings
};

// The DE1 should never be asked to run with less water than this, so the minimum can't go lower.
export const MIN_TANK_FLOOR_ML = 200;
const fixTank = (p) => { if (!(p.minTankMl >= MIN_TANK_FLOOR_ML)) p.minTankMl = MIN_TANK_FLOOR_ML; return p; };

export const prefs = load();

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
    // Older versions saved 0 as the default correction; move those to the new default once.
    if (!saved.tankOffsetV2) { if (!saved.tankOffsetMm) delete saved.tankOffsetMm; saved.tankOffsetV2 = true; }
    return fixTank({ ...structuredClone(defaults), ...saved, lines: { ...defaults.lines, ...(saved.lines || {}) }, milk: { ...defaults.milk, ...(saved.milk || {}) } });
  } catch {
    return structuredClone(defaults);
  }
}

export function savePrefs(patch = {}) {
  Object.assign(prefs, patch);
  fixTank(prefs);
  try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch { /* storage unavailable */ }
  emit();
}
