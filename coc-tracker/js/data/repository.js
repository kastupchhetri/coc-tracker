// Data access layer. The rest of the app never fetches game data directly.
//
// Resolution order for Town Hall N:
//   1. dataset the user imported (or the sample they loaded)   -> source "imported" | "sample"
//   2. bundled file  data/upgrades/thN.json                    -> source "bundled"
//   3. nothing                                                  -> { dataset: null }
//
// Result shape: { dataset, source, error?, errors? }

import { validateDataset } from './schema.js';
import { readJSON, writeJSON } from '../core/storage.js';

export function createRepository({ dataPath, samplePath, datasetsKey, registry }) {
  const cache = new Map();
  const listeners = new Set();

  const readImports = () => readJSON(datasetsKey, {}) || {};
  const emit = () => { cache.clear(); for (const fn of listeners) fn(); };

  async function resolve(th) {
    const imported = readImports()[th];
    if (imported?.dataset) {
      const v = validateDataset(imported.dataset, { expectedTH: th, registry });
      if (v.ok) return { dataset: v.dataset, source: imported.sample ? 'sample' : 'imported' };
    }

    try {
      const res = await fetch(`${dataPath}/th${th}.json`, { cache: 'no-cache' });
      if (res.status === 404) return { dataset: null, source: null };
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const v = validateDataset(json, { expectedTH: th, registry });
      if (!v.ok) {
        return { dataset: null, source: null, error: `${dataPath}/th${th}.json is invalid: ${v.errors[0]}`, errors: v.errors };
      }
      return { dataset: v.dataset, source: 'bundled' };
    } catch (e) {
      // Network/parse problem: report, but do not cache so a retry can succeed.
      return { dataset: null, source: null, error: `Could not load upgrade data (${e.message}).`, transient: true };
    }
  }

  return {
    /** Synchronous cache lookup (avoids UI flicker when switching back to a loaded TH). */
    peek: (th) => cache.get(th) ?? null,

    async load(th) {
      if (cache.has(th)) return cache.get(th);
      const result = await resolve(th);
      if (!result.transient) cache.set(th, result);
      return result;
    },

    /** Which Town Halls have usable upgrade data? [{ th, source, count, error }] sorted by th. */
    async coverage(levels) {
      const rows = await Promise.all(levels.map(async (th) => {
        const r = await this.load(th);
        return { th, source: r.source, count: r.dataset?.upgrades.length ?? 0, error: r.error ?? null };
      }));
      return rows.sort((a, b) => a.th - b.th);
    },

    /** Validate and persist a user-supplied dataset for the Town Hall it declares. */
    importDataset(json, { sample = false } = {}) {
      const v = validateDataset(json, { registry });
      if (!v.ok) return { ok: false, errors: v.errors };
      const all = readImports();
      all[v.dataset.townHall] = { dataset: v.dataset, sample, importedAt: Date.now() };
      if (!writeJSON(datasetsKey, all)) {
        return { ok: false, errors: ['Could not save: browser storage is full or unavailable.'] };
      }
      emit();
      return { ok: true, dataset: v.dataset };
    },

    /** Load the clearly-labelled placeholder dataset (not real game data) for a Town Hall. */
    async loadSample(th) {
      try {
        const res = await fetch(samplePath, { cache: 'no-cache' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        const scoped = {
          ...json,
          townHall: th,
          upgrades: (json.upgrades || []).map((u) => ({ ...u, id: `sample.th${th}.${u.id}` })),
        };
        return this.importDataset(scoped, { sample: true });
      } catch (e) {
        return { ok: false, errors: [`Could not load the sample file (${e.message}).`] };
      }
    },

    removeImported(th) {
      const all = readImports();
      const ids = (all[th]?.dataset?.upgrades ?? []).map((u) => u.id);
      delete all[th];
      writeJSON(datasetsKey, all);
      emit();
      return ids;
    },

    /** Datasets stored on this device, for backups and the Settings page: [{ th, sample, importedAt, count }]. */
    listImported() {
      return Object.entries(readImports())
        .map(([th, e]) => ({ th: Number(th), sample: !!e.sample, importedAt: e.importedAt ?? null, count: e.dataset?.upgrades?.length ?? 0 }))
        .sort((a, b) => a.th - b.th);
    },

    /** Raw stored datasets ({ [th]: { dataset, sample, importedAt } }), as saved. */
    exportImported: () => readImports(),

    /** Replace every stored dataset at once (restore). Returns false if storage refused the write. */
    replaceImported(all) {
      const ok = writeJSON(datasetsKey, all || {});
      if (ok) emit();
      return ok;
    },

    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
