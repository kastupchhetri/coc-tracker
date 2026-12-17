// Pure progress calculations. No DOM, no storage: easy to unit test.
//
// Definitions (shown consistently in the UI):
//   done      = status "done"
//   ongoing   = status "ongoing"
//   remaining = not started (total - done - ongoing)
//   percent   = done / total * 100

import { STATUS } from '../config/app.js';

const NONE = new Set();

/** `derived` = ids already satisfied by an imported village (see village/derive.js). */
export const statusOf = (progress, id, derived = NONE) =>
  (derived.has(id) ? STATUS.DONE : (progress?.[id]?.status ?? STATUS.TODO));

const pct = (n, total) => (total > 0 ? (n / total) * 100 : 0);

export function computeStats(dataset, progress, derived = NONE) {
  const out = { total: 0, done: 0, ongoing: 0, remaining: 0, percent: 0, categories: [] };
  if (!dataset) return out;

  const cats = new Map(dataset.categories.map((c) => [
    c.id, { id: c.id, label: c.label, total: 0, done: 0, ongoing: 0, remaining: 0, percent: 0, ongoingPercent: 0 },
  ]));

  for (const u of dataset.upgrades) {
    const status = statusOf(progress, u.id, derived);
    const c = cats.get(u.category);
    out.total++; c.total++;
    if (status === STATUS.DONE) { out.done++; c.done++; }
    else if (status === STATUS.ONGOING) { out.ongoing++; c.ongoing++; }
  }

  out.remaining = out.total - out.done - out.ongoing;
  out.percent = pct(out.done, out.total);
  out.categories = [...cats.values()].map((c) => ({
    ...c,
    remaining: c.total - c.done - c.ongoing,
    percent: pct(c.done, c.total),
    ongoingPercent: pct(c.ongoing, c.total),
  }));
  return out;
}

/** Most recently completed upgrades, newest first. */
export function recentlyCompleted(dataset, progress, limit = 6) {
  if (!dataset) return [];
  const labels = new Map(dataset.categories.map((c) => [c.id, c.label]));
  return dataset.upgrades
    .filter((u) => progress[u.id]?.status === STATUS.DONE)
    .map((u) => ({ ...u, categoryLabel: labels.get(u.category), completedAt: progress[u.id].completedAt ?? 0 }))
    .sort((a, b) => b.completedAt - a.completedAt)
    .slice(0, limit);
}

const ORDER = { [STATUS.ONGOING]: 0, [STATUS.TODO]: 1, [STATUS.DONE]: 2 };

/** Search for the quick-update list: ongoing first, then to do, then done. Stable within groups. */
export function searchUpgrades(dataset, progress, query = '', limit = 8, derived = NONE) {
  if (!dataset) return { items: [], total: 0 };
  const labels = new Map(dataset.categories.map((c) => [c.id, c.label]));
  const q = query.trim().toLowerCase();

  const matches = dataset.upgrades
    .map((u, index) => ({
      ...u, index, categoryLabel: labels.get(u.category),
      status: statusOf(progress, u.id, derived), fromVillage: derived.has(u.id),
    }))
    .filter((u) => !q || u.name.toLowerCase().includes(q) || u.categoryLabel.toLowerCase().includes(q))
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.index - b.index);

  return { items: matches.slice(0, limit), total: matches.length };
}
