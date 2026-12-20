import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankModel, fromProfile, toProfile, stepPhases, describe, phaseLine, timeline, scanList, stepsInWords } from '../../js/profilemodel.js';
import { realProfiles, byTitle, step, profile } from './helpers.mjs';

const words = (m) => describe(m).map(([, t]) => t.replace(/<\/?b>/g, '')).join(' ');
const strip = (steps) => steps.map((s) => ({ ...s, temperature: +s.temperature }));

test('every real built-in profile opens in phases and round-trips unchanged', () => {
  for (const p of realProfiles()) {
    const { model, reason } = fromProfile(p);
    assert.ok(model, `${p.title}: ${reason}`);
    const back = toProfile(model);
    assert.equal(back.steps.length, p.steps.length, p.title);
    assert.deepEqual(back.steps.map((s) => s.name), p.steps.map((s) => s.name), p.title);
    assert.ok(words(model).length > 20, p.title);
    assert.ok(phaseLine(model).length > 0, p.title);
    assert.equal(stepPhases(model).length, back.steps.length);
    assert.ok(timeline(back.steps, stepPhases(model)).length > 0);
  }
});

test('shapes are recognised the way the editor shows them', () => {
  const shape = (re) => fromProfile(byTitle(re)).model;
  assert.equal(shape(/TurboBloom/).pour.shape, 'turbo');
  assert.equal(shape(/TurboBloom/).pause.kind, 'bloom');
  assert.equal(shape(/Adaptive v3/).pour.shape, 'adaptive');
  assert.equal(shape(/Adaptive v3/).pause.kind, 'compress');
  assert.ok(shape(/Adaptive v3/).pour.pressurize.on);
  assert.equal(shape(/Gentle/).pour.shape, 'declining');
  assert.equal(shape(/Rao/).pour.shape, 'adaptive');
  assert.equal(shape(/Rao/).fill.on, false);
  assert.equal(shape(/Gagn/).pour.shape, 'scan');
  assert.equal(shape(/Cremina/).pause.kind, 'soak');
  assert.equal(shape(/D-Flow/).fill.mode, 'pressure');
  assert.equal(shape(/Extractamundo/).pause.kind, 'bloom');
});

test('a profile that does not fit opens in the raw editor with a reason', () => {
  const odd = profile('Odd', [step({ pump: 'flow', flow: '2' }), step({ pressure: '9' }), step({ pump: 'flow', flow: '1' }), step({ pressure: '3' })]);
  const r = fromProfile(odd);
  assert.equal(r.model, null);
  assert.match(r.reason, /don't match a pour shape/);
  assert.match(fromProfile(profile('Empty', [])).reason, /0 steps/);
  // a scan with too few flow-exit steps
  const fakeScan = profile('Scanny', Array.from({ length: 6 }, () => step({ pump: 'flow', flow: '2' })).concat([step({ pump: 'flow', flow: '1', exit: { type: 'flow', condition: 'under', value: '0.5' } })]));
  assert.equal(fromProfile(fakeScan).model, null);
  // pressure shape that goes back up after declining
  const zig = profile('Zig', [step({ pressure: '9', seconds: '3' }), step({ pressure: '6' }), step({ pressure: '8' })]);
  assert.equal(fromProfile(zig).model, null);
});

test('flat, ramp, cap-after-rise and end-pressure holds', () => {
  const flat = fromProfile(profile('Flat 9', [step({ pressure: '9', seconds: '60' })])).model;
  assert.equal(flat.pour.shape, 'flat');
  assert.equal(flat.fill.on, false);
  const ramp = fromProfile(profile('Lever', [step({ pressure: '9', transition: 'smooth', seconds: '8' }), step({ pressure: '9', seconds: '5' }), step({ pressure: '5', transition: 'smooth', seconds: '30' }), step({ pressure: '5', seconds: '10' })])).model;
  assert.equal(ramp.pour.shape, 'declining');
  assert.equal(ramp.pour.rise, 'ramp');
  assert.equal(ramp.pour.endPressure, 5);
  const capped = fromProfile(profile('Cap', [step({ pressure: '8', seconds: '3' }), step({ pressure: '8', seconds: '5', limiter: { value: '3', range: '1' } }), step({ pressure: '4', transition: 'smooth', limiter: { value: '3', range: '1' } })])).model;
  assert.ok(capped.pour.capOn);
  assert.ok(capped.pour.capAfterRise);
  assert.match(words(capped), /after the rise/);
});

test('fills: by pressure with a cap, prefill, weight exit, and flow steady pour', () => {
  const p = profile('Weighed', [
    step({ name: 'prefill', pump: 'flow', flow: '6', seconds: '3' }),
    step({ name: 'fill', pump: 'flow', flow: '6', seconds: '20', weight: '2', exit: { type: 'pressure', condition: 'over', value: '3' } }),
    step({ name: 'pour', pump: 'flow', flow: '2', seconds: '60' }),
  ], { target_weight: '0', target_volume: '60' });
  const m = fromProfile(p).model;
  assert.equal(m.fill.prefill, 3);
  assert.ok(m.fill.exitWeight.on);
  assert.equal(m.pour.shape, 'flow');
  assert.ok(m.finish.volumeOn);
  assert.match(words(m), /60 ml of water/);
  const pf = fromProfile(profile('PFill', [step({ name: 'fill', pump: 'pressure', pressure: '2', limiter: { value: '4', range: '1' }, exit: { type: 'pressure', condition: 'over', value: '1.8' } }), step({ pressure: '9', seconds: '40' })])).model;
  assert.equal(pf.fill.mode, 'pressure');
  assert.match(words(pf), /no faster than 4 ml\/s/);
  assert.equal(phaseLine(pf), 'Pressure fill · Flat');
});

test('soak with relax, and soaks recognised by name, weight and low pressure', () => {
  const relax = fromProfile(profile('Relaxed', [
    step({ name: 'fill', pump: 'flow', flow: '6', exit: { type: 'pressure', condition: 'over', value: '3' } }),
    step({ name: 'soak', pressure: '3', seconds: '8' }),
    step({ name: 'relax', pressure: '0.1', seconds: '5' }),
    step({ pressure: '9', seconds: '40' }),
  ])).model;
  assert.equal(relax.pause.kind, 'soak');
  assert.ok(relax.pause.relax.on);
  assert.match(words(relax), /then relax for 5 s/);
  const low = fromProfile(profile('Low', [step({ name: 'x', pressure: '1.2', flow: '0', seconds: '10' }), step({ pressure: '9', seconds: '30' })])).model;
  assert.equal(low.pause.kind, 'soak');
  assert.match(words(low), /^Soak at/);
  const heavy = fromProfile(profile('W', [step({ name: 'x', pressure: '3', weight: '3', seconds: '10' }), step({ pressure: '9', seconds: '30' })])).model;
  assert.ok(heavy.pause.exitWeight.on);
});

test('editing every phase writes new steps; untouched phases keep theirs', () => {
  const m = fromProfile(byTitle(/TurboBloom/)).model;
  const orig = toProfile(m).steps;
  m.pour.dirty = true; m.pour.capOn = true; m.pour.cap = 3; m.pour.riseSecs = 0; m.pour.holdSecs = 0;
  const out = toProfile(m).steps;
  assert.deepEqual(strip(out.slice(0, 3)), strip(orig.slice(0, 3)), 'fill and pause unchanged');
  assert.deepEqual(out.slice(3).map((s) => s.name), ['Hold', 'Decline']);
  m.fill.dirty = true; m.fill.prefill = 2; m.fill.exitPressure.on = false; m.fill.exitWeight.on = true;
  m.pause.dirty = true; m.pause.exitBelowOn = false; m.pause.relax.on = true; m.pause.exitDrops.on = true;
  const all = toProfile(m).steps.map((s) => s.name);
  assert.deepEqual(all.slice(0, 4), ['Prefill', 'Fill', 'Bloom', 'Relax']);
  assert.match(words(m), /bloom for/);
});

test('every pour shape and pause kind can be written from scratch', () => {
  const kinds = ['soak', 'bloom', 'compress'];
  const shapes = ['flat', 'declining', 'turbo', 'flow', 'adaptive', 'scan'];
  for (const kind of kinds) for (const shape of shapes) {
    const m = blankModel();
    m.pause.on = true; m.pause.kind = kind; m.pause.exitWeight.on = kind === 'soak';
    m.pour.shape = shape; m.pour.riseSecs = shape === 'scan' ? 4 : 3; m.pour.holdSecs = 2; m.pour.rise = 'ramp';
    m.pour.pressurize.on = shape === 'adaptive'; m.pour.latch = shape === 'adaptive'; m.pour.capOn = shape === 'declining';
    m.perPhaseTemp = shape === 'flow'; m.fill.mode = shape === 'flat' ? 'pressure' : 'flow'; m.fill.cap = 3;
    m.finish.maxOn = true; m.finish.maxSecs = 40; m.finish.weight = 0;
    const p = toProfile(m);
    assert.ok(p.steps.length >= 3, `${kind}/${shape}`);
    const again = fromProfile(p);
    if (shape !== 'turbo') assert.ok(again.model, `${kind}/${shape}: ${again.reason}`);
    const w = words(m);
    assert.match(w, /Never longer than 40 s/);
    assert.match(w, /stop when you tap Stop/);
    assert.ok(timeline(p.steps, stepPhases(m)).some((s) => s.secs > 0));
  }
  const noFill = blankModel(); noFill.fill.on = false; noFill.pour.shape = 'flow';
  assert.match(words(noFill), /^Pour at a steady/);
});

test('flow scan list follows start, end and step, and keeps an edited list', () => {
  assert.deepEqual(scanList({ start: 3.5, end: 1.0, step: 0.5 }), [3.5, 3, 2.5, 2, 1.5, 1]);
  assert.deepEqual(scanList({ start: 3, end: 1.2, step: 0.5 }), [3, 2.5, 2, 1.5, 1.2]);
  assert.deepEqual(scanList({ start: 2, end: 1, step: 0.5, list: [2, 1.5, 1, 0.5], edited: false }), [2, 1.5, 1]);
  assert.deepEqual(scanList({ start: 2, end: 1, step: 0.5, list: [2, 1], edited: false }), [2, 1]);
  assert.ok(scanList({ start: 9, end: 0, step: 0.1 }).length <= 41, 'capped at 40 steps plus the end');
});

test('timeline shortens conditional steps and tracks the pressure a flow fill ends at', () => {
  const segs = timeline([
    step({ pump: 'flow', flow: '8', seconds: '25', exit: { type: 'pressure', condition: 'over', value: '4' } }),
    step({ pump: 'flow', flow: '0', seconds: '40', exit: { type: 'pressure', condition: 'under', value: '2' } }),
    step({ name: 'Scan', pump: 'flow', flow: '3', seconds: '127', exit: { type: 'flow', condition: 'under', value: '2.9' } }),
    step({ pressure: '9', transition: 'smooth', seconds: '127', exit: { type: 'flow', condition: 'over', value: '3' } }),
    step({ pressure: '6', seconds: '50', limiter: { value: '3', range: '1' } }),
    step({ pressure: '6', seconds: '0' }),
  ], ['Fill', 'Pause', 'Pour', 'Pour', 'Pour', 'Pour']);
  assert.equal(segs.length, 5);
  assert.equal(segs[0].secs, 6);
  assert.equal(segs[1].kind, 'off');
  assert.equal(segs[1].v1, 0, 'a flow of 0 is drawn at 0, as set');
  assert.equal(segs[1].v0, 0);
  assert.equal(segs[2].secs, 2.5);
  assert.equal(segs[3].v0, 2);
  assert.equal(segs[4].secs, 30);
  assert.deepEqual(segs[4].cap, ['flow', 3]);
});

test('plain words: one sentence per step, then what stops the shot', () => {
  const w = stepsInWords(byTitle(/Gentle/), 60);
  assert.equal(w.length, 6);
  assert.match(w[0], /^1\. preinfusion temp boost: jumps to 8 ml\/s at 88°, for up to 2 s, moving on early when pressure goes over 4 bar\.$/);
  assert.match(w[3], /^4\. rise and hold: jumps to 6 bar at 88°, never above 4 ml\/s, for up to 13 s\.$/);
  assert.match(w[4], /ramps to 4 bar/);
  assert.equal(w[5], 'The shot stops at 36 g in the cup or 60 s.');
  assert.equal(stepsInWords({ steps: [] }).at(-1), 'The shot does not stop by itself: stop it by hand.');
});
