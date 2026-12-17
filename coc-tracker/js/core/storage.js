// Thin, failure-tolerant wrapper around localStorage.
// Private mode / quota / disabled storage must never crash the app.

export function readJSON(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeKey(key) {
  try { localStorage.removeItem(key); } catch { /* ignore */ }
}

/** Debounced writer: collapses rapid updates into one write. */
export function createDebouncedWriter(key, delay = 250) {
  let timer = null;
  let pending;
  let hasPending = false;

  function flush() {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!hasPending) return;
    hasPending = false;
    writeJSON(key, pending);
  }

  function write(value) {
    pending = value;
    hasPending = true;
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, delay);
  }

  return { write, flush };
}
