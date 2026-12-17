// How complete and how well-sourced is a dataset? Pure functions. Nothing here knows any game data.
// Used by the Upgrades page ("Data quality") and by tools/check-data.mjs.

export function formatDuration(seconds) {
  if (!Number.isInteger(seconds) || seconds < 0) return null;
  if (seconds === 0) return 'Instant';
  const parts = [];
  let rest = seconds;
  for (const [unit, size] of [['d', 86400], ['h', 3600], ['m', 60], ['s', 1]]) {
    const n = Math.floor(rest / size);
    rest -= n * size;
    if (n) parts.push(`${n}${unit}`);
  }
  return parts.slice(0, 3).join(' ');
}

export function formatCost(cost) {
  if (!cost) return null;
  return `${cost.amount.toLocaleString('en-US')} ${cost.resource}`;
}

const pct = (n, total) => (total ? Math.round((n / total) * 100) : 0);

/** Counts of known vs missing information, so the UI can show gaps instead of hiding them. */
export function datasetReport(dataset) {
  const steps = dataset.upgrades.length;
  const count = (fn) => dataset.upgrades.filter(fn).length;
  const items = dataset.maxLevels ?? [];
  const copyTracked = items.filter((m) => m.type === 'building' || m.type === 'trap');
  const r = {
    steps, items: items.length,
    withCost: count((u) => u.cost != null), withDuration: count((u) => u.duration != null),
    withUnlock: count((u) => u.unlockTH != null), withSource: count((u) => u.source != null),
    itemsWithMax: items.length, itemsWithUnlock: items.filter((m) => m.unlockTH != null).length,
    itemsWithCopies: copyTracked.filter((m) => m.copies != null).length,
    itemsRequiringCopies: copyTracked.length,
    sources: dataset.sources ?? [], verifiedAt: dataset.verifiedAt ?? null,
    missing: [],
  };
  if (!r.items) r.missing.push('maximum levels per item');
  else {
    if (r.itemsWithUnlock < r.items) r.missing.push(`unlock Town Hall for ${r.items - r.itemsWithUnlock} of ${r.items} items`);
    if (r.itemsWithCopies < r.itemsRequiringCopies) r.missing.push(`number of copies for ${r.itemsRequiringCopies - r.itemsWithCopies} of ${r.itemsRequiringCopies} buildings/traps`);
  }
  if (r.withCost < steps) r.missing.push(`cost for ${steps - r.withCost} of ${steps} upgrades`);
  if (r.withDuration < steps) r.missing.push(`duration for ${steps - r.withDuration} of ${steps} upgrades`);
  if (!r.sources.length) r.missing.push('sources');
  else if (r.withSource < steps) r.missing.push(`a source reference for ${steps - r.withSource} of ${steps} upgrades`);
  if (!r.verifiedAt) r.missing.push('last-verified date');
  r.complete = r.missing.length === 0;
  r.percent = { cost: pct(r.withCost, steps), duration: pct(r.withDuration, steps), source: pct(r.withSource, steps) };
  return r;
}
