// Full backup / restore. Pure functions: no DOM, no storage. See docs/backup-format.md.
//
//   { format: "coc-tracker.backup", version: 1, exportedAt, app,
//     data: { state: <persisted store state>, datasets: { [th]: { dataset, sample, importedAt } } } }
//
// A backup holds every village (player info, Town Hall, progress, imported village JSON) and every
// upgrade dataset stored on this device. One-step import-undo buffers are not included.
import { sanitizeState, persistable, newAccountId, sanitizeAccount } from '../core/store.js';
import { validateDataset } from '../data/schema.js';

export const BACKUP_FORMAT = 'coc-tracker.backup';
export const BACKUP_VERSION = 1;
export const RESTORE_MODE = Object.freeze({ REPLACE: 'replace', ADD: 'add' });

export function buildBackup({ core, datasets, appName = 'Upgrade Tracker', now = Date.now() }) {
  const accounts = {};
  for (const [id, a] of Object.entries(core.accounts)) accounts[id] = { ...a, villageBackup: null };
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date(now).toISOString(),
    app: { name: appName },
    data: { state: { ...persistable({ ...core, accounts }), trash: null }, datasets: datasets || {} },
  };
}

export const countProgress = (a) => {
  const v = Object.values(a.progress);
  return { done: v.filter((e) => e.status === 'done').length, ongoing: v.filter((e) => e.status === 'ongoing').length };
};

export const backupFileName = (date = new Date()) => `coc-tracker-backup-${date.toISOString().slice(0, 10)}.json`;

/** Validate a parsed or raw-text backup. Never throws. */
export function parseBackup(input, registry) {
  const fail = (...errors) => ({ ok: false, errors, warnings: [] });
  let json = input;
  if (typeof input === 'string') {
    try { json = JSON.parse(input); } catch (e) { return fail(`Not valid JSON: ${e.message}`); }
  }
  if (!json || typeof json !== 'object' || Array.isArray(json)) return fail('This is not a backup file.');
  if (json.format !== BACKUP_FORMAT) {
    return fail(json.format === 'coc-tracker.village'
      ? 'This is a single-village file. Use “Import village” for it. Restore needs a full backup.'
      : `This is not a ${BACKUP_FORMAT} file.`);
  }
  if (!Number.isInteger(json.version) || json.version < 1) return fail('The backup has no valid version.');
  if (json.version > BACKUP_VERSION) return fail(`This backup is version ${json.version}, newer than this app understands (${BACKUP_VERSION}). Update the app first.`);
  const data = json.data;
  if (!data || typeof data.state !== 'object' || !data.state) return fail('The backup has no saved villages.');

  const warnings = [];
  const state = sanitizeState(data.state, registry);
  const core = persistable(state);
  if (!state.order.length) return fail('The backup contains no villages.');

  const datasets = {};
  const raw = data.datasets && typeof data.datasets === 'object' ? data.datasets : {};
  for (const [key, entry] of Object.entries(raw)) {
    const th = Number.parseInt(key, 10);
    if (!registry.has(th)) { warnings.push(`Skipped a dataset for Town Hall ${key}: this app does not list that Town Hall.`); continue; }
    const v = validateDataset(entry?.dataset, { expectedTH: th, registry });
    if (!v.ok) { warnings.push(`Skipped the Town Hall ${th} dataset: ${v.errors[0]}`); continue; }
    datasets[th] = { dataset: v.dataset, sample: !!entry.sample, importedAt: Number.isFinite(entry.importedAt) ? entry.importedAt : null };
  }

  const summary = {
    exportedAt: typeof json.exportedAt === 'string' ? json.exportedAt : null,
    accounts: state.order.map((id) => {
      const a = state.accounts[id];
      return { id, name: a.name, townHall: a.selectedTH, hasVillage: !!a.village, villageTH: a.village?.townHall ?? null, ...countProgress(a) };
    }),
    datasets: Object.entries(datasets).map(([th, e]) => ({ th: Number(th), sample: e.sample, count: e.dataset.upgrades.length })),
  };
  return { ok: true, errors: [], warnings, backup: { core, datasets }, summary };
}

const sameJSON = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * What would restoring do? Returns the resulting { core, datasets } plus human-readable notes.
 * REPLACE: the backup becomes everything. ADD: keeps everything you have and appends the backup's
 * villages (fresh ids); datasets are only added for Town Halls you have none for.
 */
export function planRestore(current, backup, mode, registry) {
  if (mode === RESTORE_MODE.REPLACE) {
    return {
      mode, core: backup.core, datasets: backup.datasets, notes: [],
      removes: current.core.order.length, adds: backup.core.order.length,
    };
  }
  const accounts = { ...current.core.accounts };
  const order = [...current.core.order];
  const names = new Set(order.map((id) => accounts[id].name.toLowerCase()));
  for (const id of backup.core.order) {
    const a = backup.core.accounts[id];
    const nid = accounts[id] ? newAccountId() : id;
    let name = a.name;
    if (names.has(name.toLowerCase())) name = `${name} (restored)`.slice(0, 40);
    names.add(name.toLowerCase());
    accounts[nid] = sanitizeAccount({ ...a, name }, registry, nid);
    order.push(nid);
  }
  const datasets = { ...backup.datasets, ...current.datasets };
  const notes = [];
  for (const [th, e] of Object.entries(backup.datasets)) {
    if (current.datasets[th] && !sameJSON(current.datasets[th].dataset, e.dataset)) {
      notes.push(`You already have a different Town Hall ${th} dataset. It was kept, so restored progress for that Town Hall may not line up.`);
    }
  }
  return {
    mode, notes, removes: 0, adds: backup.core.order.length, datasets,
    core: { ...current.core, accounts, order, trash: null },
  };
}
