// Dataset validation + normalisation. Pure functions (no DOM, no storage).
//
// Dataset format (see data/README.md):
//   {
//     "schemaVersion": 1,
//     "townHall": 19,
//     "name": "optional", "source": "optional: where the data came from",
//     "categories": [ { "id": "defenses", "label": "Defenses" } ],           // optional
//     "maxLevels":  [ { "id": "x", "name": "…", "type": "building", "maxLevel": 18 } ],  // optional
//     "upgrades":   [ { "id": "unique", "name": "…", "category": "defenses",
//                       "item": "x", "level": 5, "instance": 1, "type": "building",
//                       "cost": { "resource": "…", "amount": 0 }, "duration": 0 /* seconds */,
//                       "unlockTH": 1, "source": "source-id" } ],
//     "sources":    [ { "id": "source-id", "name": "…", "url": "https://…", "retrievedAt": "YYYY-MM-DD" } ],
//     "verifiedAt": "YYYY-MM-DD"
//   }
// maxLevels entries may also carry "unlockTH" (first Town Hall that has the item) and "copies"
// (how many exist at this Town Hall). Every one of these extra fields is OPTIONAL: when a value is
// not known it is simply left out and the UI says "Not available". Nothing is ever defaulted.
// Max levels are DATA (per Town Hall), never constants in code. If an upgrade names an
// `item` and a `level`, the level may not exceed that item's maxLevel.
// Extra fields on upgrades (cost, duration, …) are preserved for future features.

const MAX_ERRORS = 20;

export function titleCase(id) {
  return String(id).replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

const isNonEmptyString = (v) => typeof v === 'string' && v.trim().length > 0;
export const isIsoDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const isCount = (v) => Number.isInteger(v) && v >= 1 && v <= 999;
const isHttp = (v) => { try { return /^https?:$/.test(new URL(v).protocol); } catch { return false; } };

/**
 * registry: { has(n), levels } from data/townhalls.json  (required for real use)
 * expectedTH: reject if the dataset is for a different Town Hall
 */
export function validateDataset(input, { registry, expectedTH } = {}) {
  const errors = [];
  const err = (m) => { if (errors.length < MAX_ERRORS) errors.push(m); };

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: ['Dataset must be a JSON object.'] };
  }

  const th = input.townHall;
  if (!Number.isInteger(th) || (registry && !registry.has(th))) {
    err(`"townHall" must be one of the known Town Halls${registry ? ` (${registry.levels.join(', ')})` : ''}. Add new ones to data/townhalls.json.`);
  } else if (expectedTH != null && th !== expectedTH) {
    err(`"townHall" is ${th} but this file is for Town Hall ${expectedTH}.`);
  }

  if (!Array.isArray(input.upgrades)) {
    err('"upgrades" must be an array.');
    return { ok: false, errors };
  }


  // Categories: declared, or derived from the upgrades.
  const categories = [];
  const declared = input.categories != null;
  if (declared) {
    if (!Array.isArray(input.categories)) {
      err('"categories" must be an array when present.');
    } else {
      const seen = new Set();
      input.categories.forEach((c, i) => {
        if (!c || !isNonEmptyString(c.id)) return err(`categories[${i}] needs a non-empty "id".`);
        if (seen.has(c.id)) return err(`Duplicate category id "${c.id}".`);
        seen.add(c.id);
        categories.push({ id: c.id, label: isNonEmptyString(c.label) ? c.label : titleCase(c.id) });
      });
    }
  }
  const catIds = new Set(categories.map((c) => c.id));

  // Provenance: where the numbers came from and when they were last checked.
  const sources = [];
  const sourceIds = new Set();
  if (input.sources != null) {
    if (!Array.isArray(input.sources)) {
      err('"sources" must be an array when present.');
    } else {
      input.sources.forEach((x, i) => {
        const where = `sources[${i}]`;
        if (!x || !isNonEmptyString(x.id)) return err(`${where} needs a non-empty "id".`);
        if (sourceIds.has(x.id)) return err(`${where}: duplicate id "${x.id}".`);
        if (!isNonEmptyString(x.name)) return err(`${where} ("${x.id}") needs a "name".`);
        if (x.url != null && !isHttp(x.url)) return err(`${where} ("${x.id}") "url" must be an http(s) address.`);
        if (x.retrievedAt != null && !isIsoDate(x.retrievedAt)) return err(`${where} ("${x.id}") "retrievedAt" must be a date like 2026-12-17.`);
        sourceIds.add(x.id);
        sources.push({ id: x.id, name: x.name.trim(), url: x.url ?? null, retrievedAt: x.retrievedAt ?? null });
      });
    }
  }
  if (input.verifiedAt != null && !isIsoDate(input.verifiedAt)) err('"verifiedAt" must be a date like 2026-12-17.');

  // Max levels per item (buildings, troops, spells, heroes, pets, equipment, …).
  const typeIds = registry?.itemTypes?.length ? new Set(registry.itemTypes.map((t) => t.id)) : null;
  const maxLevels = [];
  const maxById = new Map();
  const typeOfItem = new Map();
  if (input.maxLevels != null) {
    if (!Array.isArray(input.maxLevels)) {
      err('"maxLevels" must be an array when present.');
    } else {
      input.maxLevels.forEach((m, i) => {
        const where = `maxLevels[${i}]`;
        if (!m || !isNonEmptyString(m.id)) return err(`${where} needs a non-empty "id".`);
        if (maxById.has(m.id)) return err(`${where}: duplicate id "${m.id}".`);
        if (!isNonEmptyString(m.name)) return err(`${where} ("${m.id}") needs a "name".`);
        if (!isNonEmptyString(m.type)) return err(`${where} ("${m.id}") needs a "type".`);
        if (typeIds && !typeIds.has(m.type)) return err(`${where} ("${m.id}") has unknown type "${m.type}". Known: ${[...typeIds].join(', ')}.`);
        if (!Number.isInteger(m.maxLevel) || m.maxLevel < 1) return err(`${where} ("${m.id}") needs an integer "maxLevel" of 1 or more.`);
        if (m.unlockTH != null && (!Number.isInteger(m.unlockTH) || (registry && !registry.has(m.unlockTH)) || m.unlockTH > th)) return err(`${where} ("${m.id}") "unlockTH" must be a known Town Hall no higher than ${th}.`);
        if (m.copies != null && !isCount(m.copies)) return err(`${where} ("${m.id}") "copies" must be a whole number of 1 or more.`);
        maxById.set(m.id, m.maxLevel);
        typeOfItem.set(m.id, m.type);
        maxLevels.push({ ...m });
      });
    }
  }

  const ids = new Set();
  const upgrades = [];
  input.upgrades.forEach((u, i) => {
    const where = `upgrades[${i}]`;
    if (!u || typeof u !== 'object') return err(`${where} must be an object.`);
    if (!isNonEmptyString(u.id)) return err(`${where} needs a non-empty "id".`);
    if (ids.has(u.id)) return err(`${where}: duplicate id "${u.id}".`);
    if (!isNonEmptyString(u.name)) return err(`${where} ("${u.id}") needs a non-empty "name".`);
    if (!isNonEmptyString(u.category)) return err(`${where} ("${u.id}") needs a "category".`);
    if (declared && !catIds.has(u.category)) return err(`${where} ("${u.id}") uses undeclared category "${u.category}".`);
    if (u.level != null && (!Number.isInteger(u.level) || u.level < 1)) return err(`${where} ("${u.id}") "level" must be a positive integer.`);
    if (u.type != null) {
      if (!isNonEmptyString(u.type) || (typeIds && !typeIds.has(u.type))) return err(`${where} ("${u.id}") has unknown type "${u.type}".${typeIds ? ` Known: ${[...typeIds].join(', ')}.` : ''}`);
      if (u.item != null && typeOfItem.has(u.item) && typeOfItem.get(u.item) !== u.type) return err(`${where} ("${u.id}") type "${u.type}" disagrees with item "${u.item}" (${typeOfItem.get(u.item)}).`);
    }
    if (u.cost != null) {
      const c = u.cost;
      if (!c || typeof c !== 'object' || !isNonEmptyString(c.resource) || !Number.isInteger(c.amount) || c.amount < 0) return err(`${where} ("${u.id}") "cost" must be { "resource": "…", "amount": whole number }.`);
    }
    if (u.duration != null && (!Number.isInteger(u.duration) || u.duration < 0)) return err(`${where} ("${u.id}") "duration" must be a whole number of seconds.`);
    if (u.queue != null && !['builder', 'laboratory', 'pet'].includes(u.queue)) return err(`${where} ("${u.id}") "queue" must be builder, laboratory or pet.`);
    if (u.unlockTH != null && (!Number.isInteger(u.unlockTH) || (registry && !registry.has(u.unlockTH)) || u.unlockTH > th)) return err(`${where} ("${u.id}") "unlockTH" must be a known Town Hall no higher than ${th}.`);
    if (u.source != null && !sourceIds.has(u.source)) return err(`${where} ("${u.id}") cites unknown source "${u.source}" (declare it in "sources").`);
    if (u.instance != null && (!Number.isInteger(u.instance) || u.instance < 1)) return err(`${where} ("${u.id}") "instance" must be a positive integer.`);
    if (u.item != null) {
      if (!maxById.has(u.item)) return err(`${where} ("${u.id}") references unknown item "${u.item}" (declare it in "maxLevels").`);
      if (u.level != null && u.level > maxById.get(u.item)) {
        return err(`${where} ("${u.id}") level ${u.level} exceeds the max level ${maxById.get(u.item)} of "${u.item}" at Town Hall ${th}.`);
      }
    }
    ids.add(u.id);
    upgrades.push({ ...u });
  });

  if (errors.length) return { ok: false, errors };

  if (!declared) {
    const seen = new Set();
    for (const u of upgrades) {
      if (!seen.has(u.category)) { seen.add(u.category); categories.push({ id: u.category, label: titleCase(u.category) }); }
    }
  }

  return {
    ok: true,
    errors: [],
    dataset: {
      schemaVersion: input.schemaVersion ?? 1,
      townHall: th,
      name: isNonEmptyString(input.name) ? input.name : null,
      source: isNonEmptyString(input.source) ? input.source : null,
      categories,
      maxLevels,
      upgrades,
      sources,
      verifiedAt: input.verifiedAt ?? null,
    },
  };
}
