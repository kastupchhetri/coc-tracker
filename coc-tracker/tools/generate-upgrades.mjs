// Generate Town Hall 1-19 upgrade datasets from the bundled Goblins Farm JSON export.
// Usage: node tools/generate-upgrades.mjs [source-data-directory]
// Default source: data/source/goblinsfarm
//
// Unknown values stay absent. This generator reads level records directly; it does not
// estimate costs, durations, unlocks, or maximum levels. Hero equipment is intentionally
// excluded. Siege machines are identified by their "Trained in: Workshop" source fact.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateDataset } from '../js/data/schema.js';

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(here, '..');
const sourceRoot = resolve(process.argv[2] ?? resolve(projectRoot, 'data/source/goblinsfarm'));
const outputRoot = resolve(projectRoot, 'data/upgrades');
const readJson = (name) => JSON.parse(readFileSync(resolve(sourceRoot, name), 'utf8'));
const registry = readJsonFromProject('data/townhalls.json');

function readJsonFromProject(path) {
  return JSON.parse(readFileSync(resolve(projectRoot, path), 'utf8'));
}

const townHallLevels = registry.townHalls.map((x) => x.level).sort((a, b) => a - b);
const typeIds = new Set(registry.itemTypes.map((x) => x.id));
const categories = [
  { id: 'building', label: 'Buildings' },
  { id: 'trap', label: 'Traps' },
  { id: 'troop', label: 'Troops' },
  { id: 'spell', label: 'Spells' },
  { id: 'hero', label: 'Heroes' },
  { id: 'pet', label: 'Pets' },
  { id: 'siege', label: 'Siege Machines' },
];

function parseTH(value) {
  if (Number.isInteger(value) && value > 0) return value;
  if (typeof value !== 'string') return null;
  const m = value.match(/(?:town\s*hall|th)\s*(\d+)/i);
  return m ? Number(m[1]) : null;
}

function factsUnlockTH(facts = {}) {
  return parseTH(facts['Unlocked at']) ?? parseTH(facts['Town Hall']);
}

function levelTable(entry) {
  return (entry.tables ?? []).find((t) =>
    Array.isArray(t.records) && t.records.some((r) => Number.isInteger(r.level)));
}

function copyTable(entry) {
  return (entry.tables ?? []).find((t) =>
    Array.isArray(t.records) &&
    t.records.some((r) => r.available != null && parseTH(r.town_hall) != null));
}

function copyCountAt(entry, th) {
  const table = copyTable(entry);
  if (!table) return null;
  const rows = table.records
    .map((r) => ({ th: parseTH(r.town_hall), count: r.available }))
    .filter((r) => r.th != null && Number.isInteger(r.count) && r.count >= 0 && r.th <= th)
    .sort((a, b) => a.th - b.th);
  return rows.length ? rows.at(-1).count : null;
}

function costFrom(record) {
  for (const key of ['build_cost', 'research_cost', 'upgrade_cost']) {
    const c = record[key];
    if (c && Number.isInteger(c.amount) && c.amount >= 0 &&
        typeof c.resource === 'string' && c.resource.trim()) {
      return { resource: c.resource, amount: c.amount };
    }
  }
  return null;
}

function durationFrom(record) {
  for (const key of ['build_time_seconds', 'research_time_seconds', 'upgrade_time_seconds']) {
    const n = record[key];
    if (Number.isInteger(n) && n >= 0) return n;
  }
  return null;
}

function getItemType(collection, entry) {
  if (collection === 'buildings') return 'building';
  if (collection === 'traps') return 'trap';
  if (collection === 'spells') return 'spell';
  if (collection === 'heroes') return 'hero';
  if (collection === 'pets') return 'pet';
  if (collection === 'troops') {
    return entry.facts?.['Trained in'] === 'Workshop' ? 'siege' : 'troop';
  }
  return null;
}

function queueFor(type) {
  if (type === 'building' || type === 'trap' || type === 'hero') return 'builder';
  if (type === 'pet') return 'pet';
  if (type === 'troop' || type === 'spell' || type === 'siege') return 'laboratory';
  return null;
}

const sourceCollections = ['buildings', 'traps', 'troops', 'spells', 'heroes', 'pets'];
const sourceInfo = new Map();
const items = [];

for (const collection of sourceCollections) {
  const data = readJson(`${collection}.json`);
  const sourceId = `goblinsfarm-${collection}`;
  sourceInfo.set(sourceId, {
    id: sourceId,
    name: `Goblins Farm — ${collection}`,
    url: data.wiki ?? `https://goblinsfarm.com/wiki/${collection}/`,
    ...(data.read_on ? { retrievedAt: data.read_on } : {}),
  });

  for (const entry of data.entries ?? []) {
    // Town Hall is generated from its cumulative upgrade-cost series below.
    if (collection === 'buildings' && entry.slug === 'town-hall') continue;
    const type = getItemType(collection, entry);
    if (!type || !typeIds.has(type)) continue;
    const table = levelTable(entry);
    if (!table) continue;

    const records = table.records
      .filter((r) => Number.isInteger(r.level) && r.level >= 1)
      .slice()
      .sort((a, b) => a.level - b.level);

    if (!records.length) continue;
    const factsUnlock = factsUnlockTH(entry.facts);
    const firstRecordTH = parseTH(records[0].town_hall);
    const unlockTH = factsUnlock ?? firstRecordTH;
    if (!Number.isInteger(unlockTH) || !townHallLevels.includes(unlockTH)) continue;

    const byLevel = new Map(records.map((r) => [r.level, r]));
    const maxRecordLevel = Math.max(...records.map((r) => r.level));
    const levelRequirements = new Map();
    for (let level = 1; level <= maxRecordLevel; level++) {
      const record = byLevel.get(level);
      if (!record) break;
      const recordTH = parseTH(record.town_hall);
      // Level 1's row can contain a placeholder TH (notably traps); the item's
      // explicit unlock fact is authoritative for availability of the item itself.
      const requiredTH = level === 1 ? unlockTH : (recordTH ?? null);
      if (!Number.isInteger(requiredTH) || !townHallLevels.includes(requiredTH)) break;
      levelRequirements.set(level, Math.max(unlockTH, requiredTH));
    }
    if (!levelRequirements.has(1)) continue;

    items.push({
      name: entry.name,
      slug: entry.slug,
      url: entry.url,
      type,
      collection,
      source: `goblinsfarm-${collection}`,
      records: byLevel,
      levelRequirements,
      unlockTH,
      copyCounts: type === 'building' || type === 'trap'
        ? townHallLevels.map((th) => copyCountAt(entry, th))
        : null,
    });
  }
}

// Town Hall itself is absent from buildings.json. Its per-level costs are supplied as
// cumulative totals in upgrade_costs.json. Consecutive TH totals differ by one TH upgrade.
const upgradeCosts = readJson('upgrade_costs.json');
const townHallCostItem = (upgradeCosts.items ?? []).find((x) =>
  x.group === 'townhall' && x.name === 'Town Hall');
if (townHallCostItem) {
  sourceInfo.set('goblinsfarm-upgrade-costs', {
    id: 'goblinsfarm-upgrade-costs',
    name: 'Goblins Farm — upgrade cost calculator data',
    url: upgradeCosts.calculator ?? 'https://goblinsfarm.com/tools/upgrade-calculator/',
  });
  const rows = townHallCostItem.cumulative_by_town_hall ?? [];
  const resources = ['Gold', 'Elixir', 'Dark Elixir'];
  const records = new Map([[1, { level: 1, town_hall: 1 }]]);
  for (let level = 2; level <= Math.min(rows.length, 19); level++) {
    const current = rows[level - 1];
    const previous = rows[level - 2] ?? [0, 0, 0, 0];
    if (!Array.isArray(current) || !Array.isArray(previous) ||
        current.length < 4 || previous.length < 4) continue;
    const delta = current.map((n, i) => n - previous[i]);
    if (delta.some((n) => !Number.isInteger(n) || n < 0)) continue;
    const positiveResources = resources
      .map((resource, i) => ({ resource, amount: delta[i] }))
      .filter((x) => x.amount > 0);
    const rec = { level, town_hall: level };
    if (positiveResources.length === 1) rec.build_cost = positiveResources[0];
    if (delta[3] >= 0) rec.build_time_seconds = delta[3];
    records.set(level, rec);
  }
  items.push({
    name: 'Town Hall',
    slug: 'town-hall',
    url: townHallCostItem.url,
    type: 'building',
    collection: 'upgrade_costs',
    source: 'goblinsfarm-upgrade-costs',
    records,
    levelRequirements: new Map([[1, 1], ...[...records.keys()].map((level) => [level, level])]),
    unlockTH: 1,
    copyCounts: townHallLevels.map(() => 1),
  });
}

const sources = [...sourceInfo.values()];
const generated = [];
const summary = [];

for (const th of townHallLevels) {
  const maxLevels = [];
  const upgrades = [];

  for (const item of items) {
    let maxLevel = 0;
    for (let level = 1; level <= item.records.size; level++) {
      const requiredTH = item.levelRequirements.get(level);
      if (!requiredTH || requiredTH > th) break;
      maxLevel = level;
    }
    if (!maxLevel) continue;

    const copies = item.copyCounts?.[townHallLevels.indexOf(th)] ?? null;
    if (copies === 0) continue; // the source explicitly says no copies can be placed yet
    const meta = {
      id: item.slug,
      name: item.name,
      type: item.type,
      maxLevel,
      unlockTH: item.unlockTH,
      ...(Number.isInteger(copies) && copies > 0 && copies <= 999 ? { copies } : {}),
    };
    maxLevels.push(meta);

    const instanceCount = Number.isInteger(copies) && copies > 0 && copies <= 999
      ? copies
      : 1;
    for (let instance = 1; instance <= instanceCount; instance++) {
      for (let level = 2; level <= maxLevel; level++) {
        const record = item.records.get(level);
        if (!record) continue;
        const upgrade = {
          id: `${item.type}-${item.slug}${meta.copies != null ? `-copy-${instance}` : ''}-level-${level}`,
          name: item.name,
          category: item.type,
          type: item.type,
          item: item.slug,
          level,
          queue: queueFor(item.type),
          unlockTH: item.levelRequirements.get(level),
          source: item.source,
          ...(meta.copies != null ? { instance } : {}),
        };
        const cost = costFrom(record);
        const duration = durationFrom(record);
        if (cost) upgrade.cost = cost;
        if (duration != null) upgrade.duration = duration;
        upgrades.push(upgrade);
      }
    }
  }

  const dataset = {
    schemaVersion: 1,
    townHall: th,
    name: `Town Hall ${th} upgrades`,
    categories,
    maxLevels,
    upgrades,
    sources,
    // verifiedAt intentionally omitted: this export has one named source and has not
    // been independently cross-checked against a second source or in-game data.
  };

  const validation = validateDataset(dataset, {
    registry: {
      has: (n) => townHallLevels.includes(n),
      levels: townHallLevels,
      itemTypes: registry.itemTypes,
    },
    expectedTH: th,
  });
  if (!validation.ok) {
    throw new Error(`TH${th} validation failed:\n${validation.errors.join('\n')}`);
  }
  generated.push({ th, dataset: validation.dataset });
  summary.push({
    townHall: th,
    items: maxLevels.length,
    upgrades: upgrades.length,
    withCost: upgrades.filter((u) => u.cost != null).length,
    withDuration: upgrades.filter((u) => u.duration != null).length,
  });
}

// Validate everything before replacing any existing generated file.
mkdirSync(outputRoot, { recursive: true });
for (const { th, dataset } of generated) {
  writeFileSync(resolve(outputRoot, `th${th}.json`), `${JSON.stringify(dataset, null, 2)}\n`);
}

console.log(`Generated ${generated.length} Town Hall datasets from ${sourceRoot}`);
for (const row of summary) {
  console.log(`TH${String(row.townHall).padEnd(2)} ${String(row.items).padStart(3)} items · ${String(row.upgrades).padStart(5)} steps · cost ${row.withCost} · time ${row.withDuration}`);
}
console.log('Excluded by design: hero equipment, guardians, squads, Builder Base and Clan Capital datasets.');
console.log('No verifiedAt date was written; the source export has not been independently cross-checked.');
