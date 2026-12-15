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

const PROMPT = `These are photos of one bag of coffee beans (front, back, label).
Read what is printed and fill in the fields. Rules:
- Copy names as printed; do not invent anything that is not on the bag.
- Leave a field empty when it is not shown. Translate field values to English, but keep proper names as written.
- Dates: return the ROAST date (not best-before) as YYYY-MM-DD. If only a best-before date is shown, leave roastDate empty.
- If the bag is in Hebrew or another language, still read it.
- List in "unsure" any field you guessed or could not read clearly.`;

const TIMEOUT_MS = 75000;

async function call(model, key, body) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(`${API}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(`Gemini did not answer within ${TIMEOUT_MS / 1000} s. Try again, or with fewer photos.`);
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

// photos: array of data URLs (image/jpeg)
export async function readBag(photos) {
  const key = geminiKey.get();
  if (!key) throw new Error('Add your Gemini API key in Sweetspot settings first');
  const body = {
    contents: [{
      role: 'user',
      parts: [
        { text: PROMPT },
        ...photos.map((d) => ({ inlineData: { mimeType: 'image/jpeg', data: d.split(',')[1] } })),
      ],
    }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA, temperature: 0.1 },
  };

  let model = resolvedModel || DEFAULT_MODEL;
  let res = await call(model, key, body);
  if (res.status === 404) {
    const alt = await newestFlash(key);
    if (alt) { model = alt; res = await call(model, key, body); }
  }
  if (!res.ok) {
    let msg = `Gemini answered ${res.status}`;
    try { const e = await res.json(); msg = (e.error && e.error.message) || msg; } catch { /* keep status */ }
    if (res.status === 400 && /API key/i.test(msg)) msg = 'The Gemini API key is not valid';
    if (res.status === 429) msg = 'Gemini quota reached, try again in a minute';
    throw new Error(msg);
  }
  resolvedModel = model;
  console.info('[sweetspot] bag read by', model);
  const data = await res.json();
  const text = (((data.candidates || [])[0] || {}).content || {}).parts?.map((p) => p.text || '').join('') || '';
  if (!text) throw new Error('Gemini could not read the bag. Try clearer photos.');
  return JSON.parse(text);
}

// Turn Gemini's answer into the coffee form's fields.
export function toForm(r = {}) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(r.roastDate || '') ? r.roastDate : '';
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
