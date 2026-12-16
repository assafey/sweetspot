// Browser globals the app's modules expect, for running them under Node's test runner.
// Only what module code touches at import time or in the pure functions we test.
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); },
  clear: () => store.clear(),
};
globalThis.requestAnimationFrame = (fn) => setTimeout(fn, 0);
globalThis.location = new URL('http://localhost:8080/');
Object.defineProperty(globalThis, 'navigator', { value: { vibrate: () => true, userAgent: 'node' }, configurable: true });
