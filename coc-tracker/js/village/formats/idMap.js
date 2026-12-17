// The ID-to-name mapping layer for raw Clash of Clans village exports.
//
// The raw export identifies everything by numeric game ID. This module reads and validates the
// mapping file (data/ids/clash-export.json). The app contains NO built-in IDs: a mapping entry only
// exists if someone added it to that file with a source. See data/ids/README.md.
//
//   { "schemaVersion": 1, "name": "…", "verifiedAt": "YYYY-MM-DD",
//     "sources": [ { "id", "name", "url?", "retrievedAt?" } ],
//     "entries": [ { "gameId": 1000000, "section": "buildings", "base": "home" | "builder",
//                    "id": "item-id-used-in-datasets", "name": "Display name",
//                    "role?": "townHall", "source": "source-id" } ] }
import { SECTIONS } from '../model.js';
import { isIsoDate } from '../../data/schema.js';

export const BASES = Object.freeze(['home', 'builder']);
export const ROLES = Object.freeze(['townHall']);
const SECTION_KEYS = new Set(SECTIONS.map((s) => s.key));
const str = (v) => typeof v === 'string' && v.trim().length > 0;

/** Returns { ok, errors, map: Map(gameId -> entry), meta }. Never throws. */
export function validateIdMap(json) {
  const errors = [];
  const err = (m) => { if (errors.length < 20) errors.push(m); };
  const map = new Map();
  if (!json || typeof json !== 'object' || Array.isArray(json)) return { ok: false, errors: ['The ID map must be a JSON object.'], map, meta: null };
  if (!Array.isArray(json.entries)) return { ok: false, errors: ['The ID map needs an "entries" array.'], map, meta: null };

  const sources = Array.isArray(json.sources) ? json.sources.filter((s) => s && str(s.id) && str(s.name)) : [];
  const sourceIds = new Set(sources.map((s) => s.id));
  if (json.entries.length) {
    if (!sources.length) err('Entries need at least one source in "sources": an unsourced mapping is not accepted.');
    if (!isIsoDate(json.verifiedAt)) err('"verifiedAt" must be a date like 2026-12-17 when there are entries.');
  }

  json.entries.forEach((e, i) => {
    const w = `entries[${i}]`;
    if (!e || typeof e !== 'object') return err(`${w} must be an object.`);
    if (!Number.isInteger(e.gameId) || e.gameId <= 0) return err(`${w} needs a positive integer "gameId".`);
    if (map.has(e.gameId)) return err(`${w}: duplicate gameId ${e.gameId}.`);
    if (!SECTION_KEYS.has(e.section)) return err(`${w} (${e.gameId}) has unknown section "${e.section}".`);
    if (!BASES.includes(e.base)) return err(`${w} (${e.gameId}) "base" must be "home" or "builder".`);
    if (!str(e.id) || !str(e.name)) return err(`${w} (${e.gameId}) needs "id" and "name".`);
    if (e.role != null && (!ROLES.includes(e.role) || e.section !== 'buildings')) return err(`${w} (${e.gameId}) "role" must be one of ${ROLES.join(', ')} and only on buildings.`);
    if (!sourceIds.has(e.source)) return err(`${w} (${e.gameId}) must cite a declared source.`);
    map.set(e.gameId, { gameId: e.gameId, section: e.section, base: e.base, id: e.id.trim(), name: e.name.trim(), role: e.role ?? null, source: e.source });
  });

  if (errors.length) return { ok: false, errors, map: new Map(), meta: null };
  return { ok: true, errors, map, meta: { name: str(json.name) ? json.name : null, verifiedAt: json.verifiedAt ?? null, sources, count: map.size } };
}

let cached = null;
/** Fetch + validate the bundled mapping. Resolves to { map, meta } or null (missing or invalid). */
export async function loadIdMap(path = 'data/ids/clash-export.json', fetchFn = globalThis.fetch) {
  if (cached?.path === path) return cached.value;
  try {
    const res = await fetchFn(path, { cache: 'no-cache' });
    if (!res.ok) return null;
    const v = validateIdMap(await res.json());
    const value = v.ok ? { map: v.map, meta: v.meta } : { map: new Map(), meta: null, error: v.errors[0] };
    cached = { path, value };
    return value;
  } catch { return null; }
}
export const resetIdMapCache = () => { cached = null; };
