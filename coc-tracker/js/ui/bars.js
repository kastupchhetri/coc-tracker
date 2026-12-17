// Progress bars: an overall stacked bar (done / ongoing / remaining) and per-category rows.
import { h } from './dom.js';
import { formatPercent } from './format.js';

function stackedTrack() {
  const done = h('div', { class: 'bar__seg bar__seg--done' });
  const ongoing = h('div', { class: 'bar__seg bar__seg--ongoing' });
  const el = h('div', { class: 'bar', role: 'img' }, done, ongoing);
  return { el, done, ongoing };
}

/** Overall stacked bar with a legend that carries the exact numbers (not colour alone). */
export function createStackedBar() {
  const track = stackedTrack();
  const lDone = h('b', null, '0');
  const lOngoing = h('b', null, '0');
  const lTodo = h('b', null, '0');

  const el = h('div', null,
    track.el,
    h('div', { class: 'legend' },
      h('span', { class: 'legend__item' }, h('i', { class: 'legend__dot legend__dot--done' }), 'Completed ', lDone),
      h('span', { class: 'legend__item' }, h('i', { class: 'legend__dot legend__dot--ongoing' }), 'Ongoing ', lOngoing),
      h('span', { class: 'legend__item' }, h('i', { class: 'legend__dot legend__dot--todo' }), 'Remaining ', lTodo)));

  return {
    el,
    update(s) {
      const d = s.total ? (s.done / s.total) * 100 : 0;
      const o = s.total ? (s.ongoing / s.total) * 100 : 0;
      track.done.style.width = `${d}%`;
      track.ongoing.style.width = `${o}%`;
      lDone.textContent = s.done;
      lOngoing.textContent = s.ongoing;
      lTodo.textContent = s.remaining;
      track.el.setAttribute('aria-label',
        `${s.done} completed, ${s.ongoing} ongoing, ${s.remaining} remaining of ${s.total}`);
    },
  };
}

/** One row per category. Rows are keyed so width changes animate instead of re-creating. */
export function createCategoryBars() {
  const el = h('div', { class: 'cat-list' });
  const rows = new Map();

  function makeRow(c) {
    const name = h('span', { class: 'cat-row__name' }, c.label);
    const count = h('span', { class: 'cat-row__count' });
    const track = stackedTrack();
    const row = h('div', { class: 'cat-row' }, h('div', { class: 'cat-row__head' }, name, count), track.el);
    return { row, name, count, track };
  }

  return {
    el,
    update(categories) {
      const keep = new Set(categories.map((c) => c.id));
      for (const [id, r] of rows) if (!keep.has(id)) { r.row.remove(); rows.delete(id); }

      categories.forEach((c, i) => {
        let r = rows.get(c.id);
        if (!r) {
          r = makeRow(c);
          rows.set(c.id, r);
          // Defer so the first paint is at width 0 and then animates in.
          requestAnimationFrame(() => requestAnimationFrame(() => paint(r, c)));
        } else paint(r, c);
        if (el.children[i] !== r.row) el.insertBefore(r.row, el.children[i] ?? null);
      });
    },
  };

  function paint(r, c) {
    r.name.textContent = c.label;
    r.count.textContent = `${c.done}/${c.total} · ${formatPercent(c.percent)}%`;
    r.track.done.style.width = `${c.percent}%`;
    r.track.ongoing.style.width = `${c.ongoingPercent}%`;
    r.track.el.setAttribute('aria-label',
      `${c.label}: ${c.done} completed, ${c.ongoing} ongoing, ${c.remaining} remaining of ${c.total}`);
  }
}
