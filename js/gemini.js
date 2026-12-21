// Reads a coffee bag from up to 3 photos with Google's Gemini API.
//
// The API key is the user's own, entered in Sweetspot settings and kept only in
// this tablet's browser storage for the skin. It is never sent anywhere except
// Google's API, and is not stored on the machine or in the repository.

const KEY_STORE = 'sweetspot.geminiKey';
const API = 'https://generativelanguage.googleapis.com/v1beta';
// "latest" alias follows Google's current Flash model; if it ever disappears we
// pick the newest Flash model the key can use.
const DEFAULT_MODEL = 'gemini-flash-latest';
let resolvedModel = null;

export const geminiKey = {
  get() { try { return localStorage.getItem(KEY_STORE) || ''; } catch { return ''; } },
  set(v) { try { v ? localStorage.setItem(KEY_STORE, v.trim()) : localStorage.removeItem(KEY_STORE); } catch { /* storage unavailable */ } },
  masked() { const k = this.get(); return k ? `•••• ${k.slice(-4)}` : ''; },
};

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    name: { type: 'STRING', description: 'Coffee name as printed, e.g. "Guji Hambela" or a blend name' },
    roaster: { type: 'STRING', description: 'Roastery / brand' },
    country: { type: 'STRING' },
    region: { type: 'STRING' },
    producer: { type: 'STRING', description: 'Farm, washing station or producer' },
    variety: { type: 'ARRAY', items: { type: 'STRING' } },
    processing: { type: 'STRING', description: 'washed, natural, honey, anaerobic…' },
    roastLevel: { type: 'STRING', description: 'light, medium-light, medium, medium-dark or dark' },
    roastDate: { type: 'STRING', description: 'Roast date as YYYY-MM-DD; empty if not visible' },
    altitudeMin: { type: 'INTEGER' },
    altitudeMax: { type: 'INTEGER' },
    tastingNotes: { type: 'ARRAY', items: { type: 'STRING' } },
    weightGrams: { type: 'INTEGER', description: 'Bag weight in grams' },
    decaf: { type: 'BOOLEAN' },
    unsure: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Names of fields that were guessed or hard to read' },
  },
};

const today = () => new Date().toISOString().slice(0, 10);

// The prompt carries today's date: without it the model guessed the year of a
// date like "15.12.26" or "15/12" from its training data (2024).
export const bagPrompt = (now = today()) => `These are photos of one bag of coffee beans (front, back, label).
Read what is printed and fill in the fields. Rules:
- Copy names as printed; do not invent anything that is not on the bag.
- Leave a field empty when it is not shown. Translate field values to English, but keep proper names as written.
- Dates: return the ROAST date (not best-before) as YYYY-MM-DD. If only a best-before date is shown, leave roastDate empty.
- Today is ${now}. Copy the year exactly as printed: a two-digit year such as 26 means 2026, so 15.12.26 is 2026-12-15. Never replace a printed year with another one. If no year is printed, use the most recent such date that is not after today.
- Dates on bags are usually day first (DD/MM/YY or DD.MM.YY).
- If the bag is in Hebrew or another language, still read it.
- List in "unsure" any field you guessed or could not read clearly.`;

const TIMEOUT_MS = 120000;

async function call(model, key, body, onStep = () => {}, timeoutMs = TIMEOUT_MS) {
  onStep('waiting', { model, kb: Math.round(JSON.stringify(body).length / 1024) });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${API}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    return res;
  } catch (e) {
    if (e.name === 'AbortError') throw Object.assign(new Error(`Gemini did not answer within ${timeoutMs / 1000} s. Try again, or with fewer photos.`), { timedOut: true });
    throw new Error("Could not reach Google's Gemini service. Check the tablet's internet connection.");
  } finally {
    clearTimeout(timer);
  }
}

async function newestFlash(key) {
  const res = await fetch(`${API}/models?pageSize=200`, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(15000) }).catch(() => null);
  if (!res) return null;
  if (!res.ok) return null;
  const { models = [] } = await res.json();
  const ok = models
    .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map((m) => m.name.replace(/^models\//, ''))
    .filter((n) => /flash/.test(n) && !/image|tts|live|audio|embed|lite/.test(n));
  ok.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  return ok.find((n) => !/preview|exp/.test(n)) || ok[0] || null;
}

// Google sometimes answers 503 "high demand" (or 500/502/504, or 429 when
// overloaded). Then we wait a moment and retry, and move on to other Flash
// models, so one busy model doesn't stop the user.
const BACKUPS = ['gemini-2.5-flash', 'gemini-flash-lite-latest', 'gemini-2.5-flash-lite'];
const BUSY = new Set([429, 500, 502, 503, 504]);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// opts.fast: for short text jobs. Thinking is switched off (on newer Flash models it made a
// 10-word fill take minutes) and each model gets only opts.timeout ms before the next is tried.
// opts.once: no other model after a timeout.
async function ask(key, body, onStep, opts = {}) {
  const timeout = opts.fast ? opts.timeout || 20000 : TIMEOUT_MS;
  if (opts.fast) body.generationConfig = { ...body.generationConfig, thinkingConfig: { thinkingBudget: 0 } };
  const first = resolvedModel || DEFAULT_MODEL;
  const models = [first, ...BACKUPS.filter((m) => m !== first)];
  let res = null, model = first, triedNewest = false;
  for (let i = 0; i < models.length; i++) {
    model = models[i];
    for (let attempt = 0; attempt < 2; attempt++) {
      try { res = await call(model, key, body, onStep, timeout); } catch (e) {
        if (!e.timedOut || opts.once || i >= models.length - 1) throw e;
        onStep('busy', { model, next: models[i + 1] });
        res = null; break;
      }
      if (res.status === 400 && opts.fast && body.generationConfig.thinkingConfig) { // a model that cannot switch thinking off
        let m = ''; try { m = ((await res.clone().json()).error || {}).message || ''; } catch { /* no body */ }
        if (/think/i.test(m)) { delete body.generationConfig.thinkingConfig; attempt--; continue; }
      }
      if (res.status === 404 && !triedNewest) {
        triedNewest = true;
        onStep('findModel', { model });
        const alt = await newestFlash(key);
        if (alt && !models.includes(alt)) models.splice(i + 1, 0, alt);
        break;
      }
      if (!BUSY.has(res.status)) break;
      // a real quota limit won't clear by switching models
      let msg = '';
      try { msg = ((await res.clone().json()).error || {}).message || ''; } catch { /* no body */ }
      if (res.status === 429 && /quota|billing|limit: 0/i.test(msg) && !/demand|overload/i.test(msg)) { onStep('received', { model, status: res.status }); return { res, model }; }
      if (attempt === 0) { onStep('busy', { model, retry: true }); await wait(2500); }
    }
    if (res && (res.ok || (!BUSY.has(res.status) && res.status !== 404))) break;
    if (i < models.length - 1) onStep('busy', { model, next: models[i + 1] });
  }
  onStep('received', { model, status: res.status });
  if (res.ok && (model === first || !BACKUPS.includes(model))) resolvedModel = model;
  return { res, model };
}

async function fail(res) {
  let msg = `Gemini answered ${res.status}`;
  try { const e = await res.json(); msg = (e.error && e.error.message) || msg; } catch { /* keep status */ }
  if (res.status === 400 && /API key/i.test(msg)) msg = 'The Gemini API key is not valid';
  else if (res.status === 429 && !/demand|overload/i.test(msg)) msg = 'Gemini quota reached, try again in a minute';
  else if (BUSY.has(res.status)) msg = 'All Gemini models are busy right now (Google says high demand). Wait a minute and tap Try again.';
  throw new Error(msg);
}

// photos: array of data URLs (image/jpeg)
export async function readBag(photos, onStep = () => {}) {
  const key = geminiKey.get();
  if (!key) throw new Error('Add your Gemini API key in Settings → App first');
  const body = {
    contents: [{
      role: 'user',
      parts: [
        { text: bagPrompt() },
        ...photos.map((d) => ({ inlineData: { mimeType: 'image/jpeg', data: d.split(',')[1] } })),
      ],
    }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA, temperature: 0.1 },
  };

  const { res, model } = await ask(key, body, onStep);
  if (!res.ok) await fail(res);
  console.info('[sweetspot] bag read by', model);
  const data = await res.json();
  const text = (((data.candidates || [])[0] || {}).content || {}).parts?.map((p) => p.text || '').join('') || '';
  if (!text) throw new Error('Gemini could not read the bag. Try clearer photos.');
  return JSON.parse(text);
}

// Reads what the user said or typed about the bag (e.g. via the keyboard's
// voice typing): free text in any language → the same coffee fields.
export async function readText(text, onStep = () => {}) {
  const key = geminiKey.get();
  if (!key) throw new Error('Add your Gemini API key in Settings → App first');
  const body = {
    contents: [{ role: 'user', parts: [{ text: `Someone read the label of a coffee bag aloud (speech-to-text, may contain recognition mistakes, any language). Fill in the coffee's details from it.
- Fix obvious speech-recognition errors in coffee terms (e.g. variety or region names) but do not invent facts.
- Dates: the ROAST date as YYYY-MM-DD; today is ${new Date().toISOString().slice(0, 10)} (use it for relative dates like "roasted last Monday").
- Leave fields empty when not mentioned; list guessed fields in "unsure".

What they said: ${JSON.stringify(text)}` }] }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA, temperature: 0.1 },
  };
  const { res } = await ask(key, body, onStep, { fast: true });
  if (!res.ok) await fail(res);
  const data = await res.json();
  const out = (((data.candidates || [])[0] || {}).content || {}).parts?.map((p) => p.text || '').join('') || '';
  if (!out) throw new Error('Gemini could not make sense of that. Try saying the name and roaster first.');
  return JSON.parse(out);
}

// Text → coffee in ONE short call: Gemini finds the coffee's own page (the roaster's site
// or the coffee's page) with Google Search, looks only at the top one or two results and
// fills what was not said. Said fields come from the text; the rest only when it is sure
// this is the same coffee. Returns the usual fields plus _web (keys filled from the web)
// and _sources. If the search is slow or fails, the plain fast read is used instead.
const WEB_KEYS = { roaster: 'roaster', country: 'country', region: 'region', producer: 'producer', variety: 'variety', processing: 'processing', roastLevel: 'roastLevel', altitudeMin: 'altitude', altitudeMax: 'altitude', tastingNotes: 'notes' };
export async function readTextWeb(text, onStep = () => {}) {
  const key = geminiKey.get();
  if (!key) throw new Error('Add your Gemini API key in Settings → App first');
  const body = {
    contents: [{ role: 'user', parts: [{ text: `Coffee bag details, typed or dictated (may have spelling or speech mistakes, any language): ${JSON.stringify(text)}

Do ONE Google search for this coffee on the roaster's own website or the coffee's own page. Use only the top 1-2 results, no further research.
Answer with ONLY a JSON object (no markdown) with keys: ${FIELDS}, fromWeb.
- Take what the text says (fix spelling of coffee terms). Today is ${new Date().toISOString().slice(0, 10)}: roastDate (YYYY-MM-DD) comes only from the text, never from the web.
- Fill a missing field from the page only if the page is this exact coffee; otherwise leave it empty. Never guess.
- variety, tastingNotes are arrays; altitudeMin, altitudeMax, weightGrams numbers; roastLevel one of light, medium-light, medium, medium-dark, dark.
- fromWeb: array of the keys that you filled from the page (not from the text).` }] }],
    tools: [{ google_search: {} }],
    generationConfig: { temperature: 0.1, maxOutputTokens: 800 },
  };
  let out;
  let sources = [];
  try {
    const { res } = await ask(key, body, onStep, { fast: true, once: true, timeout: 25000 });
    if (!res.ok) await fail(res);
    const data = await res.json();
    const cand = (data.candidates || [])[0] || {};
    const t = (cand.content || {}).parts?.map((p) => p.text || '').join('') || '';
    out = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1));
    const seen = new Set();
    sources = (((cand.groundingMetadata || {}).groundingChunks) || []).map((c) => c.web || {}).filter((w) => w.uri)
      .map((w) => ({ title: w.title || '', url: w.uri })).filter((w) => !seen.has(w.title || w.url) && seen.add(w.title || w.url)).slice(0, 2);
  } catch (e) {
    if (/API key is not valid/i.test(e.message)) throw e; // search quota, timeout or any other search failure: read what was said
    return readText(text, onStep); // search slow or failed: just read what was said
  }
  const web = [...new Set((out.fromWeb || []).map((k) => WEB_KEYS[k]).filter(Boolean))];
  delete out.fromWeb;
  return { ...out, _web: web, _sources: web.length ? sources : [] };
}

// Reads a roaster's product page. Gemini opens the URL itself (its URL context
// tool), so the tablet doesn't need to fetch the page.
const FIELDS = Object.keys(SCHEMA.properties).join(', ');
export async function readLink(url, onStep = () => {}) {
  const key = geminiKey.get();
  if (!key) throw new Error('Add your Gemini API key in Settings → App first');
  if (!/^https?:\/\/\S+\.\S+/.test(url)) throw new Error('That does not look like a web link');
  const body = {
    contents: [{ role: 'user', parts: [{ text: `Open this coffee roaster's product page and read the details of the coffee sold there: ${url}

Answer with ONLY a JSON object (no markdown) with these keys: ${FIELDS}.
- variety and tastingNotes are arrays of strings; altitudeMin, altitudeMax, weightGrams are numbers; decaf is true/false.
- roastLevel is one of light, medium-light, medium, medium-dark, dark if stated or clearly implied.
- roastDate: leave empty (a web page does not know the roast date of the bag in hand).
- Use only what the page says; leave unknown fields empty. List guessed fields in "unsure".
- If the page cannot be opened or is not a single coffee, answer {"error": "<short reason>"}.` }] }],
    tools: [{ url_context: {} }],
    generationConfig: { temperature: 0.1 },
  };
  const { res } = await ask(key, body, onStep);
  if (!res.ok) await fail(res);
  const data = await res.json();
  const text = (((data.candidates || [])[0] || {}).content || {}).parts?.map((p) => p.text || '').join('') || '';
  const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  let out;
  try { out = JSON.parse(json); } catch { throw new Error('Gemini could not read that page. Check the link points to one coffee.'); }
  if (out.error) throw new Error('Gemini could not read that page: ' + out.error);
  return out;
}

// Checks each part separately so a failure says where it is:
// 1) can the tablet reach Google, 2) is the key valid, 3) does the model answer.
export async function testKey(onResult) {
  const key = geminiKey.get();
  const out = (id, ok, text) => onResult({ id, ok, text });
  if (!key) return out('key', false, 'No key saved');
  const timed = async (fn) => { const t = Date.now(); const r = await fn(); return [r, ((Date.now() - t) / 1000).toFixed(1)]; };

  let list;
  try {
    const [res, s] = await timed(() => fetch(`${API}/models?pageSize=200`, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(20000) }));
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      let msg = ''; try { msg = (await res.json()).error.message; } catch { /* none */ }
      out('reach', true, `Reached Google in ${s} s`);
      return out('key', false, `Google rejected the key (${res.status})${msg ? ': ' + msg : ''}`);
    }
    if (!res.ok) return out('reach', false, `Google answered ${res.status} in ${s} s`);
    list = (await res.json()).models || [];
    out('reach', true, `Reached Google in ${s} s`);
    out('key', true, `Key accepted · ${list.length} models available`);
  } catch (e) {
    return out('reach', false, e.name === 'TimeoutError' || e.name === 'AbortError'
      ? 'No answer from Google within 20 s. The tablet may have no internet, or something on the network blocks Google.'
      : "Could not connect to Google's Gemini service (" + (e.message || 'network error') + ')');
  }

  const names = list.map((m) => m.name.replace(/^models\//, ''));
  const model = names.includes(DEFAULT_MODEL) ? DEFAULT_MODEL : await newestFlash(key);
  if (!model) return out('model', false, 'No Gemini Flash model is available for this key');
  try {
    const body = { contents: [{ role: 'user', parts: [{ text: 'Reply with the single word OK.' }] }] };
    const [res, s] = await timed(() => call(model, key, body));
    if (!res.ok) { let msg = ''; try { msg = (await res.json()).error.message; } catch { /* none */ } return out('model', false, `${model} answered ${res.status}${msg ? ': ' + msg : ''}`); }
    resolvedModel = model;
    out('model', true, `${model} answered in ${s} s`);
  } catch (e) {
    out('model', false, `${model}: ${e.message}`);
  }
}

// Turn Gemini's answer into the coffee form's fields.
// A roast date cannot be in the future: if the model put the year wrong that
// way, the same day in an earlier year is the likely one.
export function cleanRoastDate(d, now = today()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '')) return '';
  if (d <= now) return d;
  const y = +now.slice(0, 4);
  for (let year = +d.slice(0, 4) - 1; year >= y - 1; year--) {
    const c = `${year}${d.slice(4)}`;
    if (c <= now) return c;
  }
  return d;
}

export function toForm(r = {}) {
  const date = cleanRoastDate(r.roastDate);
  return {
    name: r.name || '',
    roaster: r.roaster || '',
    roastDate: date,
    processing: r.processing || '',
    country: r.country || '',
    region: r.region || '',
    producer: r.producer || '',
    variety: (r.variety || []).join(', '),
    roastLevel: r.roastLevel || '',
    altitude: r.altitudeMin ? (r.altitudeMax && r.altitudeMax !== r.altitudeMin ? `${r.altitudeMin}-${r.altitudeMax}` : `${r.altitudeMin}`) : '',
    notes: (r.tastingNotes || []).join(', '),
    weight: r.weightGrams ? String(r.weightGrams) : '',
    decaf: !!r.decaf,
    unsure: r.unsure || [],
  };
}
