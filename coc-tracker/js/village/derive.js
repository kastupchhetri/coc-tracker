// Connects a village to upgrade datasets. Pure functions.
//
// A dataset upgrade may name an `item` (a maxLevels id) and a target `level`.
// With a village loaded for the same Town Hall, that upgrade counts as DONE when the
// village has the item at that level or higher. `instance` (optional, default 1) selects
// which copy: instance 2 means "the second-highest copy has reached this level", so five
// copies of one building can be tracked as five upgrades.

import { SECTIONS } from './model.js';

const NONE = new Set();

/** Map "type:id" -> max level for range-checking imports. null when the dataset has none. */
export function maxLevelIndex(dataset) {
  if (!dataset?.maxLevels?.length) return null;
  return new Map(dataset.maxLevels.map((m) => [`${m.type}:${m.id}`, m.maxLevel]));
}

/** Map "type:id" -> levels[] (one per copy, highest first) for everything in the village. */
export function villageIndex(village) {
  const owned = new Map();
  if (!village) return owned;
  for (const s of SECTIONS) {
    for (const e of village.sections[s.key] ?? []) owned.set(`${s.type}:${e.id}`, e.levels);
  }
  return owned;
}

export function villageDoneIds(dataset, village) {
  if (!dataset || !village || village.townHall !== dataset.townHall) return NONE;

  const typeById = new Map((dataset.maxLevels ?? []).map((m) => [m.id, m.type]));
  const owned = villageIndex(village);

  const done = new Set();
  for (const u of dataset.upgrades) {
    if (!u.item || !u.level) continue;
    const levels = owned.get(`${typeById.get(u.item)}:${u.item}`);
    const n = Number.isInteger(u.instance) && u.instance > 0 ? u.instance : 1;
    if (levels && (levels[n - 1] ?? 0) >= u.level) done.add(u.id);
  }
  return done;
}
