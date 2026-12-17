// Quick update: search upgrades and set their status. A compact stand-in until the
// full Upgrades screen exists; it is what makes the dashboard functional today.
import { h } from './dom.js';
import { icon } from './icons.js';
import { STATUS, STATUS_LABEL } from '../config/app.js';
import { searchUpgrades } from '../services/progress.js';

const LIMIT = 8;

export function createQuickUpdate({ onSetStatus }) {
  let query = '';
  let last = { dataset: null, progress: {}, derived: undefined };

  const input = h('input', {
    class: 'input', type: 'search', placeholder: 'Search upgrades…', autocomplete: 'off',
    'aria-label': 'Search upgrades', onInput: (e) => { query = e.target.value; render(); },
  });
  const list = h('div', { role: 'list' });
  const foot = h('p', { class: 'quick__foot' });

  const el = h('div', null,
    h('div', { class: 'quick__tools search' }, icon('search', 18), input),
    list, foot);

  function row(u) {
    const seg = h('div', { class: 'seg', role: 'group', 'aria-label': `Status for ${u.name}` },
      Object.values(STATUS).map((s) => h('button', {
        type: 'button', class: 'seg__btn', dataset: { status: s },
        'aria-pressed': String(u.status === s),
        disabled: u.fromVillage, // set by your imported village; change it by updating the village
        onClick: () => onSetStatus(u.id, s),
      }, STATUS_LABEL[s])));

    return h('div', { class: 'quick__row', role: 'listitem' },
      h('div', { class: 'quick__info' },
        h('div', { class: 'quick__name' }, u.level != null ? `${u.name} · Lv ${u.level}` : u.name),
        h('div', { class: 'quick__sub' }, u.fromVillage ? `${u.categoryLabel} · from your village` : u.categoryLabel)),
      seg);
  }

  function render() {
    const { items, total } = searchUpgrades(last.dataset, last.progress, query, LIMIT, last.derived);
    list.replaceChildren(...items.map(row));
    foot.textContent = total === 0
      ? 'No upgrades match your search.'
      : total > items.length ? `Showing ${items.length} of ${total}. Refine your search to find others.` : '';
  }

  return {
    el,
    update(dataset, progress, derived) { last = { dataset, progress, derived }; render(); },
    reset() { query = ''; input.value = ''; },
  };
}
