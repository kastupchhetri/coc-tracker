// Upgrade catalog: groups a dataset for the Upgrades page. Pure functions (no DOM, no storage).
//
//   buildCatalog(dataset, itemTypes)  -> static structure, built once per dataset
//   viewCatalog(catalog, state, filters) -> what to show now (statuses, filters, village info)
//
// Grouping: Type (building, trap, troop, …, in the order of data/townhalls.json)
//             -> Item (one building/troop/hero…, may have several copies)
//               -> Step (one upgrade: "reach level N", optionally for copy number `instance`).
// An upgrade's type is its own `type`, else the type of its `item` (maxLevels), else "other".
// Nothing here knows any game data; names, levels and max levels all come from the dataset.

import { STATUS } from '../config/app.js';
import { statusOf } from './progress.js';

const NONE = new Set();
export const OTHER = 'other';

export function tally(steps) {
  const t = { total: steps.length, done: 0, ongoing: 0, remaining: 0, percent: 0 };
  for (const s of steps) {
    if (s.status === STATUS.DONE) t.done++;
    else if (s.status === STATUS.ONGOING) t.ongoing++;
  }
  t.remaining = t.total - t.done - t.ongoing;
  t.percent = t.total ? (t.done / t.total) * 100 : 0;
  return t;
}

export function buildCatalog(dataset, itemTypes) {
  const meta = new Map((dataset.maxLevels ?? []).map((m) => [m.id, m]));
  const catLabel = new Map(dataset.categories.map((c) => [c.id, c.label]));
  const items = new Map();
  let unlinked = 0;

  dataset.upgrades.forEach((u, index) => {
    const m = u.item ? meta.get(u.item) : null;
    const type = u.type ?? m?.type ?? OTHER;
    const key = u.item ? `${type}:${u.item}` : `u:${u.id}`;
    if (!u.item) unlinked++;

    let it = items.get(key);
    if (!it) {
      it = {
        key, id: u.item ?? null, type, name: m?.name ?? u.name, maxLevel: m?.maxLevel ?? null, steps: [], copies: 1,
        unlockTH: m?.unlockTH ?? null, copiesAvailable: m?.copies ?? null,
      };
      items.set(key, it);
    }
    const instance = Number.isInteger(u.instance) && u.instance > 0 ? u.instance : 1;
    it.copies = Math.max(it.copies, instance);
    it.steps.push({
      id: u.id, name: u.name, level: u.level ?? null, instance, index,
      cost: u.cost ?? null, duration: u.duration ?? null, unlockTH: u.unlockTH ?? null, source: u.source ?? null,
      queue: u.queue ?? null,
      category: u.category, categoryLabel: catLabel.get(u.category) ?? u.category,
    });
  });
  for (const it of items.values()) {
    it.steps.sort((a, b) => a.instance - b.instance || (a.level ?? 0) - (b.level ?? 0) || a.index - b.index);
  }

  const groups = [...itemTypes.map((t) => ({ type: t.id, label: t.label })), { type: OTHER, label: 'Other' }]
    .map((g) => ({ ...g, items: [] }));
  const byType = new Map(groups.map((g) => [g.type, g]));
  for (const it of items.values()) (byType.get(it.type) ?? byType.get(OTHER)).items.push(it);

  return {
    groups: groups.filter((g) => g.type !== OTHER || g.items.length),
    unlinked,
    totalSteps: dataset.upgrades.length,
  };
}

/**
 * state:   { progress, derived (Set of ids done via village), owned (Map "type:id" -> levels[]) }
 * filters: { query, type, category, status }  (empty = no filter)
 * Group/item stats always cover ALL steps so progress never changes when you filter.
 */
export function viewCatalog(catalog, { progress, derived = NONE, owned = new Map() }, filters = {}) {
  const q = (filters.query ?? '').trim().toLowerCase();
  const { type: wantType, category: wantCat, status: wantStatus } = filters;
  const filtersActive = !!(q || wantType || wantCat || wantStatus);
  let shownSteps = 0;

  const groups = catalog.groups.map((g) => {
    const all = [];
    const items = [];
    for (const it of g.items) {
      const steps = it.steps.map((s) => ({ ...s, status: statusOf(progress, s.id, derived), fromVillage: derived.has(s.id) }));
      all.push(...steps);
      if (wantType && wantType !== g.type) continue;

      const nameHit = q && it.name.toLowerCase().includes(q);
      const shown = steps.filter((s) =>
        (!wantCat || s.category === wantCat)
        && (!wantStatus || s.status === wantStatus)
        && (!q || nameHit || s.name.toLowerCase().includes(q) || String(s.categoryLabel).toLowerCase().includes(q)));
      if (!shown.length) continue;

      shownSteps += shown.length;
      items.push({ ...it, steps: shown, stats: tally(steps), owned: it.id ? owned.get(`${it.type}:${it.id}`) ?? null : null });
    }
    return { type: g.type, label: g.label, stats: tally(all), items };
  });

  return { groups, shownSteps, totalSteps: catalog.totalSteps, filtersActive };
}

/** Types that exist in the registry but have no upgrades in this dataset (shown as missing data). */
export const emptyTypes = (catalog) => catalog.groups.filter((g) => g.type !== OTHER && g.items.length === 0);
