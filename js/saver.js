// Screen saver while the machine sleeps: paintings that change every minute,
// or a big clock. "Off" is the old behaviour (a dark screen and the tablet's
// screen switched off). Pure DOM: main.js starts and stops it.

export const IMAGES = [1, 2, 3, 4, 5].map((n) => `css/saver/saver-${n}.jpg`);
export const CHANGE_MS = 60000;
export const BRIGHTNESS = { off: 0, clock: 10, paintings: 25 };

const clockText = (d = new Date()) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

// Fills `el` and returns a function that stops the timers.
export function startSaver(el, mode, { clock = true, images = IMAGES } = {}) {
  if (mode === 'off') {
    el.innerHTML = '<div class="zz">Sleeping</div><div class="hint">Tap anywhere to wake the machine</div>';
    return () => {};
  }
  const timers = [];
  if (mode === 'clock') {
    el.innerHTML = `<div class="bigclock mono" data-saver="clock">${clockText()}</div><div class="hint">Tap anywhere to wake the machine</div>`;
  } else {
    el.innerHTML = `<div class="saverimgs"><img alt="" data-saver="a"><img alt="" data-saver="b"></div>
      ${clock ? `<div class="saverclock mono" data-saver="clock">${clockText()}</div>` : ''}`;
    const layers = [el.querySelector('[data-saver="a"]'), el.querySelector('[data-saver="b"]')];
    let i = Math.floor(Math.random() * images.length), top = 0;
    layers[0].src = images[i]; layers[0].classList.add('on');
    layers.forEach((l) => l.addEventListener('error', () => { l.classList.remove('on'); }));
    timers.push(setInterval(() => {
      i = (i + 1) % images.length; top = 1 - top;
      layers[top].src = images[i];
      layers[top].classList.add('on'); layers[1 - top].classList.remove('on');
    }, CHANGE_MS));
  }
  const c = el.querySelector('[data-saver="clock"]');
  if (c) timers.push(setInterval(() => { const t = clockText(); if (c.textContent !== t) c.textContent = t; }, 10000));
  return () => timers.forEach(clearInterval);
}
