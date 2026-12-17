// Canonical village model: the app's own, format-independent representation.
// Importers translate FROM a file format INTO this; exporters translate back.
// Nothing here knows about any particular file format or about official game data.
//
//   Village = {
//     townHall: number,
//     player:   { name, tag, experienceLevel, clanName },
//     sections: { buildings: Entry[], traps: Entry[], … },
//     meta:     { source, importedAt, sample },
//     extra?:   opaque importer data (see formats/clashExport.js), kept as-is
//   }
//   Entry = { id, name, levels: number[] (descending, one per instance), hero? }

/** `type` links a section to dataset item types (data/townhalls.json "itemTypes"). */
export const SECTIONS = Object.freeze([
  { key: 'buildings', type: 'building', label: 'Buildings' },
  { key: 'traps', type: 'trap', label: 'Traps' },
  { key: 'heroes', type: 'hero', label: 'Heroes' },
  { key: 'troops', type: 'troop', label: 'Troops' },
  { key: 'spells', type: 'spell', label: 'Spells' },
  { key: 'pets', type: 'pet', label: 'Pets' },
  { key: 'siegeMachines', type: 'siege', label: 'Siege machines' },
  { key: 'equipment', type: 'equipment', label: 'Hero equipment' },
]);

/** Sections whose entries may name the hero they belong to. */
export const HERO_LINKED = Object.freeze(['pets', 'equipment']);

export const MAX_LEVEL = 999;
export const EXTRA_MAX_CHARS = 1_000_000;
export const PLAYER_FIELDS = Object.freeze(['name', 'tag', 'experienceLevel', 'clanName']);

export const isLevel = (n) => Number.isInteger(n) && n >= 1 && n <= MAX_LEVEL;
const str = (v) => (typeof v === 'string' ? v.trim() : '');
export const sortDesc = (levels) => [...levels].sort((a, b) => b - a);

export function emptyPlayer() {
  return { name: '', tag: null, experienceLevel: null, clanName: null };
}

export function emptyVillage(townHall) {
  return {
    townHall,
    player: emptyPlayer(),
    sections: Object.fromEntries(SECTIONS.map((s) => [s.key, []])),
    meta: { source: 'manual', importedAt: null, sample: false },
  };
}

/** Lenient clean-up used when reading a saved village back from storage. Returns null if unusable. */
export function normalizeVillage(raw) {
  if (!raw || typeof raw !== 'object' || !Number.isInteger(raw.townHall)) return null;
  const v = emptyVillage(raw.townHall);

  const p = raw.player && typeof raw.player === 'object' ? raw.player : {};
  v.player = {
    name: str(p.name),
    tag: str(p.tag) || null,
    experienceLevel: isLevel(p.experienceLevel) ? p.experienceLevel : null,
    clanName: str(p.clanName) || null,
  };

  for (const s of SECTIONS) {
    const list = Array.isArray(raw.sections?.[s.key]) ? raw.sections[s.key] : [];
    const seen = new Set();
    for (const e of list) {
      if (!e || typeof e.id !== 'string' || !e.id || seen.has(e.id)) continue;
      const levels = Array.isArray(e.levels) ? e.levels.filter(isLevel) : [];
      if (!levels.length) continue;
      seen.add(e.id);
      const entry = { id: e.id, name: str(e.name) || e.id, levels: sortDesc(levels) };
      if (HERO_LINKED.includes(s.key) && str(e.hero)) entry.hero = str(e.hero);
      v.sections[s.key].push(entry);
    }
  }

  // Importer-specific data that must survive a reload and a backup (e.g. the raw export and its
  // unsupported entries). Opaque to the rest of the app; size-capped so storage cannot be flooded.
  if (raw.extra && typeof raw.extra === 'object' && !Array.isArray(raw.extra)) {
    try {
      const json = JSON.stringify(raw.extra);
      if (json.length <= EXTRA_MAX_CHARS) v.extra = JSON.parse(json);
    } catch { /* not serialisable: dropped */ }
  }

  const m = raw.meta && typeof raw.meta === 'object' ? raw.meta : {};
  v.meta = {
    source: str(m.source) || 'unknown',
    importedAt: Number.isFinite(m.importedAt) ? m.importedAt : null,
    sample: m.sample === true,
  };
  return v;
}

/** "12" for one instance, "5×12, 11" for several. */
export function formatLevels(levels) {
  const groups = [];
  for (const l of levels) {
    const g = groups[groups.length - 1];
    if (g && g.level === l) g.n++; else groups.push({ level: l, n: 1 });
  }
  return groups.map((g) => (g.n > 1 ? `${g.n}×${g.level}` : String(g.level))).join(', ');
}

/** Per-section tallies: entries (distinct items) and instances (copies). */
export function countItems(village) {
  return SECTIONS.map((s) => {
    const list = village?.sections?.[s.key] ?? [];
    return { key: s.key, label: s.label, entries: list.length, instances: list.reduce((n, e) => n + e.levels.length, 0) };
  });
}

export const totalEntries = (village) => countItems(village).reduce((n, c) => n + c.entries, 0);
