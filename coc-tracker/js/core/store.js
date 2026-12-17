// Application state + actions. The only place user progress is mutated.
//
// Persisted shape (v4), one entry per village/account:
//   { version, activeId, order: [id], trash: {account,index,deletedAt}|null,
//     accounts: { [id]: Account } }
//   Account = { id, name, tag, notes, createdAt,
//               selectedTH,                         Town Hall this account is tracking
//               progress: { [upgradeId]: { status, startedAt?, completedAt? } },
//               village: Village|null,              (see village/model.js)
//               villageBackup: { village, selectedTH, savedAt }|null }   one-step undo for imports
//
// getState() additionally mirrors the ACTIVE account's selectedTH / progress / village /
// villageBackup at the top level (plus `account`), so views that only care about "the current
// village" never need to know accounts exist. Mirrors are not persisted.
//
// Older saves (v1-v3 were a single flat village) migrate into one account, losing nothing.
// Progress is keyed by upgrade id so datasets can grow without breaking saved data.
// "todo" is the implicit default and is never stored.

import { STATUS } from '../config/app.js';
import { readJSON, createDebouncedWriter } from './storage.js';
import {
  LIMITS, DEFAULT_NAME, VALID_STATUS, newAccountId, text, project, persistable, sanitizeAccount, sanitizeState,
} from './accounts.js';

export { LIMITS, DEFAULT_NAME, newAccountId, sanitizeAccount, sanitizeState, persistable };

export function createStore({ storageKey, registry, saveDelay = 250 }) {
  const writer = createDebouncedWriter(storageKey, saveDelay);
  const listeners = new Set();
  let state = sanitizeState(readJSON(storageKey), registry);

  function commit(next) {
    state = project(next);
    writer.write(persistable(state)); // auto-save
    for (const fn of listeners) fn(state);
  }

  /** Apply fn to one account; fn returns the same object for "no change". */
  function patch(id, fn) {
    const a = state.accounts[id];
    if (!a) return false;
    const next = fn(a);
    if (next === a) return false;
    commit({ ...state, accounts: { ...state.accounts, [id]: next } });
    return true;
  }

  const fields = (input, current = {}) => {
    const name = input.name !== undefined ? text(input.name, LIMITS.name) : current.name;
    if (!name) return { error: 'Give this village a name.' };
    const out = { name };
    out.tag = input.tag !== undefined ? (text(input.tag, LIMITS.tag) || null) : current.tag ?? null;
    out.notes = input.notes !== undefined ? text(input.notes, LIMITS.notes) : current.notes ?? '';
    if (input.townHall !== undefined) {
      const th = Number.parseInt(input.townHall, 10);
      if (!Number.isInteger(th) || !registry.has(th)) return { error: 'Choose a valid Town Hall.' };
      out.selectedTH = th;
    }
    return { value: out };
  };

  const actions = {
    // ---- progress and village: always act on the active account
    selectTH(th) {
      const n = Number.parseInt(th, 10);
      if (!Number.isInteger(n) || !registry.has(n)) return;
      patch(state.activeId, (a) => (a.selectedTH === n ? a : { ...a, selectedTH: n }));
    },

    setStatus(id, status, now = Date.now()) {
      if (!VALID_STATUS.has(status)) return;
      patch(state.activeId, (a) => {
        const prev = a.progress[id];
        if ((prev?.status ?? STATUS.TODO) === status) return a;
        const progress = { ...a.progress };
        if (status === STATUS.TODO) delete progress[id];
        else if (status === STATUS.ONGOING) progress[id] = { status, startedAt: prev?.startedAt ?? now };
        else progress[id] = { status, startedAt: prev?.startedAt ?? now, completedAt: now };
        return { ...a, progress };
      });
    },

    /**
     * Save a village produced by an import plan. The previous village (and Town Hall) is kept as a
     * one-step backup so the import can be undone. Returns the account id it was saved to.
     */
    applyVillage(village, now = Date.now()) {
      const id = state.activeId;
      patch(id, (a) => ({
        ...a,
        village,
        tag: a.tag || text(village.player?.tag, LIMITS.tag) || null,
        selectedTH: registry.has(village.townHall) ? village.townHall : a.selectedTH,
        villageBackup: { village: a.village, selectedTH: a.selectedTH, savedAt: now },
      }));
      return id;
    },

    /** Undo the last import of one account (default: the active one). */
    undoVillage(id = state.activeId) {
      const b = state.accounts[id]?.villageBackup;
      if (!b) return false;
      return patch(id, (a) => ({ ...a, village: b.village, selectedTH: b.selectedTH ?? a.selectedTH, villageBackup: null }));
    },

    /** Drop saved progress for ids that no longer exist. Datasets are shared, so every village is cleaned. */
    forgetProgress(ids) {
      const drop = new Set(ids);
      let changed = false;
      const accounts = {};
      for (const [aid, a] of Object.entries(state.accounts)) {
        const progress = {};
        let here = false;
        for (const [pid, e] of Object.entries(a.progress)) {
          if (drop.has(pid)) here = true; else progress[pid] = e;
        }
        accounts[aid] = here ? { ...a, progress } : a;
        changed ||= here;
      }
      if (changed) commit({ ...state, accounts });
    },

    // ---- accounts
    switchAccount(id) {
      if (!state.accounts[id] || id === state.activeId) return false;
      commit({ ...state, activeId: id });
      return true;
    },

    /** input: { name (required), tag?, notes?, townHall? }. Returns { ok, id } or { ok:false, error }. */
    addAccount(input = {}, { activate = true } = {}) {
      const f = fields(input);
      if (f.error) return { ok: false, error: f.error };
      const id = newAccountId();
      const account = {
        id, ...f.value, selectedTH: f.value.selectedTH ?? registry.defaultTH, createdAt: Date.now(),
        progress: {}, village: null, villageBackup: null,
      };
      commit({
        ...state,
        accounts: { ...state.accounts, [id]: account },
        order: [...state.order, id],
        activeId: activate ? id : state.activeId,
      });
      return { ok: true, id };
    },

    updateAccount(id, input = {}) {
      const a = state.accounts[id];
      if (!a) return { ok: false, error: 'That village no longer exists.' };
      const f = fields(input, a);
      if (f.error) return { ok: false, error: f.error };
      patch(id, (cur) => ({ ...cur, ...f.value }));
      return { ok: true };
    },

    /** Removes a village. The last one is replaced by a fresh empty village. One-step undo via restoreDeleted(). */
    deleteAccount(id, now = Date.now()) {
      const a = state.accounts[id];
      if (!a) return { ok: false };
      const index = state.order.indexOf(id);
      const accounts = { ...state.accounts };
      delete accounts[id];
      let order = state.order.filter((x) => x !== id);
      const wasLast = order.length === 0;
      if (wasLast) {
        const fresh = sanitizeAccount({}, registry, newAccountId());
        accounts[fresh.id] = fresh;
        order = [fresh.id];
      }
      const activeId = accounts[state.activeId] ? state.activeId : order[Math.min(index, order.length - 1)];
      commit({ ...state, accounts, order, activeId, trash: { account: a, index, deletedAt: now } });
      return { ok: true, wasLast };
    },

    restoreDeleted() {
      const t = state.trash;
      if (!t || state.accounts[t.account.id]) return false;
      const order = [...state.order];
      order.splice(Math.min(t.index, order.length), 0, t.account.id);
      commit({ ...state, accounts: { ...state.accounts, [t.account.id]: t.account }, order, activeId: t.account.id, trash: null });
      return true;
    },

    /** Replace everything (restore from backup). Input is re-sanitised, so it can never corrupt the store. */
    replaceAll(raw) {
      commit(sanitizeState(raw, registry));
    },
  };

  // Keep several open tabs in sync.
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (e) => {
      if (e.key !== storageKey) return;
      state = sanitizeState(readJSON(storageKey), registry);
      for (const fn of listeners) fn(state);
    });
  }

  return {
    getState: () => state,
    getCore: () => persistable(state),
    listAccounts: () => state.order.map((id) => state.accounts[id]),
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    flush: writer.flush,
    actions,
  };
}
