// Typing on the tablet: the on-screen keyboard covers the bottom half of the
// screen. Instead of letting the app shrink or scroll, any text field you tap
// opens this bar pinned to the top, above the keyboard: a big copy of the field
// with its label and a Done button. What you type goes straight into the real
// field (same input/change events), so every screen works unchanged.

const TEXT = new Set(['text', 'search', 'email', 'password', 'url', 'tel', 'number', '']);
let bar = null, orig = null, sel = null, field = null, closing = false;

const coarse = () => matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('kb');

function isText(el) {
  if (!el || el.closest('#keybar')) return false;
  if (el.tagName === 'TEXTAREA') return true;
  return el.tagName === 'INPUT' && TEXT.has((el.getAttribute('type') || '').toLowerCase()) && !el.readOnly && !el.disabled;
}

// a selector that finds the same field again if the screen re-renders it
function locator(el) {
  const attrs = [...el.attributes].filter((a) => a.name.startsWith('data-') || a.name === 'placeholder' || a.name === 'name' || a.name === 'aria-label');
  if (!attrs.length) return null;
  return el.tagName.toLowerCase() + attrs.map((a) => `[${a.name}="${CSS.escape(a.value)}"]`).join('');
}
function target() {
  if (orig && orig.isConnected) return orig;
  const again = sel && document.querySelector(sel);
  if (again) orig = again;
  return orig && orig.isConnected ? orig : null;
}

function labelOf(el) {
  const lab = el.closest('label');
  const t = (lab && [...lab.childNodes].map((n) => (n.nodeType === 3 ? n.textContent : n.matches && n.matches('.label, span') && !n.contains(el) ? n.textContent : '')).join(' ').trim())
    || el.getAttribute('aria-label') || el.placeholder || '';
  return t.replace(/\s+/g, ' ').slice(0, 80);
}

function open(el) {
  orig = el; sel = locator(el);
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'keybar';
    document.body.appendChild(bar);
  }
  const multi = el.tagName === 'TEXTAREA';
  const type = multi ? '' : (el.getAttribute('type') || 'text');
  bar.innerHTML = `<div class="kbscrim"></div><div class="kbbox">
    <div class="kblabel"></div>
    <div class="kbrow">${multi ? '<textarea class="kbfield" rows="3"></textarea>' : `<input class="kbfield" type="${type}" ${type === 'number' ? 'inputmode="decimal"' : ''} autocomplete="${el.getAttribute('autocomplete') || 'off'}">`}
      ${type !== 'password' && !multi ? '<button class="kbclear" aria-label="Clear">✕</button>' : ''}
      <button class="btn primary kbdone">Done</button></div></div>`;
  bar.querySelector('.kblabel').textContent = labelOf(el);
  field = bar.querySelector('.kbfield');
  field.value = el.value;
  field.placeholder = el.placeholder || '';
  bar.hidden = false;
  closing = false;
  field.focus();
  const n = field.value.length; try { field.setSelectionRange(n, n); } catch { /* number inputs */ }

  field.addEventListener('input', () => push('input'));
  field.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !multi) { e.preventDefault(); done(true); }
  });
  field.addEventListener('blur', () => setTimeout(() => { if (bar && !bar.hidden && document.activeElement !== field) done(false); }, 150));
  bar.querySelector('.kbdone').addEventListener('mousedown', (e) => e.preventDefault());
  bar.querySelector('.kbdone').addEventListener('click', () => done(false));
  const clr = bar.querySelector('.kbclear');
  if (clr) { clr.addEventListener('mousedown', (e) => e.preventDefault()); clr.addEventListener('click', () => { field.value = ''; push('input'); field.focus(); }); }
  bar.querySelector('.kbscrim').addEventListener('click', () => done(false));
}

function push(kind) {
  const t = target();
  if (!t) return;
  t.value = field.value;
  t.dispatchEvent(new Event(kind, { bubbles: true }));
}

function done(enter) {
  if (closing || !bar) return;
  closing = true;
  push('input');
  const t = target();
  if (t) {
    t.dispatchEvent(new Event('change', { bubbles: true }));
    if (enter) t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  }
  bar.hidden = true;
  field && field.blur();
  orig = null; sel = null; field = null;
}

export function initKeybar() {
  document.addEventListener('focusin', (e) => {
    if (!coarse() || !isText(e.target)) return;
    e.target.blur();
    open(e.target);
  });
}
