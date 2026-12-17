// Import planning: a PURE function that compares the saved village with an incoming one
// and returns exactly what would change, without changing anything. The preview shows
// this plan; only "Apply" commits plan.result to the store.
//
// Modes
//   replace: the saved village becomes the incoming one. Items missing from the file are removed.
//   merge:   keeps everything saved. Adds new items and raises levels; never lowers or removes.
//            Instances of one item are compared position by position (highest first).
//            Merge requires the same Town Hall.

import { SECTIONS, PLAYER_FIELDS, emptyPlayer } from './model.js';

export const MODE = Object.freeze({ MERGE: 'merge', REPLACE: 'replace' });

const sameLevels = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

/** 'same' | 'up' | 'down' | 'mixed' (lists are compared position by position, missing = 0). */
export function compareLevels(from, to) {
  let up = false;
  let down = false;
  const n = Math.max(from.length, to.length);
  for (let i = 0; i < n; i++) {
    const f = from[i] ?? 0;
    const t = to[i] ?? 0;
    if (t > f) up = true;
    if (t < f) down = true;
  }
  return up && down ? 'mixed' : up ? 'up' : down ? 'down' : 'same';
}

export function mergeLevels(a, b) {
  const n = Math.max(a.length, b.length);
  return Array.from({ length: n }, (_, i) => Math.max(a[i] ?? 0, b[i] ?? 0));
}

const isEmpty = (v) => v == null || v === '';
const withHero = (entry, hero) => (hero ? { ...entry, hero } : entry);

export function planImport(existing, incoming, mode, now = Date.now()) {
  const hasExisting = !!existing;
  const effective = hasExisting ? mode : MODE.REPLACE;

  const plan = {
    mode: effective,
    hasExisting,
    blocked: null,
    requiresConfirm: hasExisting && effective === MODE.REPLACE,
    thChange: null,
    player: { changes: [], kept: [] },
    sections: [],
    totals: { added: 0, upgraded: 0, lowered: 0, keptHigher: 0, removed: 0, unchanged: 0 },
    hasChanges: false,
    result: null,
  };

  if (effective !== MODE.MERGE && effective !== MODE.REPLACE) {
    plan.blocked = 'Choose how to import: replace or merge.';
    return plan;
  }
  if (effective === MODE.MERGE && existing.townHall !== incoming.townHall) {
    plan.blocked = `Merge needs the same Town Hall. Your village is Town Hall ${existing.townHall} and the file is Town Hall ${incoming.townHall}. Choose Replace to switch.`;
    return plan;
  }

  const merge = effective === MODE.MERGE;
  const result = {
    townHall: incoming.townHall,
    player: { ...emptyPlayer() },
    sections: {},
    meta: {
      source: incoming.meta.source,
      importedAt: now,
      sample: merge ? !!(existing.meta?.sample && incoming.meta.sample) : !!incoming.meta.sample,
    },
  };

  // Importer data (raw export, builder base, timers, unsupported entries) follows the newest import.
  const extra = incoming.extra ?? (merge ? existing?.extra : undefined);
  if (extra) result.extra = extra;

  // Player
  if (!hasExisting || !merge) {
    result.player = { ...incoming.player };
    if (hasExisting) {
      for (const f of PLAYER_FIELDS) {
        if ((existing.player[f] ?? null) !== (incoming.player[f] ?? null) && !(isEmpty(existing.player[f]) && isEmpty(incoming.player[f]))) {
          plan.player.changes.push({ field: f, from: existing.player[f], to: incoming.player[f] });
        }
      }
    }
  } else {
    for (const f of PLAYER_FIELDS) {
      const ex = existing.player[f];
      const inc = incoming.player[f];
      result.player[f] = ex ?? null;
      if (isEmpty(ex) && !isEmpty(inc)) {
        result.player[f] = inc;
        plan.player.changes.push({ field: f, from: ex, to: inc });
      } else if (!isEmpty(ex) && !isEmpty(inc) && ex !== inc) {
        plan.player.kept.push({ field: f, existing: ex, incoming: inc });
      }
    }
    if (result.player.name == null) result.player.name = '';
  }

  if (hasExisting && existing.townHall !== incoming.townHall) {
    plan.thChange = { from: existing.townHall, to: incoming.townHall };
  }

  // Items
  for (const s of SECTIONS) {
    const ex = existing?.sections[s.key] ?? [];
    const inc = incoming.sections[s.key];
    const exMap = new Map(ex.map((e) => [e.id, e]));
    const inMap = new Map(inc.map((e) => [e.id, e]));
    const sec = { key: s.key, label: s.label, added: [], changed: [], kept: [], removed: [], same: 0 };
    const out = [];

    if (!merge) {
      for (const e of inc) {
        const old = exMap.get(e.id);
        if (!old) sec.added.push(e);
        else {
          const dir = compareLevels(old.levels, e.levels);
          if (dir === 'same') sec.same++;
          else sec.changed.push({ id: e.id, name: e.name, from: old.levels, to: e.levels, dir });
        }
        out.push(e);
      }
      for (const e of ex) if (!inMap.has(e.id)) sec.removed.push(e);
    } else {
      for (const e of ex) {
        const inn = inMap.get(e.id);
        if (!inn) { out.push(e); sec.same++; continue; }
        const merged = mergeLevels(e.levels, inn.levels);
        out.push(withHero({ id: e.id, name: e.name, levels: merged }, e.hero ?? inn.hero));
        if (sameLevels(e.levels, merged)) sec.same++;
        else sec.changed.push({ id: e.id, name: e.name, from: e.levels, to: merged, dir: 'up' });
        const lower = compareLevels(e.levels, inn.levels);
        if (lower === 'down' || lower === 'mixed') sec.kept.push({ id: e.id, name: e.name, existing: e.levels, incoming: inn.levels });
      }
      for (const e of inc) if (!exMap.has(e.id)) { sec.added.push(e); out.push(e); }
    }

    result.sections[s.key] = out;
    plan.sections.push(sec);

    const t = plan.totals;
    t.added += sec.added.length;
    t.removed += sec.removed.length;
    t.unchanged += sec.same;
    t.keptHigher += sec.kept.length;
    for (const c of sec.changed) { if (c.dir === 'up') t.upgraded++; else t.lowered++; }
  }

  const t = plan.totals;
  plan.hasChanges = !hasExisting || t.added + t.upgraded + t.lowered + t.removed > 0
    || plan.player.changes.length > 0 || !!plan.thChange
    || (!!incoming.extra && JSON.stringify(incoming.extra) !== JSON.stringify(existing?.extra));
  plan.result = result;
  return plan;
}
