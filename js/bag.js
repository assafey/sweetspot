// Coffee left in the bag: the bag weight set on the coffee (Decaid batch weight) minus the dose of every shot made from that bag.

// Does this shot count against the bag? `since` is when the owner pressed "New bag" (ISO time, or none).
// With it: every shot of the coffee from then on. Without it: shots made from this batch, plus older shots
// of the coffee that have no batch id, from the roast date on.
function counts(s, batch, since) {
  const c = (s.workflow && s.workflow.context) || {};
  const t = s.timestamp ? new Date(s.timestamp).getTime() : NaN;
  if (since) return !(t < new Date(since).getTime());
  if (c.beanBatchId) return c.beanBatchId === batch.id;
  const roast = batch.roastDate ? new Date(batch.roastDate).getTime() : 0;
  return !(t < roast);
}

// Grams left, or null when the coffee has no bag weight. Never below 0.
// `start` is the grams the owner said were in the bag when pressing "New bag" (it replaces the bag weight
// as the starting amount). The bar on the cards still compares with the coffee's bag weight.
export function bagLeft(batch, shots, since, start) {
  if (!(batch && +batch.weight > 0)) return null;
  const total = since && +start > 0 ? +start : +batch.weight;
  if (!(total > 0)) return null;
  const used = (shots || []).reduce((sum, s) => (counts(s, batch, since) ? sum + (+((s.workflow && s.workflow.context) || {}).targetDoseWeight || 0) : sum), 0);
  return Math.max(0, Math.round((total - used) * 10) / 10);
}

// 'ok' | 'low' (below the threshold) | 'empty'
export const bagLevel = (left, lowAt) => (left <= 0 ? 'empty' : left < lowAt ? 'low' : 'ok');

// The line shown on the coffee cards and on Brew setup. `after` is what will be left after the next shot.
export function bagHtml(left, total, lowAt, esc = (x) => x) {
  const lv = bagLevel(left, lowAt), pct = Math.max(0, Math.min(100, (left / total) * 100));
  const text = left <= 0 ? 'Bag finished' : `${Math.round(left)} g left${lv === 'low' ? ' · almost out' : ''}`;
  return `<span class="bagleft ${lv}"><span class="mono">${esc(text)}</span><span class="bagbar"><i style="width:${pct.toFixed(0)}%"></i></span></span>`;
}
