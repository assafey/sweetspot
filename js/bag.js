// Coffee left in the bag: the bag weight set on the coffee (Decaid batch weight) minus the dose of every shot made from that bag.

// grams left, or null when the coffee has no bag weight. Never below 0.
export function bagLeft(batch, shots) {
  const total = batch && +batch.weight;
  if (!(total > 0)) return null;
  const used = (shots || []).reduce((sum, s) => {
    const c = (s.workflow && s.workflow.context) || {};
    return c.beanBatchId === batch.id ? sum + (+c.targetDoseWeight || 0) : sum;
  }, 0);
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
