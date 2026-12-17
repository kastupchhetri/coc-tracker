// Account (village) shape, validation and migration. Pure functions, no storage access.
// See core/store.js for the persisted layout.
import { STATUS } from '../config/app.js';
import { normalizeVillage } from '../village/model.js';

export const VERSION = 4;
export const VALID_STATUS = new Set(Object.values(STATUS));
export const LIMITS = Object.freeze({ name: 40, tag: 20, notes: 500 });
export const DEFAULT_NAME = 'My village';

export const newAccountId = () => `acc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
export const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function sanitizeProgress(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, e] of Object.entries(raw)) {
    if (!e || !VALID_STATUS.has(e.status) || e.status === STATUS.TODO) continue;
    const entry = { status: e.status };
    if (Number.isFinite(e.startedAt)) entry.startedAt = e.startedAt;
    if (e.status === STATUS.DONE) entry.completedAt = Number.isFinite(e.completedAt) ? e.completedAt : Date.now();
    out[id] = entry;
  }
  return out;
}

/** `honourTH` is false only for v1 saves, whose stored Town Hall was a built-in start value. */
export function sanitizeAccount(raw, registry, id, honourTH = true) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const village = normalizeVillage(r.village);
  let backup = null;
  const b = r.villageBackup;
  if (b && typeof b === 'object') {
    backup = {
      village: normalizeVillage(b.village),
      selectedTH: registry.has(b.selectedTH) ? b.selectedTH : null,
      savedAt: Number.isFinite(b.savedAt) ? b.savedAt : null,
    };
  }
  let th = registry.defaultTH;
  if (honourTH) {
    const n = Number.parseInt(r.selectedTH, 10);
    if (Number.isInteger(n) && registry.has(n)) th = n;
  }
  return {
    id,
    name: text(r.name, LIMITS.name) || text(village?.player?.name, LIMITS.name) || DEFAULT_NAME,
    tag: text(r.tag, LIMITS.tag) || null,
    notes: text(r.notes, LIMITS.notes),
    createdAt: Number.isFinite(r.createdAt) ? r.createdAt : Date.now(),
    selectedTH: th,
    progress: sanitizeProgress(r.progress),
    village,
    villageBackup: backup,
  };
}

export const project = (core) => {
  const a = core.accounts[core.activeId];
  return { ...core, selectedTH: a.selectedTH, progress: a.progress, village: a.village, villageBackup: a.villageBackup, account: a };
};

/** The part of the state that is saved (no mirrors). */
export const persistable = (s) => ({ version: VERSION, activeId: s.activeId, order: s.order, trash: s.trash, accounts: s.accounts });

/** registry: { has(n), defaultTH }. Accepts any saved shape and always returns a usable state. */
export function sanitizeState(raw, registry) {
  const core = { version: VERSION, activeId: null, order: [], trash: null, accounts: {} };
  const obj = raw && typeof raw === 'object' ? raw : null;

  if (obj?.accounts && typeof obj.accounts === 'object' && !Array.isArray(obj.accounts)) {
    const wanted = [...(Array.isArray(obj.order) ? obj.order : []), ...Object.keys(obj.accounts)];
    for (const id of wanted) {
      if (typeof id !== 'string' || !id || core.accounts[id] || !obj.accounts[id] || typeof obj.accounts[id] !== 'object') continue;
      core.accounts[id] = sanitizeAccount(obj.accounts[id], registry, id);
      core.order.push(id);
    }
    const t = obj.trash;
    if (t?.account && typeof t.account === 'object' && typeof t.account.id === 'string' && !core.accounts[t.account.id]) {
      core.trash = {
        account: sanitizeAccount(t.account, registry, t.account.id),
        index: Number.isInteger(t.index) && t.index >= 0 ? t.index : 0,
        deletedAt: Number.isFinite(t.deletedAt) ? t.deletedAt : null,
      };
    }
  } else if (obj) {
    // v1-v3: one flat village. v1's stored Town Hall was never a deliberate choice.
    core.accounts.main = sanitizeAccount(obj, registry, 'main', obj.version >= 2);
    core.order.push('main');
  }

  if (!core.order.length) {
    core.accounts.main = sanitizeAccount({}, registry, 'main');
    core.order.push('main');
  }
  core.activeId = core.accounts[obj?.activeId] ? obj.activeId : core.order[0];
  return project(core);
}

