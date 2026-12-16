// Shared test helpers.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// The eight real Decaid built-in profiles the demo machine ships with (js/demo.js → REAL).
export function realProfiles() {
  const src = fs.readFileSync(path.join(ROOT, 'js/demo.js'), 'utf8');
  const m = src.match(/const REAL = (\[.*\]);/);
  return JSON.parse(m[1]);
}
export const byTitle = (re) => realProfiles().find((p) => re.test(p.title));

// a DE1 step with sensible defaults
export const step = (o) => ({ name: 'step', pump: 'pressure', transition: 'fast', temperature: '92', sensor: 'coffee', seconds: '10', volume: '100', weight: '0', pressure: '9', flow: '0', ...o });
export const profile = (title, steps, o = {}) => ({ title, author: 'test', notes: '', beverage_type: 'espresso', steps, target_weight: '36', target_volume: '0', version: '2', type: 'advanced', ...o });

// a stand-in for fetch: routes(url, init) → { status, body } | body
export function fakeFetch(routes) {
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    let r = await routes(String(url), init);
    if (r instanceof Error) throw r;
    if (!r || r.status == null) r = { status: 200, body: r };
    const text = typeof r.body === 'string' ? r.body : JSON.stringify(r.body ?? {});
    const res = { ok: r.status >= 200 && r.status < 300, status: r.status, statusText: r.statusText || '', headers: new Map(), text: async () => text, json: async () => JSON.parse(text) };
    res.clone = () => res;
    return res;
  };
  fn.calls = calls;
  return fn;
}
