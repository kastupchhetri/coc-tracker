// One tile per item type (Buildings, Traps, …) with its completion. Click to filter by type.
import { h } from './dom.js';
import { formatPercent } from './format.js';

export function createTypeTiles({ onSelect }) {
  const el = h('div', { class: 'tiles', role: 'group', 'aria-label': 'Progress by type' });

  return {
    el,
    /** groups: view.groups, active: selected type id or '' */
    update(groups, active) {
      el.replaceChildren(...groups.map((g) => {
        const none = g.stats.total === 0;
        const on = active === g.type;
        return h('button', {
          type: 'button', class: `tile${on ? ' is-active' : ''}${none ? ' is-empty' : ''}`,
          'aria-pressed': String(on), disabled: none && !on,
          'aria-label': none ? `${g.label}: no data` : `${g.label}: ${g.stats.done} of ${g.stats.total} completed`,
          onClick: () => onSelect(on ? '' : g.type),
        },
        h('span', { class: 'tile__label' }, g.label),
        h('span', { class: 'tile__pct' }, none ? 'No data' : `${formatPercent(g.stats.percent)}%`),
        h('span', { class: 'tile__count' }, none ? 'not in this dataset' : `${g.stats.done} / ${g.stats.total}`),
        h('span', { class: 'bar' },
          h('span', { class: 'bar__seg bar__seg--done', style: { width: `${g.stats.percent}%` } }),
          h('span', { class: 'bar__seg bar__seg--ongoing', style: { width: `${g.stats.total ? (g.stats.ongoing / g.stats.total) * 100 : 0}%` } })));
      }));
    },
  };
}
