// Importer/exporter for the CoC Tracker village JSON format ("coc-tracker.village", v1).
//
// This is OUR OWN format. It is NOT the official Clash of Clans API format and makes no
// claim to match it. See docs/village-format.md. Other sources get their own module next
// to this one and are registered in ./index.js.
//
// Importer contract (shared by every format module):
//   id, label
//   detect(raw)      -> boolean       can this module read the parsed JSON?
//   townHallOf(raw)  -> number|null   optional hint, lets the caller load max-level data first
//   parse(raw, ctx)  -> { ok, errors, warnings, village }   (village = canonical model)
//   serialize(village, meta?) -> plain object   (optional: only for formats we can write)
// ctx = { registry, maxLevels }   maxLevels: Map("type:id" -> max) or null when unknown.

import { SECTIONS, HERO_LINKED, emptyVillage, emptyPlayer, isLevel, sortDesc, MAX_LEVEL } from '../model.js';
import { titleCase } from '../../data/schema.js';

export const FORMAT_ID = 'coc-tracker.village';
export const FORMAT_VERSION = 1;

const MAX_MESSAGES = 25;
const MAX_INSTANCES = 200;
const ENTRY_KEYS = new Set(['id', 'name', 'level', 'levels', 'hero']);
const TOP_KEYS = new Set(['format', 'formatVersion', 'exportedAt', 'source', 'sample', 'player', 'townHall', ...SECTIONS.map((s) => s.key)]);
const ignorable = (k) => k.startsWith('$') || k.startsWith('_'); // "$comment" style keys

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;

function parsePlayer(raw, err, warn) {
  const player = emptyPlayer();
  if (raw == null) return player;
  if (!isObj(raw)) { err('"player" must be an object.'); return player; }

  if (raw.name != null) {
    if (typeof raw.name !== 'string' || raw.name.length > 60) err('"player.name" must be text of at most 60 characters.');
    else player.name = raw.name.trim();
  }
  if (raw.tag != null) {
    if (typeof raw.tag !== 'string') err('"player.tag" must be text.');
    else {
      const t = `#${raw.tag.trim().replace(/^#/, '').toUpperCase()}`;
      if (!/^#[0-9A-Z]{3,15}$/.test(t)) warn(`"player.tag" (${raw.tag}) doesn't look like a player tag. It was kept as written.`);
      player.tag = /^#[0-9A-Z]{3,15}$/.test(t) ? t : raw.tag.trim();
    }
  }
  if (raw.experienceLevel != null) {
    if (!isLevel(raw.experienceLevel)) err(`"player.experienceLevel" must be an integer from 1 to ${MAX_LEVEL}.`);
    else player.experienceLevel = raw.experienceLevel;
  }
  if (raw.clanName != null) {
    if (typeof raw.clanName !== 'string' || raw.clanName.length > 60) err('"player.clanName" must be text of at most 60 characters.');
    else player.clanName = raw.clanName.trim() || null;
  }
  return player;
}

function parseLevels(e, where, err) {
  const hasOne = e.level !== undefined;
  const hasMany = e.levels !== undefined;
  if (hasOne === hasMany) { err(`${where} needs exactly one of "level" or "levels".`); return null; }
  if (hasOne) {
    if (!isLevel(e.level)) { err(`${where} "level" must be an integer from 1 to ${MAX_LEVEL}.`); return null; }
    return [e.level];
  }
  if (!Array.isArray(e.levels) || e.levels.length === 0 || e.levels.length > MAX_INSTANCES || !e.levels.every(isLevel)) {
    err(`${where} "levels" must be a list of 1 to ${MAX_INSTANCES} integers (each 1 to ${MAX_LEVEL}).`);
    return null;
  }
  return sortDesc(e.levels);
}

function parse(raw, { registry, maxLevels = null } = {}) {
  const errors = [];
  const warnings = [];
  const err = (m) => { if (errors.length < MAX_MESSAGES) errors.push(m); };
  const warn = (m) => { if (warnings.length < MAX_MESSAGES) warnings.push(m); };

  if (!isObj(raw)) return { ok: false, errors: ['The file must contain a JSON object.'], warnings };
  if (raw.format !== FORMAT_ID) err(`"format" must be "${FORMAT_ID}".`);

  if (!Number.isInteger(raw.formatVersion) || raw.formatVersion < 1) err('"formatVersion" must be a positive integer.');
  else if (raw.formatVersion > FORMAT_VERSION) {
    err(`This file uses format version ${raw.formatVersion}, but this app understands up to version ${FORMAT_VERSION}. Update the app to import it.`);
  }

  const th = raw.townHall;
  if (!Number.isInteger(th) || (registry && !registry.has(th))) {
    err(`"townHall" must be one of the known Town Halls${registry ? ` (${registry.levels.join(', ')})` : ''}.`);
  }

  const player = parsePlayer(raw.player, err, warn);
  const village = emptyVillage(th);
  village.player = player;
  village.meta = { source: FORMAT_ID, importedAt: null, sample: raw.sample === true };

  const ignored = new Set();
  let checked = 0;
  let unverified = 0;
  const heroIds = new Set();

  for (const s of SECTIONS) {
    const list = raw[s.key];
    if (list == null) continue;
    if (!Array.isArray(list)) { err(`"${s.key}" must be an array.`); continue; }

    const seen = new Set();
    list.forEach((e, i) => {
      const where = `${s.key}[${i}]`;
      if (!isObj(e)) return err(`${where} must be an object.`);
      if (!isStr(e.id)) return err(`${where} needs a non-empty "id".`);
      if (e.id.length > 80) return err(`${where} "id" is longer than 80 characters.`);
      if (seen.has(e.id)) return err(`${where}: duplicate id "${e.id}" in "${s.key}". Use "levels" for several copies of one item.`);
      seen.add(e.id);
      if (e.name != null && (typeof e.name !== 'string' || e.name.length > 80)) return err(`${where} ("${e.id}") "name" must be text of at most 80 characters.`);

      const levels = parseLevels(e, `${where} ("${e.id}")`, err);
      if (!levels) return;

      for (const k of Object.keys(e)) {
        if (ENTRY_KEYS.has(k) || ignorable(k)) continue;
        ignored.add(k);
      }

      if (maxLevels && maxLevels.size) {
        const max = maxLevels.get(`${s.type}:${e.id}`);
        if (max == null) unverified++;
        else {
          checked++;
          if (levels[0] > max) err(`${where} ("${e.id}") level ${levels[0]} exceeds the max level ${max} at Town Hall ${th}.`);
        }
      }

      const entry = { id: e.id, name: isStr(e.name) ? e.name.trim() : titleCase(e.id), levels };
      if (e.hero != null) {
        if (!HERO_LINKED.includes(s.key)) ignored.add('hero');
        else if (!isStr(e.hero)) err(`${where} ("${e.id}") "hero" must be a hero id.`);
        else entry.hero = e.hero.trim();
      }
      if (s.key === 'heroes') heroIds.add(e.id);
      village.sections[s.key].push(entry);
    });
  }

  for (const key of HERO_LINKED) {
    for (const e of village.sections[key]) {
      if (e.hero && !heroIds.has(e.hero)) warn(`${key} item "${e.id}" refers to hero "${e.hero}", which is not in this file's "heroes".`);
    }
  }

  const extraTop = Object.keys(raw).filter((k) => !TOP_KEYS.has(k) && !ignorable(k));
  if (extraTop.length) warn(`Unknown top-level field(s) ignored: ${extraTop.slice(0, 6).join(', ')}.`);
  if (ignored.size) warn(`Unknown item field(s) ignored: ${[...ignored].slice(0, 6).join(', ')}.`);

  if (!maxLevels) warn(`Max levels were not verified: there is no upgrade data for Town Hall ${th} yet.`);
  else if (!maxLevels.size) warn(`Max levels were not verified: the Town Hall ${th} data has no max-level list.`);
  else if (unverified) warn(`${unverified} item(s) have no max-level data and were not range-checked (${checked} checked).`);

  const empty = SECTIONS.every((s) => village.sections[s.key].length === 0);
  if (empty && !errors.length) warn('The file contains no items.');

  return errors.length ? { ok: false, errors, warnings } : { ok: true, errors, warnings, village };
}

function serialize(village, { exportedAt = new Date().toISOString(), appName = 'CoC Upgrade Tracker' } = {}) {
  const out = {
    format: FORMAT_ID,
    formatVersion: FORMAT_VERSION,
    exportedAt,
    source: { name: `${appName} export`, note: 'Custom format. Not the official Clash of Clans API format.' },
  };
  if (village.meta?.sample) out.sample = true;

  const p = {};
  if (village.player.name) p.name = village.player.name;
  if (village.player.tag) p.tag = village.player.tag;
  if (village.player.experienceLevel) p.experienceLevel = village.player.experienceLevel;
  if (village.player.clanName) p.clanName = village.player.clanName;
  out.player = p;
  out.townHall = village.townHall;

  for (const s of SECTIONS) {
    out[s.key] = village.sections[s.key].map((e) => {
      const o = { id: e.id, name: e.name };
      if (e.levels.length === 1) o.level = e.levels[0]; else o.levels = [...e.levels];
      if (e.hero) o.hero = e.hero;
      return o;
    });
  }
  return out;
}

export const trackerJson = {
  id: FORMAT_ID,
  label: `CoC Tracker village JSON v${FORMAT_VERSION}`,
  detect: (raw) => isObj(raw) && raw.format === FORMAT_ID,
  townHallOf: (raw) => (Number.isInteger(raw?.townHall) ? raw.townHall : null),
  parse,
  serialize,
};
