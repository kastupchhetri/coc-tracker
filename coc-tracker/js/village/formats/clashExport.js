// Importer for the RAW Clash of Clans village export (numeric IDs: tag, timestamp, buildings, units, …).
// Not our own format and not the official API. See docs/clash-export.md.
//
// Rules this module follows:
//  * Item names come ONLY from the ID map (./idMap.js). An ID with no verified entry is reported as
//    unsupported and kept; it is never guessed.
//  * Nothing is dropped silently: unmapped entries, untracked sections, unknown top-level fields and
//    unrecognised entry fields are all reported, and the original JSON is kept with the village.
//  * An item that has a `timer` is mid-upgrade. Its `lvl` is the level it has NOW, so the pending
//    level is never counted as done. Timers are recorded, not interpreted as completions.
//  * The Town Hall is read from a mapped building with role "townHall". If that is missing or
//    ambiguous the importer asks for it (ok:false, needsTownHall:true).
import { SECTIONS, emptyVillage, isLevel, sortDesc } from '../model.js';

export const FORMAT_ID = 'coc-export.raw';
const ORIGINAL_MAX_CHARS = 800_000;
const MAX_COPIES = 200;
const MAX_MESSAGES = 25;

/** Raw list -> canonical section + base. `*2` lists are taken to be the Builder Base (see docs). */
export const TRACKED = Object.freeze([
  ['buildings', 'buildings', 'home'], ['traps', 'traps', 'home'], ['units', 'troops', 'home'],
  ['siege_machines', 'siegeMachines', 'home'], ['heroes', 'heroes', 'home'], ['spells', 'spells', 'home'],
  ['pets', 'pets', 'home'], ['equipment', 'equipment', 'home'],
  ['buildings2', 'buildings', 'builder'], ['traps2', 'traps', 'builder'], ['units2', 'troops', 'builder'], ['heroes2', 'heroes', 'builder'],
].map(([raw, section, base]) => Object.freeze({ raw, section, base })));
/** Present in the export but not part of upgrade tracking. Counted and preserved, never interpreted. */
export const UNTRACKED = Object.freeze(['helpers', 'decos', 'obstacles', 'house_parts', 'skins', 'building_variants', 'sceneries', 'boosts']);
const KNOWN_TOP = new Set(['tag', 'timestamp', ...TRACKED.map((t) => t.raw), ...UNTRACKED]);
const KNOWN_ENTRY = new Set(['data', 'lvl', 'cnt', 'timer']);
const REPEATABLE = new Set(['buildings', 'traps']);   // several copies are normal; elsewhere duplicates are flagged

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const typeOf = (sectionKey) => SECTIONS.find((s) => s.key === sectionKey).type;
const emptySections = () => Object.fromEntries(SECTIONS.map((s) => [s.key, []]));

export function normalizeTag(tag) {
  if (typeof tag !== 'string') return null;
  const t = `#${tag.trim().replace(/^#/, '').toUpperCase()}`;
  return /^#[0-9A-Z]{3,15}$/.test(t) ? t : null;
}

function detect(raw) {
  return !!isObj(raw) && raw.format == null && typeof raw.tag === 'string' && Number.isFinite(raw.timestamp)
    && [...TRACKED.map((t) => t.raw), ...UNTRACKED].some((k) => Array.isArray(raw[k]));
}

function parse(raw, { registry, maxLevels = null, idMap = null, options = {} } = {}) {
  const warnings = [];
  const warn = (m) => { if (warnings.length < MAX_MESSAGES) warnings.push(m); };
  const map = idMap?.map ?? new Map();
  const tag = normalizeTag(raw.tag);
  if (!tag) warn(`The tag "${raw.tag}" does not look like a player tag. It was kept as written.`);

  const sections = { home: emptySections(), builder: emptySections() };
  const buckets = new Map();               // `${base}|${section}|${id}` -> entry
  const unsupported = [];                   // { raw, base, gameId, reason, levels[], copies, timers[], entries[] }
  const upgrading = [];
  const thLevels = new Set();
  const stray = new Set();
  const over = [];
  let tracked = 0;

  for (const { raw: key, section, base } of TRACKED) {
    const list = raw[key];
    if (list === undefined) continue;
    if (!Array.isArray(list)) { warn(`"${key}" is not a list, so it was kept but not read.`); continue; }

    list.forEach((e) => {
      tracked++;
      const bad = (reason) => {
        const gameId = isObj(e) && Number.isInteger(e.data) ? e.data : null;
        let u = unsupported.find((x) => x.raw === key && x.gameId === gameId && x.reason === reason);
        if (!u) { u = { raw: key, base, gameId, reason, levels: [], copies: 0, timers: [], entries: [] }; unsupported.push(u); }
        u.copies += isObj(e) && Number.isInteger(e.cnt) && e.cnt > 0 ? e.cnt : 1;
        if (isObj(e) && isLevel(e.lvl)) u.levels.push(e.lvl);
        if (isObj(e) && Number.isFinite(e.timer) && e.timer > 0) u.timers.push(e.timer);
        u.entries.push(e);
      };
      if (!isObj(e) || !Number.isInteger(e.data)) return bad('Not a recognisable item entry');
      for (const k of Object.keys(e)) if (!KNOWN_ENTRY.has(k)) stray.add(k);
      if (!isLevel(e.lvl)) return bad('Missing or invalid level');
      const m = map.get(e.data);
      if (!m) return bad('No verified name for this ID');
      if (m.section !== section || m.base !== base) return bad(`ID is mapped as ${m.base} ${m.section}, but appears in "${key}"`);

      let copies = e.cnt === undefined ? 1 : e.cnt;
      if (!Number.isInteger(copies) || copies < 1) { warn(`${m.name}: "cnt" ${JSON.stringify(e.cnt)} is not a positive whole number, so it was counted as 1.`); copies = 1; }
      copies = Math.min(copies, MAX_COPIES);

      const bk = `${base}|${section}|${m.id}`;
      let entry = buckets.get(bk);
      if (!entry) { entry = { id: m.id, name: m.name, levels: [], gameId: e.data }; buckets.set(bk, entry); sections[base][section].push(entry); }
      for (let i = 0; i < copies; i++) entry.levels.push(e.lvl);
      if (maxLevels && base === 'home') {
        const max = maxLevels.get(`${typeOf(section)}:${m.id}`);
        if (max != null && e.lvl > max) over.push(`${m.name} Lv ${e.lvl} (max ${max})`);
      }
      if (Number.isFinite(e.timer) && e.timer > 0) upgrading.push({ base, section, id: m.id, name: m.name, gameId: e.data, level: e.lvl, timer: e.timer });
      if (m.role === 'townHall' && base === 'home') thLevels.add(e.lvl);
    });
  }

  for (const base of ['home', 'builder']) {
    for (const [section, list] of Object.entries(sections[base])) {
      for (const entry of list) {
        entry.levels = sortDesc(entry.levels);
        if (!REPEATABLE.has(section) && entry.levels.length > 1) {
          warn(`${entry.name} appears ${entry.levels.length} times in the ${base === 'home' ? 'Home Village' : 'Builder Base'} ${section} list (levels ${entry.levels.join(', ')}). All were kept as separate copies. Check the file if you expected one.`);
        }
        delete entry.gameId;
      }
    }
  }
  if (over.length) warn(`Above the known max level, kept as in the file: ${over.slice(0, 5).join('; ')}${over.length > 5 ? '…' : ''}.`);
  if (stray.size) warn(`Fields kept in the original file but not interpreted: ${[...stray].slice(0, 8).join(', ')}.`);

  // Town Hall: only from a verified mapping, otherwise the user chooses.
  const th = { value: null, how: null };
  if (thLevels.size === 1 && registry?.has([...thLevels][0])) Object.assign(th, { value: [...thLevels][0], how: 'detected' });
  else {
    if (thLevels.size > 1) warn(`The file has several Town Hall buildings at different levels (${[...thLevels].join(', ')}), so the Town Hall was not auto-detected.`);
    else if (thLevels.size === 1) warn(`Town Hall level ${[...thLevels][0]} is not one this app lists, so it was not auto-detected.`);
    if (Number.isInteger(options.townHall) && registry?.has(options.townHall)) Object.assign(th, { value: options.townHall, how: 'chosen' });
  }

  const untracked = UNTRACKED.filter((k) => Array.isArray(raw[k])).map((k) => ({ key: k, entries: raw[k].length }));
  const unknownKeys = Object.keys(raw).filter((k) => !KNOWN_TOP.has(k));
  if (unknownKeys.length) warn(`Top-level fields kept in the original file but not interpreted: ${unknownKeys.slice(0, 8).join(', ')}.`);
  if (!idMap) warn('No ID map is installed (data/ids/clash-export.json), so no item can be named.');
  else if (!idMap.meta) warn(`The ID map could not be used: ${idMap.error ?? 'invalid file'}.`);

  const mapped = ['home', 'builder'].map((b) => {
    const c = {};
    for (const s of SECTIONS) c[s.key] = { items: sections[b][s.key].length, copies: sections[b][s.key].reduce((n, e) => n + e.levels.length, 0) };
    return c;
  });
  const mappedItems = mapped.reduce((n, c) => n + Object.values(c).reduce((m, x) => m + x.items, 0), 0);
  const report = {
    tag, timestamp: raw.timestamp, townHall: th, tracked, mappedItems,
    home: mapped[0], builder: mapped[1], unsupported, untracked, unknownKeys, upgrading,
    unsupportedCopies: unsupported.reduce((n, u) => n + u.copies, 0),
  };
  const base = { warnings, report };

  if (mappedItems === 0) {
    return { ok: false, ...base, errors: [tracked
      ? `None of the ${tracked} tracked entries could be matched to a verified game item, so there is nothing to import yet. They are listed below and will be kept as soon as a verified ID map is added (data/ids/README.md).`
      : 'This file has no tracked items (buildings, troops, heroes, …).'] };
  }
  if (th.value == null) return { ok: false, needsTownHall: true, errors: [], ...base };

  const village = emptyVillage(th.value);
  village.player.tag = tag;
  village.sections = sections.home;
  village.meta = { source: FORMAT_ID, importedAt: null, sample: false };
  const cx = { tag, timestamp: raw.timestamp, townHall: th, upgrading, unsupported, untracked };
  if (mapped[1] && Object.values(sections.builder).some((l) => l.length)) cx.builderBase = { sections: sections.builder };
  village.extra = { clashExport: cx };
  if (JSON.stringify(raw).length <= ORIGINAL_MAX_CHARS) village.extra.original = raw;
  else warn('The original file is too large to keep a copy with your village. Unsupported entries are still listed with it.');
  return { ok: true, errors: [], village, ...base };
}

export const clashExport = {
  id: FORMAT_ID,
  label: 'Clash of Clans village export (raw)',
  needsIdMap: true,
  detect,
  townHallOf: (_raw, o) => (Number.isInteger(o?.townHall) ? o.townHall : null),   // only a hint once the user has chosen
  parse,
};
