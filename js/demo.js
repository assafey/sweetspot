// Simulated DE1 + scale with the same interface as the live client in api.js.
// Used with ?demo, so the skin can be designed and tested without a machine.

const lerp = (pts, t) => {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (t <= pts[i][0]) {
      const [t0, v0] = pts[i - 1], [t1, v1] = pts[i];
      return v0 + (v1 - v0) * (t - t0) / (t1 - t0);
    }
  }
  return pts[pts.length - 1][1];
};

// Rough GAS Balance shape: flow preinfusion, then ~7.5 bar.
const P = [[0, 0], [2, .3], [4, 1], [6, 1.7], [7, 3], [8, 5.5], [9, 7.4], [10, 7.7], [15, 7.5], [40, 7.5]];
const F = [[0, 0], [1, 4], [2, 5.6], [4, 6.2], [6, 6.5], [7, 6.4], [8, 5], [9, 3], [10, 2], [12, 1.3], [15, 1.6], [20, 2.4], [40, 2.8]];
const W = [[0, 0], [7, 0], [8, .6], [9, 1.3], [10, 1.6], [11, 1.9], [12, 1.4], [15, 1.5], [20, 2.4], [40, 2.7]];
const T = [[0, 90], [.3, 83], [2, 83], [5, 86], [8, 88], [10, 89], [40, 89.5]];

const uuid = () => Math.random().toString(36).slice(2, 10);
const daysAgo = (d) => new Date(Date.now() - d * 86400000).toISOString();

function profile(title, steps) {
  return { version: '2', title, author: 'Decent', beverage_type: 'espresso', target_weight: 36, target_volume: 0, tank_temperature: 0, steps };
}
const step = (name, pump, value, seconds, transition = 'fast', temperature = 90) =>
  ({ name, pump, [pump]: value, seconds, transition, temperature, sensor: 'coffee' });

const PROFILES = [
  profile('GAS Single', [step('Preinfusion', 'flow', 6, 8), step('Pour', 'pressure', 8, 30, 'smooth')]),
  profile('GAS Balance', [step('Preinfusion', 'flow', 6, 8), step('Preinfusion cont', 'pressure', 2, 8), step('Ramp up', 'pressure', 7.5, 4, 'smooth'), step('Infusion', 'pressure', 7.5, 10), step('Decline', 'pressure', 5.5, 10, 'smooth'), step('Hold', 'flow', 2, 20)]),
  profile('Londinium', [step('Fill', 'flow', 8, 4), step('Soak', 'pressure', 3, 10), step('Lever', 'pressure', 9, 4, 'smooth'), step('Decline', 'pressure', 5, 25, 'smooth')]),
  profile('Bitterless', [step('Preinfusion', 'flow', 4, 10), step('Pour', 'flow', 2.2, 30)]),
  profile('Adaptive v2', [step('Preinfusion', 'flow', 7, 6), step('Rise', 'pressure', 9, 4, 'smooth'), step('Adapt', 'flow', 2, 30, 'smooth')]),
  profile('Blooming espresso', [step('Fill', 'flow', 4, 6), step('Bloom', 'flow', 0, 30), step('Pour', 'pressure', 9, 30, 'smooth')]),
].map((p, i) => ({ id: `profile:demo${i}`, profile: p, visibility: 'visible' }));
// a few of Decaid's built-in profiles, exactly as Decaid ships them, for the profile editor
const REAL = [{"title":"Adaptive v3","author":"Decent","notes":"This profile aims to unite the best practices in espresso extraction that we have learned so far with the Decent. It uni","beverage_type":"espresso","steps":[{"name":"Prefill","pump":"flow","transition":"fast","temperature":"93.0","sensor":"coffee","seconds":"5.0","volume":"100.0","weight":"0.0","flow":"8.0","pressure":"3.0","limiter":{"value":"0.0","range":"0.6"}},{"name":"Fill","pump":"flow","transition":"fast","temperature":"93.0","sensor":"coffee","seconds":"12.0","volume":"100.0","weight":"0.0","flow":"8.0","pressure":"3.0","exit":{"type":"pressure","condition":"over","value":"3.0"},"limiter":{"value":"0.0","range":"0.6"}},{"name":"Compressing","pump":"pressure","transition":"fast","temperature":"88.0","sensor":"coffee","seconds":"12.0","volume":"100.0","weight":"0.0","pressure":"3.0","flow":"6.8","exit":{"type":"flow","condition":"under","value":"3.0"},"limiter":{"value":"0.0","range":"0.6"}},{"name":"Dripping","pump":"pressure","transition":"fast","temperature":"88.0","sensor":"coffee","seconds":"6.0","volume":"0.0","weight":"0.0","pressure":"0.1","flow":"6.8","limiter":{"value":"0.0","range":"0.6"}},{"name":"Pressurize","pump":"pressure","transition":"smooth","temperature":"88.0","sensor":"coffee","seconds":"6.0","volume":"100.0","weight":"0.0","pressure":"11.0","flow":"0.0","exit":{"type":"pressure","condition":"over","value":"7.7"},"limiter":{"value":"3.5","range":"0.6"}},{"name":"Extraction start","pump":"flow","transition":"fast","temperature":"88.0","sensor":"coffee","seconds":"0.0","volume":"0.0","weight":"0.0","flow":"1.5","pressure":"3.0","exit":{"type":"pressure","condition":"over","value":"0.0"},"limiter":{"value":"8.6","range":"0.6"}},{"name":"Extraction","pump":"flow","transition":"smooth","temperature":"88.0","sensor":"coffee","seconds":"60.0","volume":"100.0","weight":"0.0","flow":"3.5","pressure":"3.0","limiter":{"value":"8.6","range":"0.6"}}],"target_weight":"36.0","target_volume":"36.0","tank_temperature":"0.0","target_volume_count_start":"3","type":"advanced","version":"2"},{"title":"TurboBloom","author":"Decent","notes":"Dynamic bloom into pressure extraction. Based on the 'easy blooming' profile structure from Luca and Stephane and modifi","beverage_type":"espresso","steps":[{"name":"preinfusion start","pump":"flow","transition":"fast","temperature":"86.0","sensor":"coffee","seconds":"2.0","volume":"100.0","weight":"0.0","flow":"8.0","pressure":"1.0","limiter":{"value":"0.0","range":"0.6"}},{"name":"preinfusion","pump":"flow","transition":"fast","temperature":"86.0","sensor":"coffee","seconds":"20.0","volume":"100.0","weight":"0.0","flow":"8.0","pressure":"1.0","exit":{"type":"pressure","condition":"over","value":"4.0"},"limiter":{"value":"0.0","range":"0.6"}},{"name":"dynamic bloom","pump":"flow","transition":"fast","temperature":"70.0","sensor":"coffee","seconds":"40.0","volume":"100.0","weight":"0.0","flow":"0.0","pressure":"6.0","exit":{"type":"pressure","condition":"under","value":"2.2"},"limiter":{"value":"0.0","range":"0.6"}},{"name":"ramp","pump":"pressure","transition":"fast","temperature":"80.0","sensor":"coffee","seconds":"4.0","volume":"100.0","weight":"0.0","pressure":"6.0","flow":"2.2","limiter":{"value":"0.0","range":"1.0"}},{"name":"6 bar","pump":"pressure","transition":"fast","temperature":"77.0","sensor":"coffee","seconds":"2.0","volume":"100.0","weight":"0.0","pressure":"6.0","flow":"2.2","exit":{"type":"flow","condition":"under","value":"0.0"},"limiter":{"value":"4.5","range":"1.0"}},{"name":"decline","pump":"pressure","transition":"smooth","temperature":"77.0","sensor":"coffee","seconds":"40.0","volume":"100.0","weight":"0.0","pressure":"3.0","flow":"3.2","limiter":{"value":"4.5","range":"1.0"}}],"target_weight":"39.0","target_volume":"0.0","tank_temperature":"0.0","target_volume_count_start":"2","type":"advanced","version":"2"},{"title":"D-Flow / default","author":"Damian","notes":"A simple to use profiling system By Damian Brakel\n        D-Flow's Default profile is provided as an example profile for","beverage_type":"espresso","steps":[{"name":"Filling","temperature":"88","sensor":"coffee","pump":"pressure","transition":"fast","pressure":"3.0","flow":"8","seconds":"25.00","volume":"100","weight":"5.00","exit":{"type":"pressure","condition":"over","value":"1.5"},"limiter":{"value":"0","range":"0.2"}},{"name":"Infusing","temperature":"88","sensor":"coffee","pump":"pressure","transition":"fast","pressure":"3.0","flow":"8","seconds":"60.0","volume":"100.00","weight":"4.00","limiter":{"value":"0","range":"0.2"}},{"name":"Pouring","temperature":"88","sensor":"coffee","pump":"flow","transition":"fast","pressure":"4.8","flow":"1.7","seconds":"127","volume":"0","weight":"0.00","limiter":{"value":"8.5","range":"0.2"}}],"target_weight":"50","target_volume":"0","tank_temperature":"0","target_volume_count_start":"2","type":"advanced","version":"2"},{"title":"Gentle and sweet","author":"Decent","notes":"This is a very easy espresso to successfully make and is suggested if you are having difficulty making good drinks.  The","beverage_type":"espresso","steps":[{"name":"preinfusion temp boost","pump":"flow","transition":"fast","temperature":"88.0","sensor":"coffee","seconds":"2.0","volume":"0.0","weight":"0.0","flow":"8.0","pressure":"1.0","exit":{"type":"pressure","condition":"over","value":"4.0"}},{"name":"preinfusion","pump":"flow","transition":"fast","temperature":"88.0","sensor":"coffee","seconds":"18.0","volume":"0.0","weight":"0.0","flow":"8.0","pressure":"1.0","exit":{"type":"pressure","condition":"over","value":"4.0"}},{"name":"forced rise without limit","pump":"pressure","transition":"fast","temperature":"88.0","sensor":"coffee","seconds":"3.0","volume":"0.0","weight":"0.0","pressure":"6.0","flow":"0.0"},{"name":"rise and hold","pump":"pressure","transition":"fast","temperature":"88.0","sensor":"coffee","seconds":"13.0","volume":"0.0","weight":"0.0","pressure":"6.0","flow":"0.0","limiter":{"value":"4.0","range":"1.0"}},{"name":"decline","pump":"pressure","transition":"smooth","temperature":"88.0","sensor":"coffee","seconds":"30.0","volume":"0.0","weight":"0.0","pressure":"4.0","flow":"0.0","limiter":{"value":"4.0","range":"1.0"}}],"target_weight":"36.0","target_volume":"36.0","tank_temperature":"0.0","target_volume_count_start":"2","type":"pressure","version":"2"},{"title":"Rao Allong\u00e9","author":"Decent","notes":"An amazing long espresso for light roasts, this is the biggest fruit bomb of any brewing method we know.  5:1 ratio, 35-","beverage_type":"espresso","steps":[{"name":"hold at 4.5 ml/s","temperature":"92.00","sensor":"coffee","pump":"flow","transition":"fast","pressure":"0","flow":"4.50","seconds":"2","volume":"500","weight":"0.0","limiter":{"value":"8.6","range":"0.6"}},{"name":"hold at 4.5 ml/s","temperature":"92.00","sensor":"coffee","pump":"flow","transition":"fast","pressure":"0","flow":"4.50","seconds":"60.00","volume":"500","weight":"0","limiter":{"value":"8.6","range":"0.6"}}],"target_weight":"135","target_volume":"180","tank_temperature":"0","target_volume_count_start":"0","type":"advanced","version":"2"},{"title":"Extractamundo Dos!","author":"Decent","notes":"Dynamic bloom into pressure extraction. Based on the 'easy blooming' profile structure from Luca and Stephane and modifi","beverage_type":"espresso","steps":[{"name":"preinfusion start","pump":"pressure","transition":"fast","temperature":"83.5","sensor":"coffee","seconds":"2.0","volume":"100.0","weight":"0.0","pressure":"8.0","flow":"8.0","limiter":{"value":"0.0","range":"1.0"}},{"name":"preinfusion","pump":"pressure","transition":"fast","temperature":"83.5","sensor":"coffee","seconds":"20.0","volume":"100.0","weight":"0.0","pressure":"8.0","flow":"8.0","exit":{"type":"pressure","condition":"over","value":"4.5"},"limiter":{"value":"0.0","range":"1.0"}},{"name":"dynamic bloom","pump":"flow","transition":"fast","temperature":"67.5","sensor":"coffee","seconds":"40.0","volume":"100.0","weight":"0.0","flow":"0.0","pressure":"6.0","exit":{"type":"pressure","condition":"under","value":"2.2"},"limiter":{"value":"0.0","range":"1.0"}},{"name":"6 bar","pump":"pressure","transition":"fast","temperature":"74.5","sensor":"coffee","seconds":"60.0","volume":"100.0","weight":"0.0","pressure":"6.0000000000000036","flow":"2.2","exit":{"type":"flow","condition":"under","value":"0.0"},"limiter":{"value":"1.0","range":"3.0"}}],"target_weight":"40.0","target_volume":"0.0","tank_temperature":"0.0","target_volume_count_start":"2","type":"advanced","version":"2"},{"title":"Cremina lever machine","author":"Denis (KafaTek)","notes":"Aim for a 50 second shot time to have a thick espresso in the style of the much-loved Cremina manual lever machine. By D","beverage_type":"espresso","steps":[{"flow":"4","name":"preinfusion start","pump":"pressure","sensor":"coffee","volume":"100","weight":"0.0","limiter":{"range":"0.6","value":"0"},"seconds":"2","pressure":"1.1","transition":"fast","temperature":"91.5"},{"exit":{"type":"pressure","value":"3.0","condition":"over"},"flow":"4","name":"preinfusion","pump":"pressure","sensor":"coffee","volume":"100","weight":"0.0","limiter":{"range":"0.6","value":"0"},"seconds":"3","pressure":"1.1","transition":"fast","temperature":"91.5"},{"flow":"0.0","name":"soak","pump":"pressure","sensor":"coffee","volume":"100","weight":"0","seconds":"10.0","pressure":"1.1","transition":"fast","temperature":"91.5"},{"flow":"","name":"ramp","pump":"pressure","sensor":"coffee","volume":"100","weight":"0","seconds":"10.0","pressure":"9.0","transition":"smooth","temperature":"91.5"},{"flow":"","name":"ramp-down","pump":"pressure","sensor":"coffee","volume":"100","weight":"0","seconds":"50.0","pressure":"3.0","transition":"smooth","temperature":"92.0"}],"target_weight":"0.0","target_volume":"0","tank_temperature":"0","target_volume_count_start":"0","type":"advanced","version":"2"},{"title":"Gagn\u00e9/Adaptive Shot 92C v1.0","author":"Decent","notes":"The more forgiving evolution of Scott Rao's original blooming profile. Designed to produce tasty espressos from a wide r","beverage_type":"espresso","steps":[{"name":"preinfusion","pump":"flow","transition":"fast","temperature":"92.0","sensor":"coffee","seconds":"15.0","volume":"100.0","weight":"0.0","flow":"3.5","pressure":"1.0","exit":{"type":"pressure","condition":"over","value":"4.0"}},{"name":"rise and hold","pump":"pressure","transition":"fast","temperature":"92.0","sensor":"coffee","seconds":"4.0","volume":"100.0","weight":"0.0","pressure":"8.6","flow":"0.0"},{"name":"Scan 3.5 mL.s","pump":"flow","transition":"fast","temperature":"92.0","sensor":"coffee","seconds":"127.0","volume":"100.0","weight":"0.0","flow":"3.5","pressure":"6.0","exit":{"type":"flow","condition":"under","value":"3.4"}},{"name":"Scan 3.3 mL.s","pump":"flow","transition":"fast","temperature":"92.0","sensor":"coffee","seconds":"127.0","volume":"100.0","weight":"0.0","flow":"3.3","pressure":"6.0","exit":{"type":"flow","condition":"under","value":"3.2"}},{"name":"Scan 3.1 mL.s","pump":"flow","transition":"fast","temperature":"92.0","sensor":"coffee","seconds":"127.0","volume":"100.0","weight":"0.0","flow":"3.1","pressure":"6.0","exit":{"type":"flow","condition":"under","value":"3.0"}},{"name":"Scan 2.9 mL.s","pump":"flow","transition":"fast","temperature":"92.0","sensor":"coffee","seconds":"127.0","volume":"100.0","weight":"0.0","flow":"2.9","pressure":"6.0","exit":{"type":"flow","condition":"under","value":"2.8"}},{"name":"Scan 2.7 mL.s","pump":"flow","transition":"fast","temperature":"92.0","sensor":"coffee","seconds":"127.0","volume":"100.0","weight":"0.0","flow":"2.7","pressure":"6.0","exit":{"type":"flow","condition":"under","value":"2.6"}},{"name":"Scan 2.6 mL.s","pump":"flow","transition":"fast","temperature":"92.0","sensor":"coffee","seconds":"127.0","volume":"100.0","weight":"0.0","flow":"2.6","pressure":"6.0","exit":{"type":"flow","condition":"under","value":"2.5"}},{"name":"Scan 2.5 mL.s","pump":"flow","transition":"fast","temperature":"92.0","sensor":"coffee","seconds":"127.0","volume":"100.0","weight":"0.0","flow":"2.5","pressure":"6.0","exit":{"type":"flow","condition":"under","value":"2.4"}},{"name":"Scan 2.4 mL.s","pump":"flow","transition":"fast","temperature":"92.0","sensor":"coffee","seconds":"127.0","volume":"100.0","weight":"0.0","flow":"2.4","pressure":"6.0","exit":{"type":"flow","condition":"under","value":"2.3"}},{"name":"Scan 2.3 mL.s","pump":"flow","transition":"fast","temperature":"92.0","sensor":"coffee","seconds":"127.0","volume":"100.0","weight":"0.0","flow":"2.3","pressure":"6.0","exit":{"type":"flow","condition":"under","value":"2.2"}},{"name":"Scan 2.2 mL.s","pump":"flow","transition":"fast","temperature":"92.0","sensor":"coffee","seconds":"127.0","volume":"100.0","weight":"0.0","flow":"2.2","pressure":"6.0","exit":{"type":"flow","condition":"under","value":"2.1"}},{"name":"Scan 2.1 mL.s","pump":"flow","transition":"fast","temperature":"92.0","sensor":"coffee","seconds":"127.0","volume":"100.0","weight":"0.0","flow":"2.1","pressure":"6.0","exit":{"type":"flow","condition":"under","value":"2.0"}},{"name":"Scan 2.0 mL.s","pump":"flow","transition":"fast","temperature":"92.0","sensor":"coffee","seconds":"127.0","volume":"100.0","weight":"0.0","flow":"2.0","pressure":"6.0","exit":{"type":"flow","condition":"under","value":"1.9"}},{"name":"Scan 1.8 mL.s","pump":"flow","transition":"fast","temperature":"92.0","sensor":"coffee","seconds":"127.0","volume":"100.0","weight":"0.0","flow":"1.8","pressure":"6.0","exit":{"type":"flow","condition":"under","value":"1.7"}},{"name":"Scan 1.6 mL.s","pump":"flow","transition":"fast","temperature":"92.0","sensor":"coffee","seconds":"127.0","volume":"100.0","weight":"0.0","flow":"1.6","pressure":"6.0","exit":{"type":"flow","condition":"under","value":"1.5"}},{"name":"Scan 1.4 mL.s","pump":"flow","transition":"fast","temperature":"92.0","sensor":"coffee","seconds":"127.0","volume":"100.0","weight":"0.0","flow":"1.4","pressure":"6.0","exit":{"type":"flow","condition":"under","value":"1.3"}},{"name":"Scan 1.2 mL.s","pump":"flow","transition":"fast","temperature":"92.0","sensor":"coffee","seconds":"127.0","volume":"100.0","weight":"0.0","flow":"1.2","pressure":"6.0","exit":{"type":"flow","condition":"under","value":"1.1"}},{"name":"Scan 1.0 mL.s","pump":"flow","transition":"fast","temperature":"92.0","sensor":"coffee","seconds":"127.0","volume":"100.0","weight":"0.0","flow":"1.0","pressure":"6.0","exit":{"type":"flow","condition":"under","value":"0.9"}},{"name":"last resort","pump":"flow","transition":"fast","temperature":"92.0","sensor":"coffee","seconds":"127.0","volume":"100.0","weight":"0.0","flow":"0.5","pressure":"6.0"}],"target_weight":"0.0","target_volume":"0.0","tank_temperature":"0.0","target_volume_count_start":"2","type":"advanced","version":"2"}];
// Decaid's profile model has no `type` field: it drops it when it stores a profile, so the demo does too.
const noType = (p) => { const { type, ...rest } = p; return rest; };
REAL.forEach((p, i) => PROFILES.push({ id: `profile:real${i}`, profile: noType(p), visibility: 'visible' }));

export function createDemo() {
  const listeners = { machine: new Set(), scale: new Set(), water: new Set(), app: new Set() };
  const devs = [{ id: 'sc1', name: 'Felicita Arc', type: 'scale', state: 'connected' }, { id: 'sc2', name: 'Decent Scale', type: 'scale', state: 'disconnected' }];
  const vis = { loaded: false, pw: '', s: { AutoUpload: true, LengthThreshold: 5, BackSync: false } };
  const cal = { flow: 1.0 };
  const dset = { chargingMode: 'longevity', weightFlowMultiplier: 0.5 };
  const presence = { userPresenceEnabled: true, sleepTimeoutMinutes: 30, keepAwakeUntil: null, schedules: [{ id: 'w1', time: '07:00', daysOfWeek: [1, 2, 3, 4, 5], enabled: true, keepAwakeFor: 120 }] };
  const store = new Map([['quickProfiles', PROFILES.slice(0, 5).map((p) => p.id)]]);
  const beans = [
    { id: 'b1', name: 'Ethiopia Guji Hambela', roaster: 'Local roastery', processing: 'washed', roastLevel: 'light', roastDays: 12 },
    { id: 'b2', name: 'Colombia El Paraíso', roaster: 'Local roastery', processing: 'thermal shock', roastLevel: 'medium', roastDays: 20 },
    { id: 'b3', name: 'Brazil Cerrado', roaster: 'Local roastery', processing: 'natural', roastLevel: 'medium-dark', roastDays: 9 },
  ];
  const BAGS = { b1: 250, b2: 30 }; // bag weights (g): the first coffee has plenty, the second is nearly out, the third (Brazil) has none set
  const batches = Object.fromEntries(beans.map((b) => [b.id, [{ id: 'batch-' + b.id, beanId: b.id, roastDate: daysAgo(b.roastDays), roastLevel: b.roastLevel, ...(BAGS[b.id] ? { weight: BAGS[b.id] } : {}) }]]));
  let workflow = {
    id: 'wf', name: 'Sweetspot',
    profile: PROFILES[1].profile,
    context: { targetDoseWeight: 18, targetYield: 36.5, grinderSetting: '1.4', coffeeName: beans[0].name, coffeeRoaster: beans[0].roaster, beanBatchId: 'batch-b1' },
    steamSettings: { targetTemperature: 160, duration: 40, flow: 1.5 },
    hotWaterData: { targetTemperature: 40, volume: 10, duration: 30, flow: 4 },
    rinseData: { targetTemperature: 90, duration: 10, flow: 6 },
  };
  // ?demo&fast runs the simulated machine 10× faster (shots take ~3 s): the tests use it
  const SPEED = typeof location !== 'undefined' && new URLSearchParams(location.search).has('fast') ? 10 : 1;
  // Like a real DE1, a shot starts with a few seconds of heating the water
  // ("preparingForShot"), while Decaid tares the scale. Then the water flows.
  const PREP = 3;

  const shots = [];
  const m = { state: 'idle', substate: 'idle', pressure: 0, flow: 0, group: 78, steamT: 150 };
  let weight = 0, tankMm = 12, refillMm = 8, run = null; // run: { kind, t0, until }

  // one finished shot for the "previous shot" overlay
  shots.push(makeShot(22, -3600));
  // the demo's history: one earlier shot of the first coffee
  shots[0].workflow = { ...shots[0].workflow, context: { ...shots[0].workflow.context, coffeeName: 'Ethiopia Guji Hambela', grinderSetting: '1.4', targetDoseWeight: 18, targetYield: 40 } };
  shots[0].timestamp = new Date(Date.now() - 2 * 86400000).toISOString();

  function makeShot(seconds, offsetS = 0) {
    const t0 = Date.now() + offsetS * 1000;
    const measurements = [];
    // Decaid stores the heating seconds too, before the flow
    for (let t = -PREP; t < 0; t += 0.2) {
      measurements.push({
        machine: { timestamp: new Date(t0 + t * 1000).toISOString(), state: { state: 'espresso', substate: 'preparingForShot' }, pressure: 0, flow: 0, mixTemperature: 88, groupTemperature: 89 },
        scale: { timestamp: new Date(t0 + t * 1000).toISOString(), weight: 0, weightFlow: 0 },
      });
    }
    let w = 0;
    for (let t = 0; t <= seconds; t += 0.2) {
      w += lerp(W, t) * 0.2;
      measurements.push({
        machine: { timestamp: new Date(t0 + t * 1000).toISOString(), state: { state: 'espresso', substate: t < 7 ? 'preinfusion' : 'pouring' }, profileFrame: t < 7 ? 0 : 1, pressure: lerp(P, t), flow: lerp(F, t), mixTemperature: lerp(T, t), groupTemperature: lerp(T, t) + .3 },
        scale: { timestamp: new Date(t0 + t * 1000).toISOString(), weight: w, weightFlow: lerp(W, t) },
      });
    }
    return { id: 'shot-' + uuid(), timestamp: new Date(t0).toISOString(), measurements, workflow: structuredClone(workflow), annotations: {} };
  }

  const emit = (set, msg) => set.forEach((fn) => fn(msg));

  setInterval(() => {
    const now = Date.now();
    let mix = m.group - 1.5;
    if (run && run.kind === 'espresso' && (now - run.t0) / 1000 * SPEED < PREP) {
      m.state = 'espresso'; m.substate = 'preparingForShot'; m.pressure = 0; m.flow = 0;
      if ((now - run.t0) / 1000 * SPEED > 1) weight = 0; // Decaid tares the scale while the water heats
    } else if (run && run.kind === 'espresso') {
      const t = (now - run.t0) / 1000 * SPEED - PREP;
      m.state = 'espresso';
      if (run.drip) {
        // after the stop the cup still gets the flow that was already on its way
        const step = Math.min(run.drip.left, 0.1 * SPEED);
        weight += run.drip.flow * step; run.drip.left -= step;
        m.substate = 'pouringDone'; m.pressure = 0; m.flow = 0;
        run.samples.push({ t, pressure: 0, flow: 0, mix, weight });
        if (run.drip.left <= 0) {
          const shot = makeShot(run.drip.t);
          shots.unshift(shot);
          run = null;
          m.state = 'idle'; m.substate = 'idle';
          tankMm = Math.max(0, tankMm - 1.6);
        }
      } else {
      m.substate = t < 7 ? 'preinfusion' : 'pouring';
      m.pressure = lerp(P, t) + (Math.random() - .5) * .08;
      m.flow = lerp(F, t) + (Math.random() - .5) * .08;
      mix = lerp(T, t);
      weight += lerp(W, t) * 0.1 * SPEED;
      run.samples.push({ t, pressure: m.pressure, flow: m.flow, mix, weight });
      // like Decaid: stop when the weight plus `weightFlowMultiplier` seconds of flow reaches the target;
      // the cup still gets about 1.6 s of flow (valve closing, drips), so the default overshoots a little
      if (weight + lerp(W, t) * (dset.weightFlowMultiplier ?? 1) >= (workflow.context.targetYield || 36) || t > 45) {
        run.drip = { left: 1.6, flow: lerp(W, t), t };
      }
      }
    } else if (run && run.kind === 'steam' && (now - run.t0) / 1000 * SPEED < 3) {
      m.state = 'steam'; m.substate = 'pouring'; m.pressure = 0; m.flow = 0.6; // the steam heats first: the real machine already says pouring with some flow, but no pressure
    } else if (run && now < run.until) {
      m.state = run.kind; m.substate = 'pouring';
      m.flow = run.kind === 'flush' ? workflow.rinseData.flow : run.kind === 'hotWater' ? workflow.hotWaterData.flow : workflow.steamSettings.flow;
      m.pressure = run.kind === 'steam' ? 1.8 : .4;
      if (run.kind === 'hotWater') weight += m.flow * 0.1;
    } else if (run) {
      tankMm = Math.max(0, tankMm - (run.kind === 'steam' ? .5 : 1));
      run = null; m.state = 'idle'; m.substate = 'idle'; m.pressure = 0; m.flow = 0;
    }
    if (m.group < 90) m.group = Math.min(90, m.group + 0.03);
    emit(listeners.machine, {
      timestamp: new Date().toISOString(), state: { state: m.state, substate: m.substate },
      flow: m.flow, pressure: m.pressure, targetFlow: 0, targetPressure: 0,
      mixTemperature: mix, groupTemperature: m.group, targetMixTemperature: 90, targetGroupTemperature: 90,
      profileFrame: m.substate === 'pouring' && m.state === 'espresso' ? 1 : 0, steamTemperature: m.steamT,
    });
    emit(listeners.scale, { timestamp: new Date().toISOString(), weight: weight + (Math.random() - .5) * .02, batteryLevel: 80 });
  }, 100);
  setInterval(() => emit(listeners.water, { currentLevel: tankMm, refillLevel: refillMm }), 1000);

  const sub = (set, fn, first) => { set.add(fn); if (first) setTimeout(() => fn(first()), 50); return { close: () => set.delete(fn) }; };
  const ok = (v) => new Promise((r) => setTimeout(() => r(structuredClone(v)), 60));

  return {
    mode: 'demo',
    machineState: () => ok({ state: { state: m.state, substate: m.substate } }),
    info: () => ok({ version: 'demo', localIp: '192.168.1.23' }),
    machineInfo: () => ok({ model: 'DE1XL', GHC: true, version: 'demo' }),
    requestState: (s) => {
      if (s === 'idle') { run = null; m.state = 'idle'; m.substate = 'idle'; m.pressure = 0; m.flow = 0; return ok({}); }
      if (s === 'espresso') { run = { kind: 'espresso', t0: Date.now(), samples: [] }; return ok({}); }
      const secs = s === 'flush' ? workflow.rinseData.duration : s === 'hotWater' ? Math.min(workflow.hotWaterData.volume / workflow.hotWaterData.flow, workflow.hotWaterData.duration || 1e9) : workflow.steamSettings.duration || 60;
      run = { kind: s, t0: Date.now(), until: Date.now() + secs * 1000 / SPEED };
      return ok({});
    },
    demoSetState: (st) => { run = null; m.state = st; m.substate = st; },
    demoSetTank: (mm) => { tankMm = mm; emit(listeners.water, { currentLevel: tankMm, refillLevel: refillMm }); },
    setRefillLevel: (v) => { refillMm = v; emit(listeners.water, { currentLevel: tankMm, refillLevel: refillMm }); return ok({}); },
    waterLevels: () => ok({ currentLevel: tankMm, refillLevel: refillMm }),
    tare: () => { weight = 0; return ok({}); },
    resetScaleTimer: () => ok({}),
    getWorkflow: () => ok(workflow),
    updateWorkflow: (patch) => {
      const old = workflow;
      workflow = { ...old, ...patch };
      for (const k of ['context', 'steamSettings', 'hotWaterData', 'rinseData']) if (patch[k]) workflow[k] = { ...old[k], ...patch[k] };
      listeners.app.forEach((fn) => fn({ event: 'workflow.updated', data: { workflow } }));
      return ok(workflow);
    },
    listBeans: () => ok(beans.map(({ roastDays, roastLevel, ...b }) => b)),
    listBatches: (id) => ok(batches[id] || []),
    createBean: (b) => { const nb = { id: 'b' + uuid(), ...b }; beans.push({ ...nb, roastDays: 0 }); return ok(nb); },
    updateBean: (id, p) => { const b = beans.find((x) => x.id === id); Object.assign(b, p); return ok(b); },
    updateBatch: (id, p) => { const b = Object.values(batches).flat().find((x) => x.id === id); Object.assign(b, p); return ok(b); },
    deleteBean: (id) => { const i = beans.findIndex((x) => x.id === id); if (i >= 0) beans.splice(i, 1); delete batches[id]; return ok({}); },
    createBatch: (id, b) => { const nb = { id: 'batch-' + uuid(), beanId: id, ...b }; (batches[id] = batches[id] || []).push(nb); return ok(nb); },
    listProfiles: (v = 'visible') => ok(PROFILES.filter((r) => r.visibility === v || (v === 'visible' && !r.visibility)).map((r) => ({ isDefault: !String(r.id).startsWith('pp'), ...r }))),
    setProfileVisibility: (id, visibility) => { const r = PROFILES.find((x) => x.id === id); if (r) r.visibility = visibility; return ok({}); },
    firmware: () => ok({ updateAvailable: true }),
    checkFirmware: () => ok({ status: 'available' }),
    createProfile: (b) => { const r = { id: 'pp' + uuid(), profile: noType(b.profile), metadata: b.metadata || {}, parentId: b.parentId, isDefault: false, visibility: 'visible' }; PROFILES.push(r); return ok(r); },
    // like Decaid, an edit changes the id (it is a hash of the content)
    updateProfile: (id, b) => { const r = PROFILES.find((x) => x.id === id); r.profile = noType(b.profile); if (!r.isDefault) r.id = 'pp' + uuid(); if (b.metadata) r.metadata = b.metadata; return ok(r); },
    deleteProfile: (id) => { const i = PROFILES.findIndex((x) => x.id === id); if (i >= 0) PROFILES.splice(i, 1); return ok({}); },
    listShots: (q = '') => {
      const qp = new URLSearchParams(q);
      const bean = qp.get('beanId') && beans.find((b) => b.id === qp.get('beanId'));
      const name = bean ? bean.name : qp.get('coffeeName');
      const search = (qp.get('search') || '').toLowerCase();
      const text = (x) => `${(x.workflow.context || {}).coffeeName || ''} ${(x.workflow.profile || {}).title || ''} ${(x.annotations || {}).espressoNotes || ''}`.toLowerCase();
      const items = shots.filter((x) => (!name || (x.workflow.context || {}).coffeeName === name) && (!search || text(x).includes(search))).map(({ measurements, ...x }) => x);
      return ok({ items: items.slice(0, +qp.get('limit') || 20), total: items.length });
    },
    getShot: (id) => {
      const s = shots.find((x) => x.id === id);
      // demo Visualizer: "uploads" a few seconds after the shot when upload is on and signed in
      if (s && vis.loaded && vis.pw && vis.s.AutoUpload !== false && Date.now() - new Date(s.timestamp) > 3000) s.annotations = { ...s.annotations, extras: { ...((s.annotations || {}).extras || {}), visualizerId: 'demo-' + s.id.slice(-6) } };
      return ok(s);
    },
    deleteShot: (id) => { const i = shots.findIndex((s) => s.id === id); if (i >= 0) shots.splice(i, 1); return ok({}); },
    updateShot: (id, patch) => {
      const s = shots.find((x) => x.id === id);
      if (s) {
        s.annotations = { ...s.annotations, ...(patch.annotations || {}) };
        // like Decaid, the workflow's context is merged into the stored shot
        if (patch.workflow && patch.workflow.context) s.workflow = { ...s.workflow, context: { ...((s.workflow && s.workflow.context) || {}), ...patch.workflow.context } };
      }
      return ok(s);
    },
    getSettings: () => ok({ ...dset, chargingState: { mode: dset.chargingMode, batteryPercent: dset.batteryPercent ?? 52, usbChargerOn: !!dset.usbChargerOn } }),
    setSettings: (p) => { Object.assign(dset, p); return ok(dset); },
    listDevices: () => ok(devs.map((d) => ({ ...d }))),
    scanDevices: () => new Promise((r) => setTimeout(() => { if (!devs.some((d) => d.id === 'sc3')) devs.push({ id: 'sc3', name: 'Acaia Lunar', type: 'scale', state: 'discovered' }); r(devs.map((d) => ({ ...d }))); }, 2500)),
    connectDevice: (id) => { devs.forEach((d) => { if (d.state === 'connected') d.state = 'disconnected'; }); const d = devs.find((x) => x.id === id); d.state = 'connected'; return ok({}); },
    disconnectDevice: (id) => { const d = devs.find((x) => x.id === id); if (d) d.state = 'disconnected'; return ok({}); },
    forgetDevice: (id) => { const i = devs.findIndex((x) => x.id === id); if (i >= 0) devs.splice(i, 1); return ok({}); },
    scaleInfo: () => ok({ batteryLevel: 64 }),
    setBrightness: () => ok({}),
    getCalibration: () => ok({ flowMultiplier: cal.flow }),
    setCalibration: (v) => { cal.flow = v; return ok({}); },
    listPlugins: () => ok([{ id: 'visualizer.reaplugin', name: 'Visualizer upload', loaded: vis.loaded, autoLoad: vis.loaded }, ...(vis.share ? [{ id: 'sweetspot-visualizer.reaplugin', name: 'Sweetspot Visualizer', settings: { Username: {}, Password: {} }, loaded: vis.share === 'on', autoLoad: vis.share === 'on' }] : [])]),
    installPluginRelease: () => { vis.share = 'on'; return new Promise((r) => setTimeout(() => r({ message: 'Plugin installed' }), 900)); },
    pluginSettings: () => ok({ ...vis.s, Password: { isSet: !!vis.pw } }),
    setPluginSettings: (id, p) => { if ('Password' in p) { vis.pw = p.Password; delete p.Password; } Object.assign(vis.s, p); return ok(vis.s); },
    enablePlugin: (id, on) => { if (id === 'sweetspot-visualizer.reaplugin') vis.share = on ? 'on' : 'off'; else vis.loaded = on; return ok({}); },
    pluginCall: (id, ep, body) => ok(ep === 'verifyCredentials' ? { valid: !!(body.username && body.password && body.password.length > 3) } : ep === 'share' ? { code: Array.from({ length: 4 }, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Math.floor(Math.random() * 26)]).join('') } : ep === 'import' ? (() => { const r = { id: 'pp' + uuid(), profile: { ...structuredClone(PROFILES[1].profile), title: 'Imported ' + body.shareCode }, isDefault: false }; PROFILES.push(r); return { success: true, profileId: r.id, profileTitle: r.profile.title }; })() : ep === 'upload' ? (() => { const vid = 'demo-' + uuid(); const s = shots.find((x) => x.id === body.shotId); if (s) s.annotations = { ...s.annotations, extras: { ...((s.annotations || {}).extras || {}), visualizerId: vid } }; return { visualizer_id: vid }; })() : {}),
    heartbeat: () => ok({ timeout: presence.userPresenceEnabled ? presence.sleepTimeoutMinutes * 60 : -1 }),
    getPresence: () => ok({ ...presence, schedules: presence.schedules.map((x) => ({ ...x })) }),
    setPresence: (p) => { Object.assign(presence, p); return ok(presence); },
    addSchedule: (x) => { const s = { id: 'w' + Date.now(), enabled: true, daysOfWeek: [], ...x }; presence.schedules.push(s); return ok(s); },
    updateSchedule: (id, p) => { const s = presence.schedules.find((y) => y.id === id); Object.assign(s, p); if (p.keepAwakeFor === 0) delete s.keepAwakeFor; return ok(s); },
    deleteSchedule: (id) => { presence.schedules = presence.schedules.filter((y) => y.id !== id); return ok({}); },
    // `scan-` keys (photos from the phone page) live in localStorage, so a second demo page can hand them over
    storeGet: (k) => ok(k.startsWith('scan-') ? JSON.parse(localStorage.getItem('demo.store.' + k) || 'null') : store.has(k) ? store.get(k) : null),
    storeSet: (k, v) => { if (k.startsWith('scan-')) localStorage.setItem('demo.store.' + k, JSON.stringify(v)); else store.set(k, v); return ok(v); },
    onMachine: (fn) => sub(listeners.machine, fn),
    onScale: (fn) => sub(listeners.scale, fn, () => ({ status: 'connected' })),
    onWaterLevels: (fn) => sub(listeners.water, fn, () => ({ currentLevel: tankMm, refillLevel: refillMm })),
    onAppEvents: (fn) => sub(listeners.app, fn, () => ({ event: 'workflow.snapshot', data: { workflow } })),
    // demo only: the real machine starts shots from the group head
    simulateShot: () => { run = { kind: 'espresso', t0: Date.now(), samples: [] }; },
    // demo only: put something on the scale (a cup), for tests
    putOnScale: (g) => { weight += g; },
  };
}
