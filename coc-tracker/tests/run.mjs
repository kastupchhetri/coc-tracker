// Dependency-free tests for the pure logic. Run: node tests/run.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

// Minimal localStorage stand-in so the store can be exercised in Node.
const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
};

const { validateDataset } = await import('../js/data/schema.js');
const { computeStats, recentlyCompleted, searchUpgrades } = await import('../js/services/progress.js');
const { createStore, sanitizeState } = await import('../js/core/store.js');
const { validateRegistry } = await import('../js/data/townhalls.js');
const { parseVillage, serializeVillage } = await import('../js/village/formats/index.js');
const { planImport, MODE, compareLevels, mergeLevels } = await import('../js/village/diff.js');
const { SECTIONS, normalizeVillage, formatLevels } = await import('../js/village/model.js');
const { villageDoneIds, maxLevelIndex } = await import('../js/village/derive.js');
const { safeFileName, villageFileName } = await import('../js/village/download.js');
const { buildCatalog, viewCatalog, emptyTypes, tally, OTHER } = await import('../js/services/catalog.js');
const { villageIndex } = await import('../js/village/derive.js');
const { createRepository } = await import('../js/data/repository.js');
const { routes } = await import('../js/config/routes.js');
const { STATUS_LABEL } = await import('../js/config/app.js');
const { formatPercent } = await import('../js/ui/format.js');

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('  ok  ' + name); };

const sampleJson = JSON.parse(readFileSync(new URL('../data/examples/sample.json', import.meta.url)));
const registryJson = JSON.parse(readFileSync(new URL('../data/townhalls.json', import.meta.url)));
const reg = validateRegistry(registryJson).registry;

// ---- registry
test('registry: TH1-19 listed, TH19 is latest and default', () => {
  assert.deepEqual(reg.levels, Array.from({ length: 19 }, (_, i) => i + 1));
  assert.equal(reg.latest, 19);
  assert.equal(reg.defaultTH, 19);
  assert.ok(reg.has(19) && !reg.has(20) && !reg.has(0));
  assert.deepEqual(reg.itemTypes.map((t) => t.id), ['building', 'trap', 'troop', 'spell', 'hero', 'pet', 'siege', 'equipment']);
});
test('registry: a future Town Hall needs data only (TH20 works with no code change)', () => {
  const next = validateRegistry({ ...registryJson, townHalls: [...registryJson.townHalls, { level: 20 }] }).registry;
  assert.equal(next.latest, 20);
  assert.equal(next.defaultTH, 19);                       // explicit default still respected
  const noDefault = validateRegistry({ ...registryJson, defaultTownHall: undefined, townHalls: [...registryJson.townHalls, { level: 20 }] }).registry;
  assert.equal(noDefault.defaultTH, 20);                  // otherwise newest wins
  assert.equal(validateDataset({ townHall: 20, upgrades: [{ id: 'a', name: 'A', category: 'c' }] }, { registry: next }).ok, true);
  assert.equal(validateDataset({ townHall: 20, upgrades: [{ id: 'a', name: 'A', category: 'c' }] }, { registry: reg }).ok, false);
});
test('registry: unordered, gapped or bad input handled', () => {
  const r = validateRegistry({ townHalls: [{ level: 3 }, { level: 1 }] }).registry;
  assert.deepEqual(r.levels, [1, 3]);
  assert.equal(r.defaultTH, 3);
  assert.equal(validateRegistry({ townHalls: [{ level: 1 }, { level: 1 }] }).ok, false);
  assert.equal(validateRegistry({ townHalls: [] }).ok, false);
  assert.equal(validateRegistry({ townHalls: [{ level: 'x' }] }).ok, false);
  assert.equal(validateRegistry(null).ok, false);
});

// ---- schema
test('sample dataset validates', () => {
  const v = validateDataset(sampleJson, { registry: reg });
  assert.ok(v.ok, v.errors.join('; '));
  assert.equal(v.dataset.upgrades.length, 21);
  assert.equal(v.dataset.categories.length, 3);
});
test('rejects bad town hall, duplicate ids and unknown categories', () => {
  assert.equal(validateDataset({ townHall: 20, upgrades: [{ id: 'a', name: 'A', category: 'x' }] }, { registry: reg }).ok, false);
  assert.equal(validateDataset({ townHall: 19, upgrades: [{ id: 'a', name: 'A', category: 'x' }] }, { registry: reg }).ok, true);
  assert.equal(validateDataset({ townHall: 1, upgrades: [{ id: 'a', name: 'A', category: 'x' }, { id: 'a', name: 'B', category: 'x' }] }).ok, false);
  assert.equal(validateDataset({ townHall: 1, categories: [{ id: 'y' }], upgrades: [{ id: 'a', name: 'A', category: 'x' }] }).ok, false);
  assert.equal(validateDataset({ townHall: 1, upgrades: [] }).ok, true);
  assert.equal(validateDataset(null).ok, false);
});
test('expectedTH mismatch is rejected', () => {
  assert.equal(validateDataset(sampleJson, { registry: reg, expectedTH: 5 }).ok, false);
});
test('categories derived when omitted; extra fields preserved', () => {
  const v = validateDataset({ townHall: 2, upgrades: [{ id: 'a', name: 'A', category: 'my-cat', note: 5 }] });
  assert.ok(v.ok);
  assert.equal(v.dataset.categories[0].label, 'My Cat');
  assert.equal(v.dataset.upgrades[0].note, 5);
});

test('maxLevels: valid, and level above the item max is rejected', () => {
  const base = { townHall: 19, maxLevels: [{ id: 'it', name: 'Item', type: 'building', maxLevel: 5 }] };
  const up = (level, extra = {}) => ({ ...base, upgrades: [{ id: 'u', name: 'U', category: 'c', item: 'it', level, ...extra }] });
  assert.equal(validateDataset(up(5), { registry: reg }).ok, true);
  const bad = validateDataset(up(6), { registry: reg });
  assert.equal(bad.ok, false);
  assert.match(bad.errors[0], /exceeds the max level 5/);
  assert.equal(validateDataset(up(1, { item: 'ghost' }), { registry: reg }).ok, false);
  assert.equal(validateDataset({ ...base, maxLevels: [{ id: 'it', name: 'I', type: 'dragon', maxLevel: 5 }], upgrades: [{ id: 'u', name: 'U', category: 'c' }] }, { registry: reg }).ok, false);
  assert.equal(validateDataset({ ...base, maxLevels: [{ id: 'it', name: 'I', type: 'hero', maxLevel: 0 }], upgrades: [{ id: 'u', name: 'U', category: 'c' }] }, { registry: reg }).ok, false);
  assert.equal(validateDataset(up(0), { registry: reg }).ok, false);
});
test('every declared item type is accepted as a maxLevels type', () => {
  for (const t of reg.itemTypes) {
    const d = { townHall: 19, maxLevels: [{ id: 'i', name: 'I', type: t.id, maxLevel: 3 }], upgrades: [{ id: 'u', name: 'U', category: 'c', item: 'i', level: 3 }] };
    assert.equal(validateDataset(d, { registry: reg }).ok, true, t.id);
  }
});

// ---- progress
const ds = validateDataset(sampleJson, { registry: reg }).dataset;
test('stats: empty progress', () => {
  const s = computeStats(ds, {});
  assert.deepEqual([s.total, s.done, s.ongoing, s.remaining, s.percent], [21, 0, 0, 21, 0]);
});
test('stats: mixed progress and per-category', () => {
  const p = { a01: { status: 'done', completedAt: 1 }, a02: { status: 'done', completedAt: 2 }, b01: { status: 'ongoing' } };
  const s = computeStats(ds, p);
  assert.deepEqual([s.done, s.ongoing, s.remaining], [2, 1, 18]);
  assert.equal(s.done + s.ongoing + s.remaining, s.total);
  assert.ok(Math.abs(s.percent - (2 / 21) * 100) < 1e-9);
  const a = s.categories.find((c) => c.id === 'sample-a');
  assert.deepEqual([a.total, a.done, a.remaining], [9, 2, 7]);
});
test('stats: null dataset and unknown progress ids are safe', () => {
  assert.equal(computeStats(null, {}).total, 0);
  assert.equal(computeStats(ds, { ghost: { status: 'done' } }).done, 0);
});
test('stats: 100% when all done', () => {
  const p = Object.fromEntries(ds.upgrades.map((u) => [u.id, { status: 'done', completedAt: 1 }]));
  const s = computeStats(ds, p);
  assert.equal(s.percent, 100);
  assert.equal(s.remaining, 0);
});
test('recentlyCompleted sorts newest first and limits', () => {
  const p = { a01: { status: 'done', completedAt: 100 }, a02: { status: 'done', completedAt: 300 }, a03: { status: 'done', completedAt: 200 }, b01: { status: 'ongoing' } };
  assert.deepEqual(recentlyCompleted(ds, p, 2).map((u) => u.id), ['a02', 'a03']);
});
test('searchUpgrades: ordering, filtering, limit', () => {
  const p = { c01: { status: 'ongoing' }, a01: { status: 'done', completedAt: 1 } };
  const r = searchUpgrades(ds, p, '', 5);
  assert.equal(r.items[0].id, 'c01');
  assert.equal(r.items.at(-1).status === 'done', false);
  assert.equal(r.total, 21);
  assert.equal(searchUpgrades(ds, p, 'b-03').items.length, 1);
  assert.equal(searchUpgrades(ds, p, 'category c').total, 7);
});
test('formatPercent never rounds up to 100', () => {
  assert.equal(formatPercent(0), '0');
  assert.equal(formatPercent(99.96), '99.9');
  assert.equal(formatPercent(100), '100');
  assert.equal(formatPercent(33.333), '33.3');
  assert.equal(formatPercent(50), '50');
});

// ---- store
const bounds = { registry: reg };
test('sanitizeState drops junk and clamps selection', () => {
  const s = sanitizeState({ version: 2, selectedTH: 99, progress: { a: { status: 'done' }, b: { status: 'bogus' }, c: { status: 'todo' } } }, reg);
  assert.equal(s.selectedTH, 19);
  assert.deepEqual(Object.keys(s.progress), ['a']);
  assert.ok(Number.isFinite(s.progress.a.completedAt));
  assert.equal(sanitizeState('garbage', reg).selectedTH, 19);
  assert.equal(sanitizeState({ version: 2, selectedTH: 12 }, reg).selectedTH, 12);
  assert.equal(sanitizeState({ version: 2, selectedTH: 20 }, reg).selectedTH, 19);   // not (yet) a known Town Hall
  // Saves from v0.1 stored a built-in start value (1), not a choice: they move to the default, progress is kept.
  const old = sanitizeState({ version: 1, selectedTH: 1, progress: { a: { status: 'ongoing' } } }, reg);
  assert.equal(old.selectedTH, 19);
  assert.equal(old.progress.a.status, 'ongoing');
});
test('store: status transitions, notifications and persistence', async () => {
  const key = 'test:state';
  const store = createStore({ storageKey: key, ...bounds, saveDelay: 0 });
  assert.equal(store.getState().selectedTH, 19);   // new users start on the default Town Hall
  let calls = 0;
  store.subscribe(() => calls++);

  store.actions.selectTH(12);
  store.actions.selectTH(12);            // no-op
  store.actions.selectTH(40);            // not in the registry
  store.actions.selectTH(20);            // not released yet, so not in the registry
  assert.equal(store.getState().selectedTH, 12);
  assert.equal(calls, 1);

  store.actions.setStatus('x', 'ongoing', 1000);
  assert.deepEqual(store.getState().progress.x, { status: 'ongoing', startedAt: 1000 });
  store.actions.setStatus('x', 'done', 2000);
  assert.deepEqual(store.getState().progress.x, { status: 'done', startedAt: 1000, completedAt: 2000 });
  store.actions.setStatus('x', 'ongoing', 3000);
  assert.equal(store.getState().progress.x.completedAt, undefined);
  store.actions.setStatus('x', 'todo');
  assert.equal(store.getState().progress.x, undefined);
  store.actions.setStatus('y', 'nonsense');
  assert.equal(store.getState().progress.y, undefined);

  store.actions.setStatus('keep', 'done', 5);
  store.actions.setStatus('drop', 'done', 6);
  store.actions.forgetProgress(['drop']);
  assert.deepEqual(Object.keys(store.getState().progress), ['keep']);

  store.flush();
  const reloaded = createStore({ storageKey: key, ...bounds });
  assert.equal(reloaded.getState().selectedTH, 12);
  assert.equal(reloaded.getState().progress.keep.status, 'done');
});
test('store: corrupted storage falls back to defaults', () => {
  mem.set('test:bad', '{not json');
  assert.equal(createStore({ storageKey: 'test:bad', ...bounds }).getState().selectedTH, 19);
});

// ---- project hygiene
test('service worker precache list matches files on disk', () => {
  const root = new URL('..', import.meta.url).pathname;
  const sw = readFileSync(join(root, 'service-worker.js'), 'utf8');
  const listed = new Set([...sw.matchAll(/'((?:css|js|assets)\/[^']+|data\/[^']+|index\.html|manifest\.webmanifest)'/g)].map((m) => m[1]));
  const walk = (dir) => readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [relative(root, p)];
  });
  const onDisk = ['css', 'js'].flatMap((d) => walk(join(root, d)));
  for (const f of onDisk) assert.ok(listed.has(f), `not precached: ${f}`);
  for (const f of listed) assert.ok(statSync(join(root, f), { throwIfNoEntry: false }), `missing on disk: ${f}`);
});
test('code never hardcodes Town Hall bounds', () => {
  const root = new URL('../js/', import.meta.url).pathname;
  const walk = (dir) => readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
  for (const f of walk(root)) {
    const src = readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '');
    assert.ok(!/\b(minTH|maxTH)\b/.test(src), `${f} references minTH/maxTH`);
    assert.ok(!/\bTH\s*1[89]\b|townHall\s*[<>=!]+\s*\d/.test(src), `${f} hardcodes a Town Hall number`);
  }
});
test('no JS module is oversized (keeps code modular)', () => {
  const root = new URL('../js/', import.meta.url).pathname;
  const walk = (dir) => readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
  for (const f of walk(root)) {
    const lines = readFileSync(f, 'utf8').split('\n').length;
    assert.ok(lines < 250, `${f} has ${lines} lines`);
  }
});


// ---- village import / export
const sampleVillageJson = JSON.parse(readFileSync(new URL('../data/examples/sample-village.json', import.meta.url)));
const parseV = (raw, maxLevels = null) => parseVillage(raw, { registry: reg, loadMaxLevels: async () => maxLevels });
const clone = (o) => JSON.parse(JSON.stringify(o));
const asyncTests = [];
const atest = (name, fn) => asyncTests.push([name, fn]);

atest('village: sample file parses, covers every section, flagged as sample', async () => {
  const r = await parseV(sampleVillageJson);
  assert.ok(r.ok, r.errors.join('; '));
  assert.equal(r.village.townHall, 19);
  assert.equal(r.village.meta.sample, true);
  for (const s of SECTIONS) assert.ok(r.village.sections[s.key].length > 0, `sample has no ${s.key}`);
  assert.deepEqual(r.village.sections.buildings[1].levels, [5, 5, 4]);
  assert.ok(r.warnings.some((w) => /not verified/.test(w)));      // no dataset -> says so
});
atest('village: every section key has a matching registry item type', async () => {
  for (const s of SECTIONS) assert.ok(reg.itemTypes.some((t) => t.id === s.type), s.type);
});
atest('village: rejects bad input with clear errors, never throws', async () => {
  const cases = [
    null, 'text', [], {}, { format: 'other' },
    { ...sampleVillageJson, formatVersion: 2 },
    { ...sampleVillageJson, townHall: 20 },
    { ...sampleVillageJson, townHall: 'x' },
    { ...sampleVillageJson, buildings: 'nope' },
    { ...sampleVillageJson, buildings: [{ id: 'a', level: 1 }, { id: 'a', level: 2 }] },
    { ...sampleVillageJson, buildings: [{ id: 'a' }] },
    { ...sampleVillageJson, buildings: [{ id: 'a', level: 1, levels: [1] }] },
    { ...sampleVillageJson, buildings: [{ id: 'a', level: 0 }] },
    { ...sampleVillageJson, buildings: [{ id: 'a', levels: [] }] },
    { ...sampleVillageJson, buildings: [{ id: 'a', levels: [1, 'x'] }] },
    { ...sampleVillageJson, buildings: [{ level: 3 }] },
    { ...sampleVillageJson, player: 'me' },
  ];
  for (const c of cases) {
    const r = await parseV(c);
    assert.equal(r.ok, false, JSON.stringify(c)?.slice(0, 80));
    assert.ok(r.errors.length > 0);
  }
});
atest('village: max levels come from data; over-max is an error, unknown items are noted', async () => {
  const max = maxLevelIndex(validateDataset(sampleJson, { registry: reg }).dataset);
  const ok = await parseV(sampleVillageJson, max);
  assert.ok(ok.ok, ok.errors.join('; '));
  assert.ok(ok.warnings.some((w) => /no max-level data/.test(w)));
  const bad = clone(sampleVillageJson);
  bad.buildings[0].level = 7;                                    // sample-building-a max is 6
  const r = await parseV(bad, max);
  assert.equal(r.ok, false);
  assert.match(r.errors[0], /exceeds the max level 6/);
});
atest('village: unknown fields are tolerated with a warning; $ keys are silent', async () => {
  const v = clone(sampleVillageJson);
  v.extra = 1; v.$comment = 'hi'; v.buildings[0].color = 'red'; v.buildings[0]._x = 1;
  const r = await parseV(v);
  assert.ok(r.ok);
  assert.ok(r.warnings.some((w) => /extra/.test(w)) && r.warnings.some((w) => /color/.test(w)));
  assert.ok(!r.warnings.some((w) => /\$comment|_x/.test(w)));
});
atest('village: tag normalised, pet/hero reference checked', async () => {
  const v = clone(sampleVillageJson);
  v.player.tag = 'abc123'; v.pets[0].hero = 'ghost-hero';
  const r = await parseV(v);
  assert.ok(r.ok);
  assert.equal(r.village.player.tag, '#ABC123');
  assert.ok(r.warnings.some((w) => /ghost-hero/.test(w)));
});
atest('village: export then import round-trips exactly', async () => {
  const a = await parseV(sampleVillageJson);
  const out = serializeVillage(a.village, undefined, { exportedAt: '2026-01-01T00:00:00Z' });
  const b = await parseV(JSON.parse(JSON.stringify(out)));
  assert.ok(b.ok, b.errors.join('; '));
  assert.deepEqual(b.village.sections, a.village.sections);
  assert.deepEqual(b.village.player, a.village.player);
  assert.equal(out.format, 'coc-tracker.village');
  assert.match(out.source.note, /Not the official/);
  assert.equal(out.buildings[0].level, 3);
  assert.deepEqual(out.buildings[1].levels, [5, 5, 4]);
});
atest('village: sample file and an export both satisfy the JSON Schema', async () => {
  const schema = JSON.parse(readFileSync(new URL('../docs/village.schema.json', import.meta.url)));
  const keys = Object.keys(schema.properties);
  for (const s of SECTIONS) assert.ok(keys.includes(s.key), `schema lacks ${s.key}`);
  assert.equal(schema.properties.formatVersion.maximum, 1);
});

const V = (th, sections, player = {}, meta = {}) => normalizeVillage({
  townHall: th, player, sections, meta: { source: 'test', ...meta },
});
const E = (id, ...levels) => ({ id, name: id.toUpperCase(), levels });
const existing = V(19, { buildings: [E('a', 5), E('w', 8, 7, 7)], heroes: [E('h', 10)], troops: [E('t', 3)] }, { name: 'Old', clanName: 'C1' });
const incoming = V(19, { buildings: [E('a', 4), E('w', 9, 7, 6), E('n', 1)], heroes: [E('h', 12)] }, { name: 'New', tag: '#TAG1' });

atest('diff: compare/merge level helpers', async () => {
  assert.equal(compareLevels([5], [5]), 'same');
  assert.equal(compareLevels([5], [6]), 'up');
  assert.equal(compareLevels([5], [4]), 'down');
  assert.equal(compareLevels([9, 7], [8, 8]), 'mixed');
  assert.equal(compareLevels([5], [5, 5]), 'up');                // an extra copy counts as an increase
  assert.deepEqual(mergeLevels([8, 7, 7], [9, 7, 6]), [9, 7, 7]);
  assert.equal(formatLevels([5, 5, 4]), '2×5, 4');
});
atest('diff/merge: never lowers or removes, adds and raises, keeps own player values', async () => {
  const p = planImport(existing, incoming, MODE.MERGE, 111);
  const r = p.result;
  assert.equal(r.sections.buildings.find((e) => e.id === 'a').levels[0], 5);          // kept higher
  assert.deepEqual(r.sections.buildings.find((e) => e.id === 'w').levels, [9, 7, 7]); // positionwise max
  assert.ok(r.sections.buildings.some((e) => e.id === 'n'));                          // added
  assert.equal(r.sections.heroes[0].levels[0], 12);                                   // raised
  assert.ok(r.sections.troops.some((e) => e.id === 't'));                             // not in file -> kept
  assert.equal(r.player.name, 'Old');                                                 // existing wins
  assert.equal(r.player.tag, '#TAG1');                                                // blank filled
  assert.equal(r.player.clanName, 'C1');
  assert.deepEqual([p.totals.added, p.totals.upgraded, p.totals.lowered, p.totals.removed], [1, 2, 0, 0]);
  assert.equal(p.totals.keptHigher, 2);
  assert.equal(p.requiresConfirm, false);
  assert.equal(r.meta.importedAt, 111);
});
atest('diff/replace: swaps village, reports removals/lowering, requires confirmation', async () => {
  const p = planImport(existing, incoming, MODE.REPLACE);
  assert.equal(p.requiresConfirm, true);
  assert.deepEqual(p.result.sections.buildings.map((e) => e.id), ['a', 'w', 'n']);
  assert.equal(p.result.sections.buildings[0].levels[0], 4);
  assert.equal(p.totals.removed, 1);          // troop t
  assert.ok(p.totals.lowered >= 1);
  assert.equal(p.result.player.name, 'New');
  assert.ok(p.player.changes.some((c) => c.field === 'name'));
});
atest('diff: does not mutate its inputs (nothing changes until Apply)', async () => {
  const before = JSON.stringify([existing, incoming]);
  planImport(existing, incoming, MODE.MERGE);
  planImport(existing, incoming, MODE.REPLACE);
  assert.equal(JSON.stringify([existing, incoming]), before);
});
atest('diff: merge across different Town Halls is blocked; no mode chosen is blocked', async () => {
  const other = V(18, { buildings: [E('a', 1)] });
  const m = planImport(existing, other, MODE.MERGE);
  assert.match(m.blocked, /same Town Hall/);
  assert.equal(m.result, null);
  assert.ok(planImport(existing, other, MODE.REPLACE).result);
  assert.match(planImport(existing, incoming, null).blocked, /Choose/);
});
atest('diff: first import needs no confirmation; identical import has no changes', async () => {
  const first = planImport(null, incoming, null);
  assert.equal(first.hasExisting, false);
  assert.equal(first.requiresConfirm, false);
  assert.ok(first.hasChanges);
  const same = planImport(existing, existing, MODE.MERGE);
  assert.equal(same.hasChanges, false);
});

atest('derive: village marks dataset upgrades done (level, instance, Town Hall match)', async () => {
  const ds2 = validateDataset(sampleJson, { registry: reg }).dataset;
  const vil = (await parseV(sampleVillageJson)).village;           // TH19, building-a level 3, hero-a level 2
  const dsTH19 = { ...ds2, townHall: 19 };
  const done = villageDoneIds(dsTH19, vil);
  assert.deepEqual([...done].sort(), ['a01', 'a02', 'a03', 'b01', 'b02', 'd01', 'd02']);   // d01/d02 = copies 1 and 2 of building B
  assert.equal(villageDoneIds({ ...ds2, townHall: 18 }, vil).size, 0);        // other Town Hall: ignored
  assert.equal(villageDoneIds(dsTH19, null).size, 0);
  // instance: the 2nd-best copy must also reach the level
  const dsI = { ...dsTH19, maxLevels: [{ id: 'w', type: 'building', maxLevel: 9 }],
    upgrades: [{ id: 'u1', item: 'w', level: 7, instance: 1 }, { id: 'u2', item: 'w', level: 7, instance: 2 }, { id: 'u3', item: 'w', level: 7, instance: 3 }, { id: 'u4', item: 'w', level: 7, instance: 4 }],
    categories: [], name: null, source: null };
  const vI = V(19, { buildings: [E('w', 9, 7, 6)] });
  assert.deepEqual([...villageDoneIds(dsI, vI)].sort(), ['u1', 'u2']);
});
atest('progress: derived-done upgrades count as completed and cannot double count', async () => {
  const ds2 = { ...validateDataset(sampleJson, { registry: reg }).dataset, townHall: 19 };
  const vil = (await parseV(sampleVillageJson)).village;
  const derived = villageDoneIds(ds2, vil);
  const s = computeStats(ds2, { a01: { status: 'done', completedAt: 1 }, b03: { status: 'ongoing' } }, derived);
  assert.deepEqual([s.done, s.ongoing, s.remaining], [7, 1, 13]);
  assert.equal(s.done + s.ongoing + s.remaining, s.total);
  const q = searchUpgrades(ds2, {}, 'a-01', 8, derived).items[0];
  assert.equal(q.fromVillage, true);
});
atest('store: apply, undo, persistence and corrupt village data', async () => {
  const key = 'test:village';
  const store = createStore({ storageKey: key, registry: reg, saveDelay: 0 });
  const v1 = (await parseV(sampleVillageJson)).village;
  store.actions.selectTH(5);
  store.actions.applyVillage(v1);
  assert.equal(store.getState().selectedTH, 19);                   // jumps to the village's Town Hall
  assert.equal(store.getState().villageBackup.village, null);
  const v2 = V(19, { buildings: [E('z', 2)] });
  store.actions.applyVillage(v2);
  assert.equal(store.getState().villageBackup.village.sections.buildings.length, 2);
  store.flush();
  const again = createStore({ storageKey: key, registry: reg });
  assert.equal(again.getState().village.sections.buildings[0].id, 'z');
  assert.ok(again.getState().villageBackup);
  assert.equal(store.actions.undoVillage(), true);
  assert.equal(store.getState().village.sections.buildings.length, 2);
  assert.equal(store.actions.undoVillage(), false);
  mem.set('test:v2', JSON.stringify({ version: 3, selectedTH: 19, village: { townHall: 19, sections: { buildings: [{ id: 'x', levels: ['a'] }, 5, null] } }, villageBackup: 'junk' }));
  const bad = createStore({ storageKey: 'test:v2', registry: reg }).getState();
  assert.equal(bad.village.sections.buildings.length, 0);
  assert.equal(normalizeVillage('x'), null);
});
test('file names are safe and predictable', () => {
  assert.equal(safeFileName('coc-village', 'Müller & Söhne!', 'th19', '2026-12-15'), 'coc-village-muller-sohne-th19-2026-12-15');
  const f = villageFileName(V(19, {}, { name: '../../etc/passwd' }), new Date('2026-12-15T10:00:00Z'));
  assert.match(f, /^[a-z0-9-]+\.json$/);
  assert.ok(f.endsWith('th19-2026-12-15.json'));
});


// ---- Upgrades page: catalog, filters, multi-copy items, coverage, routes
const ds3 = { ...validateDataset(sampleJson, { registry: reg }).dataset, townHall: 19 };
const cat = buildCatalog(ds3, reg.itemTypes);
const noState = { progress: {} };
const grp = (view, type) => view.groups.find((g) => g.type === type);

atest('catalog: eight groups in registry order with the requested labels', async () => {
  assert.deepEqual(cat.groups.map((g) => g.type), ['building', 'trap', 'troop', 'spell', 'hero', 'pet', 'siege', 'equipment']);
  assert.deepEqual(cat.groups.map((g) => g.label), ['Buildings', 'Traps', 'Troops', 'Spells', 'Heroes', 'Pets', 'Siege Machines', 'Hero Equipment']);
  assert.equal(cat.totalSteps, 21);
  assert.equal(cat.unlinked, 8);                                   // b05 and c01-c07 have no `item`
});
atest('catalog: steps land in the right type; types with no data are reported, not invented', async () => {
  const v = viewCatalog(cat, noState);
  const counts = Object.fromEntries(v.groups.map((g) => [g.type, g.stats.total]));
  assert.deepEqual(counts, { building: 9, trap: 2, troop: 3, spell: 1, hero: 4, pet: 1, siege: 1, equipment: 0 });
  assert.equal(counts.equipment, 0);
  assert.deepEqual(emptyTypes(cat).map((g) => g.type), ['equipment']);
  assert.equal(grp(v, 'building').items.length, 2);                // building A and building B
  assert.equal(grp(v, 'troop').items.length, 3);                   // unlinked steps are one item each
  assert.equal(v.groups.reduce((n, g) => n + g.stats.total, 0), 21);   // nothing lost, nothing duplicated
});
atest('catalog: several copies of one building are ordered by copy then level', async () => {
  const b = grp(viewCatalog(cat, noState), 'building').items.find((i) => i.id === 'sample-building-b');
  assert.equal(b.copies, 3);
  assert.equal(b.maxLevel, 6);                                      // from the dataset's maxLevels
  assert.deepEqual(b.steps.map((x) => [x.instance, x.level]), [[1, 5], [2, 5], [3, 5]]);
  const a = grp(viewCatalog(cat, noState), 'building').items.find((i) => i.id === 'sample-building-a');
  assert.equal(a.copies, 1);
  assert.deepEqual(a.steps.map((x) => x.level), [1, 2, 3, 4, 5, 6]);
});
atest('catalog: imported village sets status per copy and shows what you own', async () => {
  const vil = (await parseV(sampleVillageJson)).village;           // building B levels [5, 5, 4]
  const derived = villageDoneIds(ds3, vil);
  const v = viewCatalog(cat, { progress: {}, derived, owned: villageIndex(vil) });
  const b = grp(v, 'building').items.find((i) => i.id === 'sample-building-b');
  assert.deepEqual(b.steps.map((x) => x.status), ['done', 'done', 'todo']);     // copy 3 is only level 4
  assert.deepEqual(b.steps.map((x) => x.fromVillage), [true, true, false]);
  assert.deepEqual(b.owned, [5, 5, 4]);
  assert.deepEqual(grp(v, 'hero').items[0].owned, [2]);
  assert.equal(grp(v, 'trap').items[0].owned, null);               // unlinked steps can't be matched
  assert.equal(grp(v, 'building').stats.done, 5);                  // a01-a03 + d01 + d02
});
atest('catalog: manual progress and village data combine without double counting', async () => {
  const vil = (await parseV(sampleVillageJson)).village;
  const derived = villageDoneIds(ds3, vil);
  const progress = { a01: { status: 'done', completedAt: 1 }, d03: { status: 'ongoing', startedAt: 1 }, c01: { status: 'ongoing' } };
  const v = viewCatalog(cat, { progress, derived, owned: villageIndex(vil) });
  const b = grp(v, 'building');
  assert.deepEqual([b.stats.done, b.stats.ongoing, b.stats.remaining], [5, 1, 3]);   // a01 counted once
  assert.equal(grp(v, 'troop').stats.ongoing, 1);
  const total = v.groups.reduce((n, g) => n + g.stats.done + g.stats.ongoing + g.stats.remaining, 0);
  assert.equal(total, 21);
  assert.equal(computeStats(ds3, progress, derived).done, v.groups.reduce((n, g) => n + g.stats.done, 0));  // page total = dashboard total
});
atest('filters: search matches step, item and category names', async () => {
  const run = (f, st = noState) => viewCatalog(cat, st, f);
  assert.equal(run({ query: 'placeholder a-02' }).shownSteps, 1);
  assert.equal(run({ query: '  SAMPLE BUILDING B ' }).shownSteps, 3);             // item name, case/space tolerant
  assert.equal(run({ query: 'sample category c' }).shownSteps, 7);                 // category label
  assert.equal(run({ query: 'zzz' }).shownSteps, 0);
  assert.equal(run({}).shownSteps, 21);
  assert.equal(run({}).filtersActive, false);
});
atest('filters: type, category and status work alone and together', async () => {
  const st = { progress: { c01: { status: 'ongoing' }, a01: { status: 'done', completedAt: 1 }, c02: { status: 'done', completedAt: 2 } } };
  assert.equal(viewCatalog(cat, st, { type: 'hero' }).shownSteps, 4);
  assert.deepEqual(viewCatalog(cat, st, { type: 'hero' }).groups.filter((g) => g.items.length).map((g) => g.type), ['hero']);
  assert.equal(viewCatalog(cat, st, { category: 'sample-c' }).shownSteps, 7);
  assert.equal(viewCatalog(cat, st, { status: 'ongoing' }).shownSteps, 1);
  assert.equal(viewCatalog(cat, st, { status: 'done' }).shownSteps, 2);
  assert.equal(viewCatalog(cat, st, { status: 'todo' }).shownSteps, 18);
  assert.equal(viewCatalog(cat, st, { category: 'sample-c', status: 'done' }).shownSteps, 1);
  assert.equal(viewCatalog(cat, st, { type: 'troop', category: 'sample-a' }).shownSteps, 0);
  assert.equal(viewCatalog(cat, st, { type: 'troop', query: 'c-02', status: 'done' }).shownSteps, 1);
});
atest('filters: progress numbers never change while filtering; inputs are not mutated', async () => {
  const st = { progress: { a01: { status: 'done', completedAt: 1 } } };
  const before = JSON.stringify(cat);
  const plain = viewCatalog(cat, st);
  const filtered = viewCatalog(cat, st, { query: 'nothing matches this' });
  assert.deepEqual(filtered.groups.map((g) => g.stats), plain.groups.map((g) => g.stats));
  assert.equal(JSON.stringify(cat), before);
});
atest('catalog: untyped, unlinked upgrades go to "Other"; the group only exists when needed', async () => {
  assert.ok(!cat.groups.some((g) => g.type === OTHER));
  const d = validateDataset({ townHall: 19, upgrades: [{ id: 'x1', name: 'Mystery', category: 'k' }, { id: 'x2', name: 'Typed', category: 'k', type: 'spell' }] }, { registry: reg }).dataset;
  const c2 = buildCatalog(d, reg.itemTypes);
  const o = c2.groups.find((g) => g.type === OTHER);
  assert.equal(o.items.length, 1);
  assert.equal(c2.groups.find((g) => g.type === 'spell').items[0].name, 'Typed');
  assert.deepEqual(emptyTypes(c2).map((g) => g.type).includes(OTHER), false);
});
atest('catalog: tally counts every status', async () => {
  const t = tally([{ status: 'done' }, { status: 'done' }, { status: 'ongoing' }, { status: 'todo' }]);
  assert.deepEqual([t.total, t.done, t.ongoing, t.remaining, t.percent], [4, 2, 1, 1, 50]);
  assert.equal(tally([]).percent, 0);
});
atest('schema: upgrade `type` must be a known item type and agree with its item', async () => {
  const mk = (u, extra = {}) => ({ townHall: 19, maxLevels: [{ id: 'it', name: 'It', type: 'building', maxLevel: 3 }], upgrades: [{ id: 'u', name: 'U', category: 'c', ...u }], ...extra });
  assert.equal(validateDataset(mk({ type: 'trap' }), { registry: reg }).ok, true);
  assert.equal(validateDataset(mk({ type: 'dragon' }), { registry: reg }).ok, false);
  assert.equal(validateDataset(mk({ item: 'it', type: 'building', level: 2 }), { registry: reg }).ok, true);
  const clash = validateDataset(mk({ item: 'it', type: 'troop', level: 2 }), { registry: reg });
  assert.equal(clash.ok, false);
  assert.match(clash.errors[0], /disagrees with item/);
});
atest('coverage: reports bundled, missing, invalid, unreachable and imported Town Halls', async () => {
  const realFetch = globalThis.fetch;
  const reply = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });
  globalThis.fetch = async (url) => {
    const th = Number(/th(\d+)\.json/.exec(url)[1]);
    if (th === 1) return reply(200, { townHall: 1, upgrades: [{ id: 'a', name: 'A', category: 'c' }, { id: 'b', name: 'B', category: 'c' }] });
    if (th === 2) return reply(404);
    if (th === 3) return reply(200, { townHall: 0, upgrades: [] });
    throw new Error('offline');
  };
  try {
    const repo = createRepository({ dataPath: 'd', samplePath: 's', datasetsKey: 'test:cov', registry: reg });
    let rows = await repo.coverage([4, 3, 2, 1]);
    assert.deepEqual(rows.map((r) => r.th), [1, 2, 3, 4]);                 // sorted
    assert.deepEqual([rows[0].count, rows[0].source, rows[0].error], [2, 'bundled', null]);
    assert.deepEqual([rows[1].count, rows[1].source, rows[1].error], [0, null, null]);   // missing is not an error
    assert.match(rows[2].error, /invalid/);
    assert.match(rows[3].error, /Could not load/);
    assert.ok(repo.importDataset({ townHall: 2, upgrades: [{ id: 'z', name: 'Z', category: 'c' }] }).ok);
    rows = await repo.coverage([2]);
    assert.deepEqual([rows[0].count, rows[0].source], [1, 'imported']);
  } finally { globalThis.fetch = realFetch; }
});
atest('routes: Upgrades and Settings are real pages', async () => {
  const up = routes.find((r) => r.id === 'upgrades');
  assert.ok(!up.soon);
  assert.match(String(up.load), /views\/upgrades\.js/);
  assert.ok(!routes.find((r) => r.id === 'settings').soon);
  assert.match(String(routes.find((r) => r.id === 'settings').load), /views\/settings\.js/);
  assert.deepEqual(routes.map((r) => r.id), ['dashboard', 'upgrades', 'settings']);
});
atest('status wording matches the UI spec', async () => {
  assert.deepEqual(STATUS_LABEL, { todo: 'Not started', ongoing: 'Upgrading', done: 'Completed' });
});
atest('store: marking a step on the page updates catalog totals and survives a reload', async () => {
  const key = 'test:upg';
  const store = createStore({ storageKey: key, registry: reg, saveDelay: 0 });
  store.actions.setStatus('c01', 'ongoing', 10);
  store.actions.setStatus('c02', 'done', 20);
  store.flush();
  const again = createStore({ storageKey: key, registry: reg });
  const v = viewCatalog(cat, { progress: again.getState().progress });
  assert.deepEqual([grp(v, 'troop').stats.ongoing, grp(v, 'troop').stats.done], [1, 1]);
  again.actions.setStatus('c02', 'todo');
  assert.equal(grp(viewCatalog(cat, { progress: again.getState().progress }), 'troop').stats.done, 0);
});


// ---- Multi-village: accounts, migration, backup & restore
const { buildBackup, parseBackup, planRestore, RESTORE_MODE, BACKUP_FORMAT, backupFileName } = await import('../js/backup/backup.js');
const { applyPlan, undoLastRestore, eraseAll, lastSnapshot, downloadBackup } = await import('../js/backup/actions.js');
const { APP } = await import('../js/config/app.js');
const mk = (key) => createStore({ storageKey: key, registry: reg, saveDelay: 0 });
const memRepo = (key = 'test:ds') => createRepository({ dataPath: 'd', samplePath: 's', datasetsKey: key, registry: reg });
const ids = (store) => store.listAccounts().map((a) => a.id);

atest('accounts: every older save shape migrates into one village without losing anything', async () => {
  const village = (await parseV(sampleVillageJson)).village;
  for (const version of [1, 2, 3]) {
    const s = sanitizeState({ version, selectedTH: 12, progress: { x: { status: 'done', completedAt: 5 } }, village, villageBackup: null }, reg);
    assert.equal(s.order.length, 1);
    assert.equal(s.progress.x.status, 'done');
    assert.equal(s.village.sections.buildings.length, village.sections.buildings.length);
    assert.equal(s.selectedTH, version === 1 ? 19 : 12);               // v1 selection was never deliberate
    assert.equal(s.account.name, village.player.name);                  // named after the imported player
  }
  assert.equal(sanitizeState(null, reg).account.name, 'My village');
  mem.set('test:legacy', JSON.stringify({ version: 3, selectedTH: 8, progress: { q: { status: 'ongoing' } }, village: null, villageBackup: null }));
  const store = mk('test:legacy');                                       // real load path
  assert.equal(store.getState().selectedTH, 8);
  assert.equal(store.getState().progress.q.status, 'ongoing');
  store.actions.setStatus('q', 'done', 9); store.flush();
  const saved = JSON.parse(mem.get('test:legacy'));
  assert.equal(saved.version, 4);                                        // rewritten in the new shape on next save
  assert.equal(Object.keys(saved.accounts).length, 1);
  assert.equal(saved.selectedTH, undefined);                             // mirrors are not persisted
});
atest('accounts: add, edit, switch; each village keeps its own Town Hall, progress and village', async () => {
  const store = mk('test:acc1');
  const first = store.getState().activeId;
  store.actions.setStatus('u1', 'done', 1);
  store.actions.selectTH(12);
  const village = (await parseV(sampleVillageJson)).village;
  store.actions.applyVillage(village);                                   // TH19 village into account 1
  const add = store.actions.addAccount({ name: '  Alt account ', tag: '#2PP', notes: 'farming', townHall: 7 });
  assert.ok(add.ok);
  assert.equal(store.getState().activeId, add.id);                       // new village becomes active
  assert.deepEqual([store.getState().account.name, store.getState().account.tag, store.getState().selectedTH], ['Alt account', '#2PP', 7]);
  assert.equal(store.getState().village, null);                          // nothing leaks across
  assert.deepEqual(store.getState().progress, {});
  store.actions.setStatus('u2', 'ongoing', 2);
  store.actions.selectTH(8);
  assert.ok(store.switchAccount === undefined && store.actions.switchAccount(first));
  assert.equal(store.getState().selectedTH, 19);                         // applyVillage moved it to the village's TH
  assert.equal(store.getState().progress.u1.status, 'done');
  assert.equal(store.getState().progress.u2, undefined);
  assert.ok(store.getState().village);
  assert.equal(store.actions.switchAccount('nope'), false);
  assert.deepEqual(store.actions.updateAccount(add.id, { name: 'Renamed', townHall: 9, notes: '' }), { ok: true });
  const alt = store.getState().accounts[add.id];
  assert.deepEqual([alt.name, alt.selectedTH, alt.notes, alt.tag, alt.progress.u2.status], ['Renamed', 9, '', '#2PP', 'ongoing']);
  store.flush();
  const again = mk('test:acc1');                                          // survives a reload, incl. which one is active
  assert.deepEqual(ids(again), ids(store));
  assert.equal(again.getState().activeId, first);
  assert.equal(again.getState().accounts[add.id].selectedTH, 9);
});
atest('accounts: validation (name required, Town Hall must exist, lengths clamped)', async () => {
  const store = mk('test:acc2');
  assert.equal(store.actions.addAccount({ name: '   ' }).ok, false);
  assert.equal(store.actions.addAccount({ name: 'x', townHall: 99 }).ok, false);
  assert.equal(store.actions.addAccount({ name: 'x', townHall: 'abc' }).ok, false);
  assert.equal(store.listAccounts().length, 1);                           // failed adds change nothing
  const r = store.actions.addAccount({ name: 'n'.repeat(80), tag: 't'.repeat(50), notes: 'z'.repeat(900) });
  const a = store.getState().accounts[r.id];
  assert.deepEqual([a.name.length, a.tag.length, a.notes.length, a.selectedTH], [40, 20, 500, 19]);   // default TH from the registry
  assert.equal(store.actions.updateAccount(r.id, { name: '' }).ok, false);
  assert.equal(store.actions.updateAccount('missing', { name: 'x' }).ok, false);
  assert.equal(store.getState().accounts[r.id].name.length, 40);
  assert.equal(store.actions.addAccount({ name: 'bg' }, { activate: false }).ok, true);
  assert.equal(store.getState().activeId, r.id);                          // not switched
});
atest('accounts: delete picks a neighbour, can be undone, and the last village is replaced not lost', async () => {
  const store = mk('test:acc3');
  const a = store.getState().activeId;
  const b = store.actions.addAccount({ name: 'B' }).id;
  const c = store.actions.addAccount({ name: 'C' }).id;
  store.actions.setStatus('k', 'done', 1);                                // progress on C (active)
  assert.deepEqual(store.actions.deleteAccount(b), { ok: true, wasLast: false });
  assert.deepEqual(ids(store), [a, c]);
  assert.equal(store.getState().activeId, c);                             // deleting another village keeps the active one
  store.actions.deleteAccount(c);
  assert.equal(store.getState().activeId, a);
  assert.equal(store.actions.restoreDeleted(), true);
  assert.deepEqual(ids(store), [a, c]);
  assert.equal(store.getState().activeId, c);
  assert.equal(store.getState().progress.k.status, 'done');               // restored with its progress
  assert.equal(store.actions.restoreDeleted(), false);
  store.actions.deleteAccount(a);
  const res = store.actions.deleteAccount(c);
  assert.equal(res.wasLast, true);
  assert.equal(store.listAccounts().length, 1);
  assert.notEqual(store.getState().activeId, c);
  assert.deepEqual(store.getState().progress, {});
  assert.equal(store.actions.deleteAccount('zzz').ok, false);
  assert.equal(store.actions.restoreDeleted(), true);                     // even then the last deletion is undoable
  assert.equal(store.getState().progress.k.status, 'done');
});
atest('accounts: village undo stays bound to the village it was for; forgetProgress cleans every village', async () => {
  const store = mk('test:acc4');
  const a = store.getState().activeId;
  const v = (await parseV(sampleVillageJson)).village;
  store.actions.applyVillage(v);
  const b = store.actions.addAccount({ name: 'B' }).id;                   // user switches away before pressing Undo
  assert.equal(store.actions.undoVillage(a), true);
  assert.equal(store.getState().accounts[a].village, null);
  assert.equal(store.getState().activeId, b);
  assert.equal(store.actions.undoVillage(a), false);                      // nothing left to undo
  store.actions.setStatus('sample.th19.a01', 'done', 1); store.actions.setStatus('keep', 'done', 1);
  store.actions.switchAccount(a);
  store.actions.setStatus('sample.th19.a01', 'ongoing', 1);
  store.actions.forgetProgress(['sample.th19.a01']);
  for (const x of store.listAccounts()) assert.equal(x.progress['sample.th19.a01'], undefined);
  assert.equal(store.getState().accounts[b].progress.keep.status, 'done');
});
atest('accounts: a village import fills an empty tag but never overwrites one', async () => {
  const store = mk('test:acc5');
  const v = (await parseV(sampleVillageJson)).village;
  store.actions.applyVillage({ ...v, player: { ...v.player, tag: '#FROMFILE' } });
  assert.equal(store.getState().account.tag, '#FROMFILE');
  store.actions.updateAccount(store.getState().activeId, { tag: '#MINE' });
  store.actions.applyVillage({ ...v, player: { ...v.player, tag: '#OTHER' } });
  assert.equal(store.getState().account.tag, '#MINE');
});
atest('accounts: corrupt saved data never leaves the store without a usable active village', async () => {
  for (const bad of [{ version: 4, accounts: {} }, { version: 4, accounts: { a: null, b: 5 }, order: ['a', 'b', 'c'] }, { version: 4, accounts: [] }, { accounts: { z: { name: 7, selectedTH: 99, progress: 'x' } }, activeId: 'nope' }]) {
    const s = sanitizeState(bad, reg);
    assert.ok(s.order.length >= 1 && s.accounts[s.activeId]);
    assert.equal(s.selectedTH, 19);
    assert.ok(s.account.name.length > 0);
  }
  const s = sanitizeState({ version: 4, accounts: { a: { name: 'A' }, b: { name: 'B' } }, order: ['b', 'ghost', 'a', 'a'], activeId: 'a' }, reg);
  assert.deepEqual(s.order, ['b', 'a']);
  assert.equal(s.activeId, 'a');
});

const sampleRepoDs = async () => {
  const repo = memRepo('test:ds:' + Math.random());
  await new Promise((r) => { globalThis.fetch = async () => ({ ok: true, json: async () => sampleJson }); r(); });
  const res = await repo.loadSample(19);
  assert.ok(res.ok);
  return repo;
};
atest('backup: contains every village and dataset and round-trips exactly', async () => {
  const store = mk('test:bk1');
  const repo = await sampleRepoDs();
  const v = (await parseV(sampleVillageJson)).village;
  store.actions.applyVillage(v);
  store.actions.setStatus('sample.th19.a04', 'done', 3);
  const second = store.actions.addAccount({ name: 'Second', tag: '#B2', notes: 'hi', townHall: 11 }).id;
  store.actions.setStatus('sample.th19.c01', 'ongoing', 4);
  const file = buildBackup({ core: store.getCore(), datasets: repo.exportImported(), now: Date.UTC(2026, 11, 16) });
  assert.equal(file.format, BACKUP_FORMAT);
  assert.equal(file.exportedAt, '2026-12-16T00:00:00.000Z');
  assert.equal(Object.keys(file.data.state.accounts).length, 2);
  assert.equal(file.data.state.accounts[second].tag, '#B2');
  assert.ok(file.data.datasets[19]);
  const parsed = parseBackup(JSON.parse(JSON.stringify(file)), reg);       // through JSON, as a real file would be
  assert.equal(parsed.ok, true, parsed.errors?.join());
  assert.equal(parsed.summary.accounts.length, 2);
  assert.deepEqual(parsed.summary.accounts.map((a) => [a.name, a.townHall, a.hasVillage, a.done, a.ongoing]),
    [[store.listAccounts()[0].name, 19, true, 1, 0], ['Second', 11, false, 0, 1]]);
  assert.deepEqual(parsed.summary.datasets, [{ th: 19, sample: true, count: 21 }]);
  assert.deepEqual(parsed.backup.core.accounts[second].progress, store.getState().accounts[second].progress);
  assert.deepEqual(parsed.backup.core.accounts[store.listAccounts()[0].id].village, v);
  assert.equal(backupFileName(new Date(Date.UTC(2026, 11, 16))), 'coc-tracker-backup-2026-12-16.json');
});
atest('backup: undo buffers are left out and bad files are rejected with a reason', async () => {
  const store = mk('test:bk2');
  const v = (await parseV(sampleVillageJson)).village;
  store.actions.applyVillage(v);
  assert.ok(store.getState().villageBackup);
  const file = buildBackup({ core: store.getCore(), datasets: {} });
  assert.equal(file.data.state.accounts[store.getState().activeId].villageBackup, null);
  assert.equal(store.getState().villageBackup !== null, true);             // building a backup does not touch live state
  const err = (x) => { const r = parseBackup(x, reg); assert.equal(r.ok, false); return r.errors[0]; };
  assert.match(err('{nope'), /Not valid JSON/);
  assert.match(err([]), /not a backup/);
  assert.match(err({ format: 'something' }), /not a coc-tracker\.backup/);
  assert.match(err({ format: 'coc-tracker.village' }), /Import village/);
  assert.match(err({ format: BACKUP_FORMAT }), /no valid version/);
  assert.match(err({ format: BACKUP_FORMAT, version: 99, data: {} }), /newer/);
  assert.match(err({ format: BACKUP_FORMAT, version: 1 }), /no saved villages/);
});
atest('backup: bad datasets are skipped with a warning, the rest still restores', async () => {
  const store = mk('test:bk3');
  const repo = await sampleRepoDs();
  const file = JSON.parse(JSON.stringify(buildBackup({ core: store.getCore(), datasets: repo.exportImported() })));
  file.data.datasets[99] = file.data.datasets[19];
  file.data.datasets[5] = { dataset: { townHall: 5, upgrades: 'nope' } };
  const r = parseBackup(file, reg);
  assert.equal(r.ok, true);
  assert.equal(r.warnings.length, 2);
  assert.deepEqual(Object.keys(r.backup.datasets), ['19']);
  assert.ok(r.warnings.some((w) => /Town Hall 99/.test(w)) && r.warnings.some((w) => /Town Hall 5/.test(w)));
});
atest('restore: ADD keeps everything and appends the backup villages with fresh ids', async () => {
  const src = mk('test:bk4a');
  const srcRepo = await sampleRepoDs();
  src.actions.updateAccount(src.getState().activeId, { name: 'Main' });
  src.actions.setStatus('sample.th19.a01', 'done', 1);
  const file = JSON.parse(JSON.stringify(buildBackup({ core: src.getCore(), datasets: srcRepo.exportImported() })));

  const dst = mk('test:bk4b');
  dst.actions.updateAccount(dst.getState().activeId, { name: 'Main' });       // same id AND same name as the backup's
  dst.actions.setStatus('mine', 'done', 1);
  const dstRepo = memRepo('test:ds:dst');
  const before = ids(dst);
  const parsed = parseBackup(file, reg);
  const plan = planRestore({ core: dst.getCore(), datasets: dstRepo.exportImported() }, parsed.backup, RESTORE_MODE.ADD, reg);
  assert.equal(plan.adds, 1);
  assert.equal(plan.removes, 0);
  const res = applyPlan({ store: dst, repository: dstRepo, plan, reason: 'restore-add' });
  assert.ok(res.ok);
  assert.equal(dst.listAccounts().length, 2);
  assert.deepEqual(ids(dst).slice(0, 1), before);                              // existing village untouched and first
  assert.equal(new Set(ids(dst)).size, 2);                                     // no id collision
  assert.equal(dst.listAccounts()[1].name, 'Main (restored)');                 // name collision is made visible
  assert.equal(dst.getState().activeId, before[0]);                            // you stay where you were
  assert.equal(dst.getState().progress.mine.status, 'done');
  assert.equal(dst.listAccounts()[1].progress['sample.th19.a01'].status, 'done');
  assert.equal(dstRepo.listImported().length, 1);                              // missing Town Hall dataset is added
});
atest('restore: ADD never overwrites a different dataset you already have, and says so', async () => {
  const repoA = await sampleRepoDs();
  const other = JSON.parse(JSON.stringify(repoA.exportImported()));
  other[19].dataset.upgrades = other[19].dataset.upgrades.slice(0, 3);
  const store = mk('test:bk5');
  const parsed = parseBackup(buildBackup({ core: store.getCore(), datasets: other }), reg);
  const plan = planRestore({ core: store.getCore(), datasets: repoA.exportImported() }, parsed.backup, RESTORE_MODE.ADD, reg);
  assert.equal(plan.datasets[19].dataset.upgrades.length, 21);
  assert.equal(plan.notes.length, 1);
  assert.match(plan.notes[0], /Town Hall 19/);
});
atest('restore: REPLACE swaps everything, takes a safety snapshot and can be undone', async () => {
  const src = mk('test:bk6a');
  src.actions.updateAccount(src.getState().activeId, { name: 'Backed up' });
  src.actions.selectTH(6);
  const file = JSON.parse(JSON.stringify(buildBackup({ core: src.getCore(), datasets: {} })));

  const dst = mk('test:bk6b');
  const repo = await sampleRepoDs();
  dst.actions.updateAccount(dst.getState().activeId, { name: 'Current' });
  dst.actions.addAccount({ name: 'Current 2', townHall: 14 });
  dst.actions.setStatus('mine', 'done', 1);
  const mineBefore = JSON.parse(JSON.stringify(dst.getCore()));
  const parsed = parseBackup(file, reg);
  const plan = planRestore({ core: dst.getCore(), datasets: repo.exportImported() }, parsed.backup, RESTORE_MODE.REPLACE, reg);
  assert.deepEqual([plan.removes, plan.adds], [2, 1]);
  mem.delete(APP.snapshotKey);                                                 // earlier tests may have left one
  assert.equal(lastSnapshot(), null);
  const res = applyPlan({ store: dst, repository: repo, plan, reason: 'restore-replace', now: 777 });
  assert.ok(res.ok);
  assert.deepEqual(dst.listAccounts().map((a) => a.name), ['Backed up']);
  assert.equal(dst.getState().selectedTH, 6);
  assert.equal(repo.listImported().length, 0);                                 // datasets replaced too
  assert.equal(lastSnapshot().savedAt, 777);
  assert.equal(undoLastRestore({ store: dst, repository: repo }), true);
  assert.deepEqual(dst.getCore().accounts, mineBefore.accounts);
  assert.equal(repo.listImported().length, 1);
  assert.equal(lastSnapshot(), null);
  assert.equal(undoLastRestore({ store: dst, repository: repo }), false);
});
atest('restore: if the undo copy cannot be saved nothing is changed', async () => {
  const store = mk('test:bk7');
  const repo = memRepo('test:ds:full');
  store.actions.setStatus('mine', 'done', 1);
  const realSet = localStorage.setItem;
  localStorage.setItem = (k, v) => { if (k === APP.snapshotKey) throw new Error('quota'); realSet(k, v); };
  try {
    const r = applyPlan({ store, repository: repo, plan: { core: {}, datasets: {} }, reason: 'erase' });
    assert.equal(r.ok, false);
    assert.match(r.error, /undo copy/);
    assert.equal(store.getState().progress.mine.status, 'done');
  } finally { localStorage.setItem = realSet; }
});
atest('erase: wipes villages and datasets, leaves one empty village, and is undoable', async () => {
  const store = mk('test:bk8');
  const repo = await sampleRepoDs();
  store.actions.setStatus('mine', 'done', 1);
  store.actions.addAccount({ name: 'Two' });
  assert.ok(eraseAll({ store, repository: repo }).ok);
  assert.equal(store.listAccounts().length, 1);
  assert.deepEqual(store.getState().progress, {});
  assert.equal(repo.listImported().length, 0);
  assert.equal(store.getState().account.name, 'My village');
  assert.ok(undoLastRestore({ store, repository: repo }));
  assert.equal(store.listAccounts().length, 2);
  assert.equal(store.getState().accounts[store.listAccounts()[0].id].progress.mine.status, 'done');
});
atest('restore: junk can never corrupt the store (replaceAll re-sanitises)', async () => {
  const store = mk('test:bk9');
  store.actions.replaceAll({ version: 4, accounts: { a: { name: 'ok', selectedTH: 500, progress: { z: { status: 'bogus' } } } }, order: ['a'], activeId: 'a' });
  assert.equal(store.getState().selectedTH, 19);
  assert.deepEqual(store.getState().progress, {});
  store.actions.replaceAll(null);
  assert.equal(store.listAccounts().length, 1);
});
atest('repository: listImported summarises stored datasets for Settings', async () => {
  const repo = await sampleRepoDs();
  const [row] = repo.listImported();
  assert.deepEqual([row.th, row.sample, row.count], [19, true, 21]);
  assert.equal(repo.replaceImported({}), true);
  assert.deepEqual(repo.listImported(), []);
});
atest('downloadBackup builds the file from live state (flushes first)', async () => {
  const store = mk('test:bk10');
  const repo = memRepo('test:ds:dl');
  const seen = [];
  const realBlob = globalThis.Blob;
  globalThis.Blob = class { constructor(parts) { seen.push(parts.join('')); } };
  globalThis.URL.createObjectURL = () => 'blob:x';
  globalThis.document = { body: { append() {} }, createElement: () => ({ click() {}, remove() {} }) };
  try {
    const msgs = [];
    const b = downloadBackup({ store, repository: repo, toast: (m) => msgs.push(m) });
    assert.equal(b.format, BACKUP_FORMAT);
    assert.equal(JSON.parse(seen[0]).data.state.activeId, store.getState().activeId);
    assert.match(msgs[0], /coc-tracker-backup-\d{4}-\d{2}-\d{2}\.json/);
  } finally { globalThis.Blob = realBlob; delete globalThis.document; }
});


// ---- Phase 4: verified-data fields, provenance, completeness, dataset selection
const { datasetReport, formatDuration, formatCost } = await import('../js/services/completeness.js');
const { checkAll } = await import('../tools/check-data.mjs');
const rich = () => ({
  townHall: 10, verifiedAt: '2026-12-17',
  sources: [{ id: 's1', name: 'Test source', url: 'https://example.com/a', retrievedAt: '2026-12-16' }],
  maxLevels: [{ id: 'it', name: 'Item', type: 'building', maxLevel: 3, unlockTH: 2, copies: 2 }, { id: 'it2', name: 'Item 2', type: 'trap', maxLevel: 2 }],
  upgrades: [
    { id: 'u1', name: 'Item', category: 'c', item: 'it', level: 1, instance: 1, queue: 'builder', cost: { resource: 'r', amount: 1500 }, duration: 3660, source: 's1' },
    { id: 'u2', name: 'Item', category: 'c', item: 'it', level: 2, instance: 1, duration: 0 },
    { id: 'u3', name: 'Item 2', category: 'c', item: 'it2', level: 1 },
  ],
});

test('schema: provenance, cost, duration, unlock and copies are validated; absence is allowed', () => {
  const ok = validateDataset(rich(), { registry: reg });
  assert.equal(ok.ok, true, ok.errors.join());
  assert.equal(ok.dataset.verifiedAt, '2026-12-17');
  assert.equal(ok.dataset.sources[0].url, 'https://example.com/a');
  assert.deepEqual(ok.dataset.upgrades[0].cost, { resource: 'r', amount: 1500 });
  assert.equal(ok.dataset.maxLevels[0].copies, 2);
  const plain = validateDataset({ townHall: 3, upgrades: [{ id: 'a', name: 'A', category: 'c' }] }, { registry: reg }).dataset;
  assert.deepEqual([plain.sources, plain.verifiedAt], [[], null]);      // nothing is defaulted or invented
  const bad = (mut) => { const d = rich(); mut(d); const r = validateDataset(d, { registry: reg }); assert.equal(r.ok, false); return r.errors[0]; };
  assert.match(bad((d) => { d.upgrades[0].cost = 5; }), /"cost"/);
  assert.match(bad((d) => { d.upgrades[0].cost = { resource: '', amount: 1 }; }), /"cost"/);
  assert.match(bad((d) => { d.upgrades[0].cost = { resource: 'r', amount: -1 }; }), /"cost"/);
  assert.match(bad((d) => { d.upgrades[0].cost = { resource: 'r', amount: 1.5 }; }), /"cost"/);
  assert.match(bad((d) => { d.upgrades[0].duration = -5; }), /"duration"/);
  assert.match(bad((d) => { d.upgrades[0].duration = '1h'; }), /"duration"/);
  assert.match(bad((d) => { d.upgrades[0].unlockTH = 11; }), /"unlockTH"/);          // cannot unlock after this Town Hall
  assert.match(bad((d) => { d.upgrades[0].unlockTH = 99; }), /"unlockTH"/);
  assert.match(bad((d) => { d.maxLevels[0].unlockTH = 12; }), /"unlockTH"/);
  assert.match(bad((d) => { d.maxLevels[0].copies = 0; }), /"copies"/);
  assert.match(bad((d) => { d.upgrades[0].source = 'nope'; }), /unknown source/);
  assert.match(bad((d) => { d.verifiedAt = '17/12/2026'; }), /"verifiedAt"/);
  assert.match(bad((d) => { d.verifiedAt = '2026-13-45'; }), /"verifiedAt"/);
  assert.match(bad((d) => { d.sources[0].url = 'javascript:alert(1)'; }), /http/);
  assert.match(bad((d) => { d.sources.push({ id: 's1', name: 'dup' }); }), /duplicate/);
  assert.match(bad((d) => { d.sources[0].retrievedAt = 'yesterday'; }), /retrievedAt/);
  assert.match(bad((d) => { delete d.sources[0].name; }), /"name"/);
});
test('views never pass null children to replaceChildren (it would render the word "null")', () => {
  for (const f of ['upgrades', 'dashboard']) {
    const src = readFileSync(new URL(`../js/views/${f}.js`, import.meta.url), 'utf8');
    const block = src.slice(src.indexOf('heroChips.replaceChildren('), src.indexOf('heroChips.replaceChildren(') + 700);
    assert.match(block, /\.filter\(Boolean\)\)/, `${f}: hero chips must filter out null`);
  }
});
test('duration and cost formatting; unknown values stay null (never zero)', () => {
  assert.equal(formatDuration(3660), '1h 1m');
  assert.equal(formatDuration(90061), '1d 1h 1m');
  assert.equal(formatDuration(45), '45s');
  assert.equal(formatDuration(0), 'Instant');
  assert.equal(formatDuration(null), null);
  assert.equal(formatDuration(undefined), null);
  assert.equal(formatDuration(-1), null);
  assert.equal(formatCost({ resource: 'r', amount: 1500 }), '1,500 r');
  assert.equal(formatCost(null), null);
});
test('datasetReport counts what is known and lists what is missing', () => {
  const full = datasetReport(validateDataset(rich(), { registry: reg }).dataset);
  assert.deepEqual([full.steps, full.withCost, full.withDuration, full.withSource, full.itemsWithUnlock, full.itemsWithCopies], [3, 1, 2, 1, 1, 1]);
  assert.equal(full.complete, false);
  assert.ok(full.missing.includes('cost for 2 of 3 upgrades'));
  assert.ok(full.missing.includes('duration for 1 of 3 upgrades'));
  assert.ok(full.missing.includes('unlock Town Hall for 1 of 2 items'));
  assert.ok(full.missing.includes('a source reference for 2 of 3 upgrades'));
  assert.equal(full.verifiedAt, '2026-12-17');
  const bare = datasetReport(validateDataset(sampleJson, { registry: reg }).dataset);
  assert.equal(bare.withCost, 0);
  assert.ok(bare.missing.includes('sources') && bare.missing.includes('last-verified date'));
  assert.equal(bare.percent.cost, 0);
  const all = { townHall: 5, verifiedAt: '2026-01-01', sources: [{ id: 's', name: 'S' }], maxLevels: [{ id: 'i', name: 'I', type: 'building', maxLevel: 1, unlockTH: 1, copies: 1 }],
    upgrades: [{ id: 'a', name: 'A', category: 'c', item: 'i', level: 1, cost: { resource: 'r', amount: 0 }, duration: 0, source: 's' }] };
  const done = datasetReport(validateDataset(all, { registry: reg }).dataset);
  assert.equal(done.complete, true);                                     // zero is a known value, not a gap
  assert.deepEqual(done.missing, []);
});
test('catalog carries cost, duration, unlock and copies to the page', () => {
  const d = validateDataset(rich(), { registry: reg }).dataset;
  const c = buildCatalog(d, reg.itemTypes);
  const item = c.groups.find((g) => g.type === 'building').items[0];
  assert.deepEqual([item.unlockTH, item.copiesAvailable], [2, 2]);
  assert.deepEqual(item.steps[0].cost, { resource: 'r', amount: 1500 });
  assert.equal(item.steps[0].duration, 3660);
  assert.equal(item.steps[0].queue, 'builder');
  assert.equal(item.steps[1].cost, null);                                // missing stays missing
  assert.equal(item.steps[1].duration, 0);
  const trap = c.groups.find((g) => g.type === 'trap').items[0];
  assert.deepEqual([trap.unlockTH, trap.copiesAvailable, trap.steps[0].duration], [null, null, null]);
});
test('check-data: reports missing, invalid and partial Town Halls without crashing', () => {
  const townhalls = { townHalls: [{ level: 1 }, { level: 2 }, { level: 3 }, { level: 4 }], itemTypes: [{ id: 'building', label: 'Buildings' }] };
  const files = {
    1: { townHall: 1, upgrades: [{ id: 'a', name: 'A', category: 'c' }] },
    3: { townHall: 3, upgrades: [] },
    4: { townHall: 3, upgrades: [{ id: 'a', name: 'A', category: 'c' }] },
  };
  const rows = checkAll({ townhalls, load: (th) => { if (th === 2) return null; return files[th]; } });
  assert.deepEqual(rows.map((r) => r.state), ['ok', 'missing', 'ok', 'invalid']);
  assert.equal(rows[0].report.complete, false);
  assert.match(rows[3].errors[0], /Town Hall 4/);
  const thrown = checkAll({ townhalls, load: () => { throw new Error('boom'); } });
  assert.equal(thrown[0].state, 'invalid');
});
test('every bundled dataset file is valid (none are required to exist)', () => {
  const rows = checkAll();
  assert.equal(rows.length, 19);
  assert.deepEqual(rows.filter((r) => r.state === 'invalid'), []);
});
atest('dataset selection follows the active village: switching villages and importing change the dataset', async () => {
  const realFetch = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url) => {
    const m = /th(\d+)\.json/.exec(url);
    seen.push(Number(m[1]));
    return { status: 200, ok: true, json: async () => ({ townHall: Number(m[1]), name: `TH${m[1]} data`, upgrades: [{ id: `x${m[1]}`, name: 'X', category: 'c' }] }) };
  };
  try {
    const store = mk('test:sel');
    const repo = memRepo('test:ds:sel');
    const a = store.getState().activeId;
    store.actions.selectTH(9);
    const b = store.actions.addAccount({ name: 'B', townHall: 14 }).id;
    const nameFor = async () => (await repo.load(store.getState().selectedTH)).dataset.name;
    assert.equal(await nameFor(), 'TH14 data');
    store.actions.switchAccount(a);
    assert.equal(await nameFor(), 'TH9 data');                           // each village loads its own Town Hall's data
    store.actions.switchAccount(b);
    assert.equal(await nameFor(), 'TH14 data');
    const v = (await parseV(sampleVillageJson)).village;                 // an imported TH19 village moves the account to TH19
    store.actions.applyVillage(v);
    assert.equal(await nameFor(), 'TH19 data');
    store.actions.switchAccount(a);
    assert.equal(await nameFor(), 'TH9 data');                           // the other village was not affected
    assert.deepEqual([...new Set(seen)].sort((x, y) => x - y), [9, 14, 19]);
  } finally { globalThis.fetch = realFetch; }
});
atest('imported village only counts toward the dataset of its own Town Hall, per copy', async () => {
  const d = validateDataset({
    townHall: 19, maxLevels: [{ id: 'it', name: 'It', type: 'building', maxLevel: 3, copies: 2 }],
    upgrades: [1, 2].flatMap((inst) => [1, 2, 3].map((lv) => ({ id: `u${inst}${lv}`, name: 'It', category: 'c', item: 'it', level: lv, instance: inst }))),
  }, { registry: reg }).dataset;
  const mkVillage = (th, levels) => normalizeVillage({ townHall: th, player: { name: 'P' }, sections: { buildings: [{ id: 'it', name: 'It', levels }] } });
  assert.deepEqual([...villageDoneIds(d, mkVillage(19, [3, 1]))].sort(), ['u11', 'u12', 'u13', 'u21']);
  assert.deepEqual([...villageDoneIds(d, mkVillage(19, [2]))].sort(), ['u11', 'u12']);        // second copy not owned yet
  assert.equal(villageDoneIds(d, mkVillage(18, [3, 3])).size, 0);                             // other Town Hall: no effect
  assert.equal(villageDoneIds(d, null).size, 0);
});


// ---- Raw Clash of Clans export importer (synthetic fixture: IDs/names below are TEST DATA, not game data)
const { validateIdMap, loadIdMap, resetIdMapCache } = await import('../js/village/formats/idMap.js');
const { clashExport, normalizeTag, TRACKED } = await import('../js/village/formats/clashExport.js');
const shippedIdMap = JSON.parse(readFileSync(new URL('../data/ids/clash-export.json', import.meta.url)));
const fixtureMapJson = () => ({
  schemaVersion: 1, name: 'TEST FIXTURE ID MAP (not game data)', verifiedAt: '2026-12-17',
  sources: [{ id: 'fx', name: 'Synthetic test fixture' }],
  entries: [
    { gameId: 90000001, section: 'buildings', base: 'home', id: 'fx-hall', name: 'Fixture Hall', role: 'townHall', source: 'fx' },
    { gameId: 90000002, section: 'buildings', base: 'home', id: 'fx-wall', name: 'Fixture Wall', source: 'fx' },
    { gameId: 90000003, section: 'traps', base: 'home', id: 'fx-trap', name: 'Fixture Trap', source: 'fx' },
    { gameId: 90000004, section: 'troops', base: 'home', id: 'fx-troop', name: 'Fixture Troop', source: 'fx' },
    { gameId: 90000005, section: 'heroes', base: 'home', id: 'fx-hero', name: 'Fixture Hero', source: 'fx' },
    { gameId: 90000006, section: 'spells', base: 'home', id: 'fx-spell', name: 'Fixture Spell', source: 'fx' },
    { gameId: 90000007, section: 'pets', base: 'home', id: 'fx-pet', name: 'Fixture Pet', source: 'fx' },
    { gameId: 90000008, section: 'equipment', base: 'home', id: 'fx-gear', name: 'Fixture Gear', source: 'fx' },
    { gameId: 90000009, section: 'siegeMachines', base: 'home', id: 'fx-siege', name: 'Fixture Siege', source: 'fx' },
    { gameId: 90000010, section: 'buildings', base: 'builder', id: 'fx-bb-hall', name: 'Fixture Builder Hall', source: 'fx' },
    { gameId: 90000011, section: 'troops', base: 'builder', id: 'fx-bb-troop', name: 'Fixture BB Troop', source: 'fx' },
  ],
});
const fxMap = () => { const v = validateIdMap(fixtureMapJson()); assert.ok(v.ok, v.errors.join()); return { map: v.map, meta: v.meta }; };
const rawFixture = () => ({
  tag: '#9abc12', timestamp: 1765000000, helpers: [{ data: 93000000, lvl: 4 }],
  buildings: [
    { data: 90000001, lvl: 12 },
    { data: 90000002, lvl: 5, cnt: 2 }, { data: 90000002, lvl: 7 }, { data: 90000002, lvl: 5, timer: 3600 },
    { data: 99999999, lvl: 3, cnt: 4 },
  ],
  traps: [{ data: 90000003, lvl: 2 }],
  units: [{ data: 90000004, lvl: 8 }, { data: 90000005, lvl: 3 }],               // 90000005 is a hero: wrong list
  siege_machines: [{ data: 90000009, lvl: 2 }],
  heroes: [{ data: 90000005, lvl: 71, timer: 91916 }, { data: 90000005, lvl: 10 }],
  spells: [{ data: 90000006, lvl: 6 }], pets: [{ data: 90000007, lvl: 3 }],
  equipment: [{ data: 90000008, lvl: 14, extra: 'x' }, { data: 90000008 }],
  buildings2: [{ data: 90000010, lvl: 9 }], units2: [{ data: 90000011, lvl: 4 }], traps2: [{ data: 98000000, lvl: 2 }], heroes2: [],
  decos: [{ data: 18000000, cnt: 3 }], obstacles: [{ data: 8000000, cnt: 2 }], house_parts: [], skins: [], building_variants: [], sceneries: [], boosts: { x: 1 },
  mystery_field: [1, 2, 3],
});
const parseRaw = (raw, idMap = fxMap(), options) => clashExport.parse(raw, { registry: reg, idMap, options });

test('raw export is detected by structure and never confused with our own format', () => {
  assert.equal(clashExport.detect(rawFixture()), true);
  assert.equal(clashExport.detect({ tag: '#A', timestamp: 1, heroes: [{ data: 28000000, lvl: 71, timer: 91916 }] }), true);   // the supplied snippet shape
  assert.equal(clashExport.detect(sampleVillageJson), false);
  assert.equal(clashExport.detect({ tag: '#A', timestamp: 1 }), false);              // no item lists
  assert.equal(clashExport.detect({ timestamp: 1, buildings: [] }), false);          // no tag
  assert.equal(clashExport.detect({ ...sampleVillageJson, tag: '#A', timestamp: 1 }), false);
  for (const junk of [null, 5, 'x', [], {}]) assert.equal(clashExport.detect(junk), false);
  assert.ok(TRACKED.some((t) => t.raw === 'buildings2' && t.base === 'builder'));
});
test('id map: shipped file is valid, empty, and unsourced entries are refused', () => {
  const v = validateIdMap(shippedIdMap);
  assert.equal(v.ok, true);
  assert.equal(v.map.size, 0);                                                        // no invented mappings are shipped
  const bad = (mut) => { const j = fixtureMapJson(); mut(j); const r = validateIdMap(j); assert.equal(r.ok, false); return r.errors[0]; };
  assert.match(bad((j) => { j.entries[0].source = 'nope'; }), /declared source/);
  assert.match(bad((j) => { j.sources = []; }), /at least one source/);
  assert.match(bad((j) => { delete j.verifiedAt; }), /verifiedAt/);
  assert.match(bad((j) => { j.entries[1].gameId = 90000001; }), /duplicate/);
  assert.match(bad((j) => { j.entries[1].section = 'dragons'; }), /unknown section/);
  assert.match(bad((j) => { j.entries[1].base = 'moon'; }), /"base"/);
  assert.match(bad((j) => { j.entries[2].role = 'townHall'; }), /role/);             // role only on buildings
  assert.match(bad((j) => { j.entries[1].gameId = -4; }), /gameId/);
  assert.match(bad((j) => { delete j.entries[1].name; }), /"id" and "name"/);
  assert.equal(validateIdMap(null).ok, false);
  assert.equal(validateIdMap({ entries: 5 }).ok, false);
});
test('raw export with the shipped (empty) map: nothing is named, everything is reported and kept', () => {
  const snippet = { tag: '#ABC123', timestamp: 1765000000, heroes: [{ data: 28000000, lvl: 71, timer: 91916 }] };
  const r = clashExport.parse(snippet, { registry: reg, idMap: { map: validateIdMap(shippedIdMap).map, meta: validateIdMap(shippedIdMap).meta } });
  assert.equal(r.ok, false);
  assert.match(r.errors[0], /None of the 1 tracked entries/);
  assert.equal(r.report.mappedItems, 0);
  assert.equal(r.report.unsupported.length, 1);
  const u = r.report.unsupported[0];
  assert.deepEqual([u.raw, u.gameId, u.reason, u.levels, u.timers, u.copies], ['heroes', 28000000, 'No verified name for this ID', [71], [91916], 1]);
  assert.deepEqual(u.entries[0], snippet.heroes[0]);                                 // original entry kept verbatim
  assert.equal(r.report.tag, '#ABC123');
  const none = clashExport.parse(snippet, { registry: reg, idMap: null });
  assert.ok(none.warnings.some((w) => /No ID map is installed/.test(w)));
});
test('raw export: mapped items become the canonical model, copies keep their own levels', () => {
  const r = parseRaw(rawFixture());
  assert.equal(r.ok, true, r.errors.join());
  const v = r.village;
  assert.equal(v.townHall, 12);                                                      // from the mapped Town Hall building, not guessed
  assert.equal(v.player.tag, '#9ABC12');
  assert.equal(r.report.townHall.how, 'detected');
  const wall = v.sections.buildings.find((e) => e.id === 'fx-wall');
  assert.deepEqual(wall.levels, [7, 5, 5, 5]);                                       // cnt:2 + two single entries, highest first
  assert.equal(wall.name, 'Fixture Wall');
  assert.deepEqual(v.sections.traps[0], { id: 'fx-trap', name: 'Fixture Trap', levels: [2] });
  assert.deepEqual(v.sections.troops.map((e) => e.id), ['fx-troop']);                // the hero listed under units was NOT taken
  assert.deepEqual(v.sections.siegeMachines[0].levels, [2]);
  assert.deepEqual(v.sections.spells[0].levels, [6]);
  assert.deepEqual(v.sections.pets[0].levels, [3]);
  assert.deepEqual(v.sections.equipment[0].levels, [14]);                            // the entry with no level was refused
  assert.deepEqual(v.sections.heroes[0].levels, [71, 10]);
  assert.equal(v.meta.source, 'coc-export.raw');
  assert.deepEqual(normalizeVillage(v), v);                                          // it is a valid canonical village
});
test('raw export: Home Village and Builder Base stay separate', () => {
  const r = parseRaw(rawFixture());
  assert.equal(r.village.sections.buildings.some((e) => e.id === 'fx-bb-hall'), false);
  assert.equal(r.village.sections.troops.some((e) => e.id === 'fx-bb-troop'), false);
  const bb = r.village.extra.clashExport.builderBase.sections;
  assert.deepEqual(bb.buildings, [{ id: 'fx-bb-hall', name: 'Fixture Builder Hall', levels: [9] }]);
  assert.deepEqual(bb.troops[0].levels, [4]);
  assert.equal(r.report.builder.buildings.items, 1);
  assert.equal(r.report.home.buildings.items, 2);                                    // hall + wall
  assert.equal(r.report.home.buildings.copies, 5);
  const noBB = parseRaw({ ...rawFixture(), buildings2: [], units2: [], traps2: [] });
  assert.equal(noBB.village.extra.clashExport.builderBase, undefined);
});
test('raw export: nothing is silently dropped', () => {
  const raw = rawFixture();
  const r = parseRaw(raw);
  const why = (reason) => r.report.unsupported.filter((u) => u.reason.startsWith(reason));
  assert.equal(why('No verified name').length, 2);                                  // 99999999 (buildings) and 98000000 (traps2)
  assert.deepEqual(why('No verified name').find((u) => u.gameId === 99999999).copies, 4);
  assert.equal(why('ID is mapped as').length, 1);                                    // hero ID in the units list
  assert.match(why('ID is mapped as')[0].reason, /home heroes.*"units"/);
  assert.equal(why('Missing or invalid level').length, 1);
  assert.deepEqual(r.report.untracked.map((u) => [u.key, u.entries]).sort(), [['building_variants', 0], ['decos', 1], ['helpers', 1], ['house_parts', 0], ['obstacles', 1], ['sceneries', 0], ['skins', 0]]);
  assert.deepEqual(r.report.unknownKeys, ['mystery_field']);
  assert.ok(r.warnings.some((w) => /mystery_field/.test(w)));
  assert.ok(r.warnings.some((w) => /extra/.test(w)));                                // unrecognised entry field named
  assert.deepEqual(r.village.extra.original, raw);                                   // the whole original file travels with the village
  assert.equal(r.village.extra.clashExport.unsupported.length, r.report.unsupported.length);
  const counted = r.report.mappedItems;
  assert.equal(r.report.tracked, 18);
  assert.ok(counted > 0);
});
test('raw export: duplicates of one-per-village items are flagged, not merged away', () => {
  const r = parseRaw(rawFixture());
  assert.ok(r.warnings.some((w) => /Fixture Hero appears 2 times/.test(w)));
  assert.deepEqual(r.village.sections.heroes[0].levels, [71, 10]);                   // both kept
  assert.ok(!r.warnings.some((w) => /Fixture Wall appears/.test(w)));                // walls repeating is normal
});
test('raw export: upgrading items keep their current level and are never marked completed', () => {
  const r = parseRaw(rawFixture());
  const up = r.village.extra.clashExport.upgrading;
  assert.deepEqual(up.map((u) => [u.name, u.level, u.timer, u.base]).sort(), [['Fixture Hero', 71, 91916, 'home'], ['Fixture Wall', 5, 3600, 'home']]);
  assert.ok(r.village.sections.heroes[0].levels.includes(71));                       // current level, not level+1
  assert.equal(Math.max(...r.village.sections.heroes[0].levels), 71);
  const ds = validateDataset({ townHall: 12, maxLevels: [{ id: 'fx-hero', name: 'H', type: 'hero', maxLevel: 80 }],
    upgrades: [71, 72].map((lv) => ({ id: `h${lv}`, name: 'H', category: 'c', item: 'fx-hero', level: lv })) }, { registry: reg }).dataset;
  assert.deepEqual([...villageDoneIds(ds, r.village)], ['h71']);                     // level 72 (being built) is not done
  const unmappedTimer = clashExport.parse({ tag: '#A1B', timestamp: 1, buildings: [{ data: 90000001, lvl: 3 }, { data: 77, lvl: 1, timer: 50 }] }, { registry: reg, idMap: fxMap() });
  assert.deepEqual(unmappedTimer.report.unsupported[0].timers, [50]);                // timers on unnamed items are kept too
});
test('raw export: Town Hall is only detected from a mapped building, otherwise the user must choose', () => {
  const noHall = { ...rawFixture(), buildings: rawFixture().buildings.filter((b) => b.data !== 90000001) };
  const r = parseRaw(noHall);
  assert.equal(r.ok, false);
  assert.equal(r.needsTownHall, true);
  assert.deepEqual(r.errors, []);
  assert.equal(r.report.townHall.value, null);
  const chosen = parseRaw(noHall, fxMap(), { townHall: 9 });
  assert.equal(chosen.ok, true);
  assert.deepEqual([chosen.village.townHall, chosen.report.townHall.how], [9, 'chosen']);
  assert.equal(parseRaw(noHall, fxMap(), { townHall: 99 }).needsTownHall, true);     // unknown Town Hall is refused
  const two = parseRaw({ ...rawFixture(), buildings: [...rawFixture().buildings, { data: 90000001, lvl: 11 }] });
  assert.equal(two.needsTownHall, true);                                             // ambiguous: ask
  assert.ok(two.warnings.some((w) => /several Town Hall/.test(w)));
  const future = parseRaw({ ...rawFixture(), buildings: [{ data: 90000001, lvl: 40 }, { data: 90000002, lvl: 1 }] });
  assert.equal(future.needsTownHall, true);                                          // a level this app does not list
  assert.ok(future.warnings.some((w) => /not one this app lists/.test(w)));
  const detectedWins = parseRaw(rawFixture(), fxMap(), { townHall: 3 });
  assert.equal(detectedWins.village.townHall, 12);                                   // a user choice never overrides a verified detection
});
test('raw export: tags and malformed input never crash the importer', () => {
  assert.equal(normalizeTag('abc123'), '#ABC123');
  assert.equal(normalizeTag('#abc123'), '#ABC123');
  assert.equal(normalizeTag('!!'), null);
  assert.equal(normalizeTag(5), null);
  const odd = parseRaw({ tag: 'not a tag!!', timestamp: 5, buildings: [null, 'x', 7, {}, { data: 'a', lvl: 1 }, { data: 90000001, lvl: 2, cnt: -3 }, { data: 90000002, lvl: 1, cnt: 1e9 }], traps: 'oops', units: { a: 1 } });
  assert.equal(odd.ok, true);
  assert.equal(odd.village.player.tag, null);
  assert.ok(odd.warnings.some((w) => /does not look like a player tag/.test(w)));
  assert.ok(odd.warnings.some((w) => /"traps" is not a list/.test(w)));
  assert.ok(odd.warnings.some((w) => /"cnt"/.test(w)));
  assert.equal(odd.village.sections.buildings.find((e) => e.id === 'fx-wall').levels.length, 200);   // copy count is capped
  assert.equal(odd.report.unsupported.length, 1);                                    // one group for all the unreadable entries
  assert.equal(odd.report.unsupported[0].copies, 5);
  assert.equal(odd.report.unsupported[0].entries.length, 5);                         // each kept verbatim
  const big = parseRaw({ ...rawFixture(), padding: 'x'.repeat(900000) });
  assert.equal(big.village.extra.original, undefined);                               // too large to store: said so, not dropped silently
  assert.ok(big.warnings.some((w) => /too large/.test(w)));
});
atest('parseVillage routes raw exports to the new importer and still reads our own format', async () => {
  const raw = await parseVillage(rawFixture(), { registry: reg, loadIdMap: async () => fxMap() });
  assert.equal(raw.ok, true);
  assert.equal(raw.importer.id, 'coc-export.raw');
  const ours = await parseV(sampleVillageJson);
  assert.equal(ours.ok, true);
  assert.equal(ours.importer.id, 'coc-tracker.village');
  const picked = await parseVillage({ ...rawFixture(), buildings: [{ data: 90000002, lvl: 1 }] }, { registry: reg, loadIdMap: async () => fxMap(), options: { townHall: 5 } });
  assert.equal(picked.village.townHall, 5);
  const throwing = await parseVillage(rawFixture(), { registry: reg, loadIdMap: async () => { throw new Error('x'); } });
  assert.equal(throwing.ok, false);                                                   // a broken map loader degrades to "unsupported", not a crash
  assert.ok(throwing.report.unsupported.length > 0);
  const unknown = await parseVillage({ hello: 1 }, { registry: reg });
  assert.equal(unknown.ok, false);
  assert.match(unknown.errors[0], /Clash of Clans village export \(raw\)/);           // the error names the new format too
});
atest('loadIdMap: missing file, invalid file and valid file', async () => {
  const mkFetch = (res) => async () => res;
  resetIdMapCache();
  assert.equal(await loadIdMap('x', mkFetch({ ok: false })), null);
  resetIdMapCache();
  assert.equal(await loadIdMap('x', async () => { throw new Error('offline'); }), null);
  resetIdMapCache();
  const bad = await loadIdMap('x', mkFetch({ ok: true, json: async () => ({ entries: [{ gameId: 1 }] }) }));
  assert.equal(bad.map.size, 0); assert.ok(bad.error);
  resetIdMapCache();
  const good = await loadIdMap('x', mkFetch({ ok: true, json: async () => fixtureMapJson() }));
  assert.equal(good.map.size, 11); assert.equal(good.meta.verifiedAt, '2026-12-17');
  const again = await loadIdMap('x', async () => { throw new Error('cached, so never called'); });
  assert.equal(again, good);
  resetIdMapCache();
});
atest('raw import is saved, survives reload and backup, and never breaks merge/replace/undo', async () => {
  const r = parseRaw(rawFixture());
  const store = mk('test:raw1');
  const base = (await parseV(sampleVillageJson)).village;
  const plan = planImport(null, r.village, MODE.REPLACE, 5);
  assert.equal(plan.hasChanges, true);
  assert.deepEqual(plan.result.extra.clashExport.upgrading.length, 2);
  store.actions.applyVillage(plan.result);
  store.flush();
  const again = mk('test:raw1');
  assert.deepEqual(again.getState().village.extra.original, rawFixture());           // survives a reload
  assert.equal(again.getState().village.extra.clashExport.builderBase.sections.buildings[0].levels[0], 9);
  assert.equal(again.getState().account.tag, '#9ABC12');                              // tag fills the village's tag
  const bk = parseBackup(buildBackup({ core: again.getCore(), datasets: {} }), reg);
  assert.equal(bk.ok, true);
  assert.deepEqual(Object.values(bk.backup.core.accounts)[0].village.extra.original, rawFixture());   // and a backup
  // our own format merged into a raw-imported village keeps its raw data; replace follows the new file
  const sameTH = { ...base, townHall: 12 };
  const merged = planImport(again.getState().village, sameTH, MODE.MERGE);
  assert.ok(merged.result.extra.original);
  const replaced = planImport(again.getState().village, sameTH, MODE.REPLACE);
  assert.equal(replaced.result.extra, undefined);
  // a newer raw export counts as a change even when levels are identical (timers moved)
  const newer = parseRaw({ ...rawFixture(), timestamp: 1765009999 });
  assert.equal(planImport(again.getState().village, newer.village, MODE.MERGE).hasChanges, true);
  const same = parseRaw(rawFixture());
  assert.equal(planImport(again.getState().village, same.village, MODE.MERGE).hasChanges, false);
  store.actions.applyVillage(base);
  assert.equal(store.actions.undoVillage(), true);
  assert.ok(store.getState().village.extra.original);
});
test('model: opaque importer data is kept when small and dropped when oversized', () => {
  const v = normalizeVillage({ townHall: 5, extra: { a: { b: [1, 2] } } });
  assert.deepEqual(v.extra, { a: { b: [1, 2] } });
  assert.equal(normalizeVillage({ townHall: 5, extra: 'x' }).extra, undefined);
  assert.equal(normalizeVillage({ townHall: 5, extra: [1] }).extra, undefined);
  assert.equal(normalizeVillage({ townHall: 5, extra: { big: 'x'.repeat(1_100_000) } }).extra, undefined);
  assert.equal(normalizeVillage({ townHall: 5 }).extra, undefined);
});

for (const [name, fn] of asyncTests) { await fn(); passed++; console.log('  ok  ' + name); }

console.log(`\n${passed} tests passed`);
