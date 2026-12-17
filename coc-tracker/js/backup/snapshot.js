// Safety snapshot taken right before a restore or erase, so it can be undone.
import { readJSON, writeJSON, removeKey } from '../core/storage.js';

export const readSnapshot = (key) => {
  const s = readJSON(key);
  return s && s.core && typeof s.savedAt === 'number' ? s : null;
};
/** Returns false if the browser refused the write: callers must then NOT go ahead. */
export const saveSnapshot = (key, snap) => writeJSON(key, snap);
export const clearSnapshot = (key) => removeKey(key);
