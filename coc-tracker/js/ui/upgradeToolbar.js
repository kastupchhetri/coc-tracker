// Search + type chips + category and status filters. Holds no filter state of its own:
// the view owns `filters` and passes them to update(); changes go out through onChange(patch).
import { h } from './dom.js';
import { icon } from './icons.js';
import { STATUS, STATUS_LABEL } from '../config/app.js';

export function createUpgradeToolbar({ onChange }) {
  let timer = null;

  const input = h('input', {
    class: 'input', type: 'search', placeholder: 'Search upgrades…', autocomplete: 'off', 'aria-label': 'Search upgrades',
    onInput: (e) => { clearTimeout(timer); const v = e.target.value; timer = setTimeout(() => onChange({ query: v }), 120); },
  });
  const category = h('select', { class: 'input select', 'aria-label': 'Filter by category', onChange: (e) => onChange({ category: e.target.value }) });
  const status = h('select', { class: 'input select', 'aria-label': 'Filter by status', onChange: (e) => onChange({ status: e.target.value }) });
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Filter by type' });
  const result = h('span', { class: 'toolbar__result', 'aria-live': 'polite' });
  const clear = h('button', { class: 'btn btn--ghost btn--sm', type: 'button', onClick: () => { input.value = ''; onChange({ query: '', type: '', category: '', status: '' }); } }, 'Clear filters');

  const el = h('div', { class: 'toolbar card' },
    h('div', { class: 'toolbar__row' },
      h('div', { class: 'search toolbar__search' }, icon('search', 18), input),
      category, status),
    chips,
    h('div', { class: 'toolbar__foot' }, result, clear));

  return {
    el,
    /** categories: stats.categories; groups: view.groups */
    update({ filters, categories, groups, shown, total, active }) {
      if (document.activeElement !== input && input.value !== filters.query) input.value = filters.query;

      category.replaceChildren(
        h('option', { value: '' }, 'All categories'),
        ...categories.map((c) => h('option', { value: c.id, selected: c.id === filters.category }, `${c.label} (${c.done}/${c.total})`)));
      category.value = filters.category;

      status.replaceChildren(
        h('option', { value: '' }, 'Any status'),
        ...Object.values(STATUS).map((s) => h('option', { value: s, selected: s === filters.status }, STATUS_LABEL[s])));
      status.value = filters.status;

      const withData = groups.filter((g) => g.stats.total > 0);
      chips.replaceChildren(
        h('button', { type: 'button', class: `chip-btn${filters.type ? '' : ' is-active'}`, 'aria-pressed': String(!filters.type), onClick: () => onChange({ type: '' }) }, 'All types'),
        ...withData.map((g) => h('button', {
          type: 'button', class: `chip-btn${filters.type === g.type ? ' is-active' : ''}`, 'aria-pressed': String(filters.type === g.type),
          onClick: () => onChange({ type: filters.type === g.type ? '' : g.type }),
        }, `${g.label} `, h('span', { class: 'chip-btn__n' }, g.stats.total))));

      result.textContent = active ? `Showing ${shown} of ${total} upgrades` : `${total} upgrades`;
      clear.hidden = !active;
    },
  };
}
