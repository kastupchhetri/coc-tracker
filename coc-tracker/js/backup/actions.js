// File + storage side of backup/restore. Keeps views thin and the pure logic testable.
import { buildBackup, backupFileName } from './backup.js';
import { readSnapshot, saveSnapshot, clearSnapshot } from './snapshot.js';
import { downloadJSON } from '../village/download.js';
import { APP } from '../config/app.js';

export function downloadBackup({ store, repository, toast }) {
  store.flush();
  const backup = buildBackup({ core: store.getCore(), datasets: repository.exportImported(), appName: APP.name });
  const name = backupFileName();
  downloadJSON(name, backup);
  toast?.(`Backup saved as ${name}`);
  return backup;
}

/**
 * Apply a restore plan. The current data is snapshotted first; if that cannot be saved, nothing
 * changes. Returns { ok, error? }.
 */
export function applyPlan({ store, repository, plan, reason, now = Date.now() }) {
  store.flush();
  const snap = { savedAt: now, reason, core: store.getCore(), datasets: repository.exportImported() };
  if (!saveSnapshot(APP.snapshotKey, snap)) {
    return { ok: false, error: 'Not enough browser storage to keep an undo copy, so nothing was changed. Download a backup first.' };
  }
  if (!repository.replaceImported(plan.datasets)) {
    clearSnapshot(APP.snapshotKey);
    return { ok: false, error: 'Browser storage is full or unavailable, so nothing was changed.' };
  }
  store.actions.replaceAll(plan.core);
  store.flush();
  return { ok: true };
}

export const lastSnapshot = () => readSnapshot(APP.snapshotKey);

export function undoLastRestore({ store, repository }) {
  const snap = readSnapshot(APP.snapshotKey);
  if (!snap) return false;
  repository.replaceImported(snap.datasets);
  store.actions.replaceAll(snap.core);
  store.flush();
  clearSnapshot(APP.snapshotKey);
  return true;
}

/** Erase every village and dataset on this device (undoable through the snapshot). */
export function eraseAll({ store, repository }) {
  return applyPlan({ store, repository, reason: 'erase', plan: { core: {}, datasets: {} } });
}
