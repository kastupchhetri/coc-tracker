// Formatting + small presentation helpers.

/** Whole number, or one decimal; never rounds up to a misleading 100. */
export function formatPercent(p) {
  if (!(p > 0)) return '0';
  if (p >= 100) return '100';
  const f = Math.floor(p * 10) / 10;
  return Number.isInteger(f) ? String(f) : f.toFixed(1);
}

export function timeAgo(ts, now = Date.now()) {
  if (!Number.isFinite(ts) || ts <= 0) return '';
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const hr = Math.round(m / 60);
  if (hr < 24) return `${hr}h ago`;
  const d = Math.round(hr / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Count a number element up/down to `to` (integers). */
export function animateNumber(el, to, { duration = 700, format = (n) => String(Math.round(n)) } = {}) {
  const from = el._value ?? 0;
  el._value = to;
  if (el._raf) cancelAnimationFrame(el._raf);
  if (from === to || reduceMotion()) { el.textContent = format(to); return; }

  const t0 = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - t0) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = format(from + (to - from) * eased);
    if (t < 1) el._raf = requestAnimationFrame(step);
    else el.textContent = format(to);
  };
  el._raf = requestAnimationFrame(step);
}

/** "14 Dec 2026, 12:48" in the viewer's locale. */
export function formatDate(ts) {
  return Number.isFinite(ts) ? new Date(ts).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '';
}
