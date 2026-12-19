// Milk temperature estimate while steaming.
//
// Each gram of steam that condenses in the milk gives up its latent heat
// (≈2257 J/g), plus the superheat above 100 °C and the heat of the condensed
// water cooling to milk temperature. Only part of that reaches the milk (the
// rest heats the pitcher and the air), set by `efficiency` (default 45%, an
// estimate the user can correct after measuring a few pitchers).

export function steamCurve({ flow, targetTemperature, duration, ml, startC, targetC, efficiency = 0.45 }) {
  const mass = ml * 1.03;   // g of milk
  const cMilk = 3.9;        // J/(g·K)
  const dt = 0.5;
  let T = startC, t = 0, hit = null;
  const pts = [[0, T]];
  while (t < 60) {
    const perGram = 2257 + 2.0 * Math.max(0, targetTemperature - 100) + 4.18 * Math.max(0, 100 - T);
    T = Math.min(95, T + (efficiency * flow * perGram * dt) / (mass * cMilk));
    t += dt;
    if (hit === null && T >= targetC) hit = Math.ceil(t);
    if (Number.isInteger(t)) pts.push([t, T]);
  }
  const tEnd = duration > 0 ? Math.min(60, duration) : 60;
  const endTemp = pts[Math.round(tEnd)][1];

  function svg(timer) {
    const W = 600, H = 220, l = 44, r = 12, top = 12, b = 26;
    const X = (s) => l + (s / 60) * (W - l - r);
    const Y = (c) => top + (H - top - b) - (c / 90) * (H - top - b);
    const line = pts.map(([s, c], i) => `${i ? 'L' : 'M'}${X(s).toFixed(1)} ${Y(c).toFixed(1)}`).join('');
    let grid = '';
    for (const c of [0, 30, 60, 90]) grid += `M${l} ${Y(c)}H${W - r}`;
    for (let s = 10; s < 60; s += 10) grid += `M${X(s)} ${top}V${Y(0)}`;
    const tx = X(timer > 0 ? Math.min(60, timer) : 60);
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Estimated milk temperature over time">
      <rect x="${l}" y="${Y(90)}" width="${W - l - r}" height="${Y(70) - Y(90)}" fill="#ff7a7a" opacity=".08"/>
      <text x="${l + 8}" y="${Y(90) + 14}" fill="#c46262" font-size="10">above 70° · scalded milk</text>
      <path d="${grid}" stroke="#26211e" fill="none"/>
      <g fill="#8d857e" font-size="11" font-family="ui-monospace, monospace">
        ${[0, 30, 60, 90].map((c) => `<text x="${l - 6}" y="${Y(c) + 4}" text-anchor="end">${c}°</text>`).join('')}
        ${[0, 10, 20, 30, 40, 50, 60].map((s) => `<text x="${X(s)}" y="${H - 6}" text-anchor="middle">${s ? s : '0s'}</text>`).join('')}
      </g>
      <path d="M${l} ${Y(targetC)}H${W - r}" stroke="#f2e8dc" stroke-width="1.5" stroke-dasharray="5 4"/>
      <path d="${line}" stroke="#ff7a7a" stroke-width="3" fill="none" stroke-linejoin="round"/>
      <path d="M${tx} ${top}V${Y(0)}" stroke="#f5a524" stroke-width="2"/>
      <text x="${tx - 6}" y="${Y(0) - 8}" text-anchor="end" fill="#f5a524" font-size="11">${timer > 0 ? 'timer' : 'manual'}</text>
    </svg>`;
  }
  return { pts, hitTime: hit, endTemp, svg };
}

// The machine's own steam timer stops a few seconds late, so Sweetspot stops
// the steam itself: true once `elapsed` seconds reach the set `limit`.
export function steamStopDue(elapsed, limit, alreadyAsked) {
  return limit > 0 && !alreadyAsked && elapsed >= limit - 0.3; // 0.3 s: the request takes a moment to arrive
}
