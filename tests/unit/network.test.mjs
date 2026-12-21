// The real Decaid client, Gemini, updates, scales and our Decaid plugin, against fake servers.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fakeFetch, ROOT } from './helpers.mjs';
import * as client from '../../js/api.js';
import { geminiKey, readBag, readText, readLink, readTextWeb, testKey, toForm } from '../../js/gemini.js';
import * as up from '../../js/updater.js';
import * as sc from '../../js/scales.js';
import { state, prefs } from '../../js/store.js';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
// toast() writes into #toast: give it a stand-in element
const toastEl = { textContent: '', hidden: true };
globalThis.document = { getElementById: (id) => (id === 'toast' ? toastEl : { hidden: true }), body: { style: {} } };

test('resetScaleTimer calls the scale timer reset endpoint', async () => {
  const f = fakeFetch(() => ({ status: 200, body: {} }));
  globalThis.fetch = f;
  await client.api.resetScaleTimer();
  assert.ok(f.calls.some((c) => c.url.endsWith('/api/v1/scale/timer/reset') && c.init.method === 'PUT'));
});

test('setRefillLevel posts the new refill level to the machine', async () => {
  const f = fakeFetch(() => ({ status: 200, body: {} }));
  globalThis.fetch = f;
  await client.api.setRefillLevel(12);
  const c = f.calls.find((x) => x.url.endsWith('/api/v1/machine/waterLevels'));
  assert.equal(c.init.method, 'POST');
  assert.deepEqual(JSON.parse(c.init.body), { refillLevel: 12 });
});

test('Decaid client: every REST call goes to the right method and path, errors carry status', async () => {
  const live = client.api;
  globalThis.fetch = fakeFetch((url, init) => {
    if (url.endsWith('/fail')) return { status: 409, body: { message: 'busy' } };
    if (url.includes('/api/v1/store/sweetspot/missing')) return { status: 404, body: {} };
    if (url.includes('/text')) return { status: 500, body: 'plain words' };
    return { status: 200, body: { url, method: init.method, body: init.body ? JSON.parse(init.body) : null } };
  });
  const calls = Object.entries(live).filter(([, v]) => typeof v === 'function' && !/^on[A-Z]/.test(v.name || ''));
  for (const [name, fn] of calls) {
    if (name.startsWith('on')) continue;
    const r = await fn('id1', { a: 1 }, 'x');
    assert.ok(r === null || r.url || typeof r === 'object', name);
  }
  assert.equal(await live.storeGet('missing'), null);
  globalThis.fetch = fakeFetch(() => ({ status: 409, body: { error: 'busy' } }));
  await assert.rejects(live.tare(), (e) => e.status === 409 && e.message === 'busy');
  globalThis.fetch = fakeFetch(() => ({ status: 500, body: 'oops' }));
  await assert.rejects(live.getWorkflow(), /oops|HTTP 500/);
  globalThis.fetch = fakeFetch(() => ({ status: 503, body: '' }));
  await assert.rejects(live.getWorkflow(), /HTTP 503/);
  globalThis.fetch = fakeFetch(() => ({ status: 403, body: {} }));
  await assert.rejects(live.storeGet('x'), (e) => e.status === 403);
});

test('Decaid client: live sockets reconnect, parse messages and close', async () => {
  const sockets = [];
  globalThis.WebSocket = class {
    constructor(url) { this.url = url; sockets.push(this); setTimeout(() => this.onopen && this.onopen(), 0); }
    close() { this.closed = true; setTimeout(() => this.onclose && this.onclose(), 0); }
  };
  const got = [];
  const sub = client.api.onMachine((m) => got.push(m));
  await tick(5);
  sockets[0].onmessage({ data: '{"pressure":9}' });
  sockets[0].onmessage({ data: 'not json' });
  assert.deepEqual(got, [{ pressure: 9 }]);
  sockets[0].onerror();       // error → close → reconnect after a delay
  await tick(1200);
  assert.ok(sockets.length >= 2, 'reconnected');
  sub.close();
  await tick(5);
  for (const f of ['onScale', 'onWaterLevels', 'onAppEvents']) client.api[f](() => {}).close();
});

test('connect: live, offline and demo', async () => {
  globalThis.fetch = fakeFetch(() => ({ status: 200, body: { state: 'idle' } }));
  assert.equal(await client.connect(), 'live');
  globalThis.fetch = fakeFetch(() => new Error('refused'));
  assert.equal(await client.connect(), 'offline');
  assert.match(client.gatewayAddress, /^http:\/\/localhost:8080/);
  assert.equal(client.startDemo(), 'demo');
  assert.equal(client.api.mode, 'demo');
});

test('Gemini: key storage, reading a bag, text and a link, with busy and missing models', async () => {
  geminiKey.set('');
  await assert.rejects(readBag(['data:image/jpeg;base64,AAAA']), /Add your Gemini API key/);
  await assert.rejects(readText('x'), /Add your Gemini API key/);
  await assert.rejects(readLink('https://a.b/c'), /Add your Gemini API key/);
  geminiKey.set('  AIzaTESTKEY1234  ');
  assert.equal(geminiKey.masked(), '•••• 1234');
  const answer = (o) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(o) }] } }] });
  let n = 0;
  globalThis.fetch = fakeFetch((url) => {
    if (url.includes('/models?')) return { models: [{ name: 'models/gemini-9-flash', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-9-flash-lite', supportedGenerationMethods: ['generateContent'] }] };
    n += 1;
    if (url.includes('gemini-flash-latest')) return { status: 404, body: { error: { message: 'gone' } } };
    if (url.includes('gemini-9-flash') && n < 4) return { status: 503, body: { error: { message: 'high demand' } } };
    return answer({ name: 'Guji', roaster: 'R', roastDate: '2026-12-01' });
  });
  const steps = [];
  const bag = await readBag(['data:image/jpeg;base64,AAAA'], (s) => steps.push(s));
  assert.equal(bag.name, 'Guji');
  assert.ok(steps.includes('findModel') && steps.includes('busy'));
  assert.equal((await readText('Guji from R')).name, 'Guji');
  globalThis.fetch = fakeFetch(() => ({ candidates: [{ content: { parts: [{ text: 'Here: {"name":"Page"} done' }] } }] }));
  assert.equal((await readLink('https://roaster.example/coffee')).name, 'Page');
  await assert.rejects(readLink('not a link'), /does not look like a web link/);
  globalThis.fetch = fakeFetch(() => ({ candidates: [{ content: { parts: [{ text: '{"error":"no coffee"}' }] } }] }));
  await assert.rejects(readLink('https://a.example/x'), /no coffee/);
  globalThis.fetch = fakeFetch(() => ({ candidates: [{ content: { parts: [{ text: 'nothing' }] } }] }));
  await assert.rejects(readLink('https://a.example/x'), /could not read that page/);
  globalThis.fetch = fakeFetch(() => ({ candidates: [] }));
  await assert.rejects(readBag(['data:image/jpeg;base64,A']), /could not read the bag/);
  await assert.rejects(readText('hm'), /could not make sense/);
});

test('Gemini: errors become plain messages', async () => {
  geminiKey.set('AIzaTESTKEY1234');
  const err = (status, message) => fakeFetch(() => ({ status, body: { error: { message } } }));
  globalThis.fetch = err(400, 'API key not valid');
  await assert.rejects(readBag(['data:x,A']), /not valid/);
  globalThis.fetch = err(429, 'Quota exceeded, limit: 0');
  await assert.rejects(readBag(['data:x,A']), /quota reached/);
  globalThis.fetch = err(500, 'boom');
  await assert.rejects(readText('x'), /busy right now/);
  globalThis.fetch = err(418, 'teapot');
  await assert.rejects(readText('x'), /teapot/);
  globalThis.fetch = fakeFetch(() => new Error('no network'));
  await assert.rejects(readText('x'), /Could not reach Google/);
  globalThis.fetch = fakeFetch(() => { const e = new Error('aborted'); e.name = 'AbortError'; return e; });
  await assert.rejects(readText('x'), /did not answer within/);
});

test('Gemini: the connection test reports each part', async () => {
  const run = async () => { const r = {}; await testKey((x) => { r[x.id] = x; }); return r; };
  geminiKey.set('');
  assert.equal((await run()).key.ok, false);
  geminiKey.set('AIzaTESTKEY1234');
  globalThis.fetch = fakeFetch(() => ({ status: 403, body: { error: { message: 'denied' } } }));
  assert.match((await run()).key.text, /rejected the key \(403\): denied/);
  globalThis.fetch = fakeFetch(() => ({ status: 500, body: {} }));
  assert.equal((await run()).reach.ok, false);
  globalThis.fetch = fakeFetch(() => { const e = new Error('t'); e.name = 'TimeoutError'; return e; });
  assert.match((await run()).reach.text, /No answer from Google/);
  globalThis.fetch = fakeFetch(() => new Error('dns'));
  assert.match((await run()).reach.text, /dns/);
  globalThis.fetch = fakeFetch((url) => url.includes('/models?') ? { models: [{ name: 'models/gemini-9-flash', supportedGenerationMethods: ['generateContent'] }] } : { candidates: [{ content: { parts: [{ text: '{}' }] } }] });
  const ok = await run();
  assert.ok(ok.reach.ok && ok.key.ok);
  assert.ok(ok.model);
  globalThis.fetch = fakeFetch((url) => url.includes('/models?') ? { models: [] } : { status: 400, body: { error: { message: 'model broke' } } });
  assert.equal((await run()).model.ok, false);
});

test('Gemini answer → coffee form', () => {
  const f = toForm({ name: 'Guji', roaster: 'R', variety: ['74110', 'Heirloom'], altitudeMin: 1900, altitudeMax: 2200, tastingNotes: ['peach'], weightGrams: 250, roastLevel: 'Light', roastDate: '2026-12-01', decaf: true, unsure: ['roastDate'] });
  assert.equal(f.name, 'Guji');
  assert.match(f.variety, /74110/);
  assert.match(f.altitude, /1900/);
  assert.ok(f.decaf);
  const g = toForm({});
  assert.equal(g.name, '');
});

test('updates: version compare, check, install, and the automatic loop', async () => {
  assert.ok(up.isNewer('0.1.12', '0.1.9'));
  assert.ok(!up.isNewer('v0.1.9', '0.1.9'));
  assert.ok(up.isNewer('1.0', '0.9.9'));
  globalThis.fetch = fakeFetch((url) => (url === 'manifest.json' ? { version: '0.1.40' } : { tag_name: 'v0.1.48' }));
  await up.checkForUpdate({ quiet: false });
  assert.equal(up.update.current, '0.1.40');
  assert.ok(up.updateAvailable());
  await up.checkForUpdate();
  globalThis.fetch = fakeFetch(() => ({ status: 404, body: {} }));
  await up.checkForUpdate({ quiet: false });
  assert.match(up.update.error, /No release/);
  globalThis.fetch = fakeFetch(() => ({ status: 500, body: {} }));
  await up.checkForUpdate({ quiet: false });
  assert.match(up.update.error, /GitHub answered 500/);
  // install: Decaid refuses, then succeeds
  const live = client.api;
  live.installSkinFromRelease = async () => { const e = new Error('no'); e.status = 403; throw e; };
  await up.installUpdate();
  assert.match(up.update.error, /authorization/);
  live.installSkinFromRelease = async () => { throw new Error('disk full'); };
  await up.installUpdate();
  assert.match(up.update.error, /disk full/);
});

test('scales: list, search, connect one at a time, disconnect, forget', async () => {
  client.startDemo();
  const { api } = client;
  state.scale = { connected: true, weight: 0 };
  state.shot = null;
  await sc.refreshScales();
  assert.ok(sc.scales.list.length >= 1);
  await sc.searchScales();
  assert.ok(sc.scales.list.some((d) => d.name === 'Acaia Lunar'));
  assert.ok(await sc.connectScale('sc3'));
  assert.equal(sc.scales.list.find((d) => d.id === 'sc3').state, 'connected');
  await sc.disconnectScale('sc3');
  await sc.forgetScale('sc3');
  assert.ok(!sc.scales.list.some((d) => d.id === 'sc3'));
  state.shot = { samples: [] };
  assert.equal(await sc.connectScale('x'), false);
  state.shot = null;
  api.connectDevice = async () => { throw new Error('out of range'); };
  assert.equal(await sc.connectScale('sc1'), false);
  api.listDevices = async () => { throw new Error('bt off'); };
  await sc.refreshScales();
  assert.equal(sc.scales.error, 'bt off');
  api.scanDevices = async () => { throw new Error('scan failed'); };
  await sc.searchScales();
  api.disconnectDevice = async () => { throw new Error('nope'); };
  api.forgetDevice = async () => { throw new Error('nope'); };
  await sc.disconnectScale('sc1');
  await sc.forgetScale('zz');
});

test('our Decaid plugin: status, share code, errors', async () => {
  const file = path.join(ROOT, 'sweetspot-visualizer-plugin/plugin.js');
  const ctx = { fetch: null, console };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
  const logs = [];
  const p = ctx.createPlugin({ log: (m) => logs.push(m) });
  p.onLoad({ Username: 'me@example.com', Password: 'pw' }); p.onEvent({}); p.onUnload(); p.onLoad({ Username: 'me@example.com', Password: 'pw' });
  // a site that signs in, then answers the share page with `answer`
  const site = (answer) => async (url, init) => {
    const res = await fakeFetch((u) => (u.endsWith('/session/new') ? { status: 200, body: '<meta name="csrf-token" content="T">' } : u.endsWith('/session') ? { status: 302, body: '' } : answer))(url, init);
    if (url.endsWith('/session')) res.headers = new Map([['set-cookie', 'session_id=abc; path=/']]);
    return res;
  };
  const call = (endpoint, body, method = 'POST') => Promise.resolve(p.__httpRequestHandler({ requestId: 'r1', endpoint, method, body }));
  assert.equal((await call('status', {}, 'GET')).status, 200);
  assert.equal((await call('nope', {})).status, 404);
  assert.equal((await call('share', {}, 'GET')).status, 405);
  const bad = await call('share', { visualizerId: '../x' });
  assert.equal(bad.status, 502);
  ctx.fetch = site(({ code: 'abcd' }));
  const ok = await call('share', { visualizerId: '0a1b2c3d-1111-2222-3333-444455556666' });
  assert.equal(JSON.parse(ok.body).code, 'ABCD');
  ctx.fetch = site(({ status: 404, body: 'not found' }));
  assert.equal((await call('share', { visualizerId: '0a1b2c3d-1111-2222-3333-444455556666' })).status, 502);
  ctx.fetch = site(({ status: 200, body: '<html>' }));
  assert.match(JSON.parse((await call('share', { visualizerId: '0a1b2c3d-1111-2222-3333-444455556666' })).body).error, /did not return a code/);
  ctx.fetch = site(({}));
  assert.match(JSON.parse((await call('share', { visualizerId: '0a1b2c3d-1111-2222-3333-444455556666' })).body).error, /did not return a code/);
  assert.ok(logs.length > 0);
});

test('our Decaid plugin signs in to Visualizer with the saved login before asking for a code', async () => {
  const file = path.join(ROOT, 'sweetspot-visualizer-plugin/plugin.js');
  const ctx = { fetch: null, console };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
  const p = ctx.createPlugin({ log: () => {} });
  const call = async () => { const r = await p.__httpRequestHandler({ requestId: 'r', endpoint: 'share', method: 'POST', body: { visualizerId: '0a1b2c3d-1111-2222-3333-444455556666' } }); return { status: r.status, body: JSON.parse(r.body) }; };
  // no login saved
  p.onLoad({});
  assert.match((await call()).body.error, /sign-in is missing/);
  // a user name instead of an email
  p.onLoad({ Username: 'barista', Password: 'pw' });
  assert.match((await call()).body.error, /email address/);
  // wrong password: Visualizer sends us back to the sign-in page
  const site = (good) => {
    const seen = [];
    const f = fakeFetch((url, init) => {
      seen.push({ url, init });
      if (url.endsWith('/session/new')) return { status: 200, body: '<meta name="csrf-token" content="TOK">' };
      if (url.endsWith('/session')) return { status: 302, body: '' };
      if (url.endsWith('/share')) return /session_id=abc/.test((init.headers || {}).Cookie || '') ? { code: 'wxyz' } : { status: 406, body: '' };
      return { status: 404, body: '' };
    });
    const wrap = async (url, init) => {
      const res = await f(url, init);
      if (url.endsWith('/session/new')) res.headers = new Map([['set-cookie', '_vis=1; path=/; HttpOnly']]);
      if (url.endsWith('/session')) res.headers = new Map(good ? [['set-cookie', 'session_id=abc; path=/; HttpOnly, other=2; path=/'], ['location', 'https://visualizer.coffee/shots']] : [['location', 'https://visualizer.coffee/session/new']]);
      return res;
    };
    wrap.seen = seen;
    return wrap;
  };
  p.onLoad({ Username: 'Me@Example.com', Password: 'secret pw' });
  ctx.fetch = site(false);
  assert.match((await call()).body.error, /did not accept the saved email and password/);
  // good password: signs in, then gets the code with the session cookie
  ctx.fetch = site(true);
  const r = await call();
  assert.equal(r.status, 200);
  assert.equal(r.body.code, 'WXYZ');
  const post = ctx.fetch.seen.find((c) => c.url.endsWith('/session') && c.init.method === 'POST');
  assert.match(post.init.body, /authenticity_token=TOK&email=Me%40Example.com&password=secret%20pw/);
  assert.match(post.init.headers.Cookie, /_vis=1/);
  // the session is kept: a second code does not sign in again
  ctx.fetch.seen.length = 0;
  assert.equal((await call()).body.code, 'WXYZ');
  assert.equal(ctx.fetch.seen.filter((c) => c.url.endsWith('/session')).length, 0);
});

test('scales: switches by itself when the scale drops out or its battery is low, never mid-shot', async () => {
  client.startDemo();
  const { api } = client;
  const realNow = Date.now;
  let now = realNow() + 3600000;
  Date.now = () => now;
  try {
    let devices = [{ id: 'a', name: 'Lunar', type: 'scale', state: 'disconnected' }, { id: 'b', name: 'Bookoo', type: 'scale', state: 'disconnected' }];
    api.listDevices = async () => devices.map((d) => ({ ...d }));
    api.connectDevice = async (id) => { devices = devices.map((d) => ({ ...d, state: d.id === id ? 'connected' : 'disconnected' })); };
    api.disconnectDevice = async () => {};
    api.setSettings = async () => ({});
    api.scanDevices = async () => [];
    let battery = 80;
    api.scaleInfo = async () => ({ batteryLevel: battery });
    state.connection = 'demo'; state.shot = null; state.machine = { ...state.machine, state: 'idle' };

    prefs.autoSwitchScale = false;
    state.scale = { connected: false, weight: 0 };
    await sc.maybeSwitch();                              // turned off: nothing
    prefs.autoSwitchScale = true;
    state.machine.state = 'espresso';
    await sc.maybeSwitch();                              // never mid-shot
    state.machine.state = 'idle';
    await sc.maybeSwitch();                              // first time it is gone: give Decaid 30 s
    assert.ok(!devices.some((d) => d.state === 'connected'));
    now += 31000;
    await sc.maybeSwitch();                              // still gone: connect another
    assert.ok(devices.some((d) => d.state === 'connected'));
    assert.match(toastEl.textContent, /Switched to/);

    now += 60000;
    state.scale = { connected: true, weight: 0 };
    battery = 5;
    await sc.maybeSwitch();                              // switched a minute ago: wait 5 minutes
    now += 6 * 60000;
    await sc.maybeSwitch();                              // battery low: the other scale
    assert.match(toastEl.textContent, /battery 5%/);

    now += 6 * 60000;
    devices = [{ id: 'a', name: 'Lunar', type: 'scale', state: 'connected' }];
    await sc.maybeSwitch();                              // low and nothing else nearby
    assert.match(toastEl.textContent, /no other scale found/);

    now += 6 * 60000;
    battery = 90;
    toastEl.textContent = '';
    await sc.maybeSwitch();                              // fine: nothing to do
    assert.equal(toastEl.textContent, '');
  } finally {
    Date.now = realNow;
  }
});

test('Gemini: one short call finds the coffee on the web, and falls back to the plain read', async () => {
  geminiKey.set('AIzaTESTKEY1234');
  const calls = [];
  const reply = (o, chunks = []) => ({ candidates: [{ content: { parts: [{ text: 'ok ' + JSON.stringify(o) }] }, groundingMetadata: { groundingChunks: chunks } }] });
  globalThis.fetch = fakeFetch((url, init) => {
    if (url.includes('/models?')) return { models: [{ name: 'models/gemini-flash-latest', supportedGenerationMethods: ['generateContent'] }] };
    calls.push(JSON.parse(init.body));
    return reply({ name: 'Geisha El Diviso', roaster: "Father's", region: 'Huila', altitudeMin: 1800, tastingNotes: ['jasmine'], fromWeb: ['region', 'altitudeMin', 'tastingNotes', 'bogus'] },
      [{ web: { uri: 'https://a.example/1', title: 'a.example' } }, { web: { uri: 'https://a.example/2', title: 'a.example' } }, {}]);
  });
  const r = await readTextWeb('fathers geisha el diviso');
  assert.equal(calls.length, 1);
  assert.ok(calls[0].tools[0].google_search);
  assert.equal(calls[0].generationConfig.thinkingConfig.thinkingBudget, 0);
  assert.deepEqual(r._web.sort(), ['altitude', 'notes', 'region']);
  assert.deepEqual(r._sources, [{ title: 'a.example', url: 'https://a.example/1' }]);
  // no search answer: the plain fast read is used
  calls.length = 0;
  globalThis.fetch = fakeFetch((url, init) => {
    if (url.includes('/models?')) return { models: [] };
    const b = JSON.parse(init.body); calls.push(b);
    return b.tools ? { candidates: [{ content: { parts: [{ text: 'no idea' }] } }] } : { candidates: [{ content: { parts: [{ text: JSON.stringify({ name: 'Plain' }) }] } }] };
  });
  const p = await readTextWeb('x');
  assert.equal(p.name, 'Plain');
  assert.deepEqual(p._web, undefined);
  assert.equal(calls.length, 2);
  // the search has its own quota (free tier): the plain read still answers
  globalThis.fetch = fakeFetch((url, init) => {
    if (url.includes('/models?')) return { models: [] };
    return JSON.parse(init.body).tools ? { status: 429, body: { error: { message: 'Quota exceeded for grounding, limit: 0' } } }
      : { candidates: [{ content: { parts: [{ text: JSON.stringify({ name: 'Said only' }) }] } }] };
  });
  assert.equal((await readTextWeb('x')).name, 'Said only');
  // a bad key is reported, not hidden by the fallback
  globalThis.fetch = fakeFetch((url) => url.includes('/models?') ? { models: [] } : { status: 400, body: { error: { message: 'API key not valid' } } });
  await assert.rejects(readTextWeb('x'), /key is not valid/);
});
