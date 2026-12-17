// The grouped upgrade list: Type -> Item (one or more copies) -> Step (one upgrade).
// Step rows are only built for expanded items, so large datasets stay fast.
import { h } from './dom.js';
import { formatLevels } from '../village/model.js';
import { formatPercent } from './format.js';
import { statusControl } from './statusControl.js';
import { formatCost, formatDuration } from '../services/completeness.js';

const AUTO_OPEN_LIMIT = 300; // with filters on, expand matches unless that would be too many rows

function miniBar(stats) {
  return h('span', { class: 'bar' },
    h('span', { class: 'bar__seg bar__seg--done', style: { width: `${stats.percent}%` } }),
    h('span', { class: 'bar__seg bar__seg--ongoing', style: { width: `${stats.total ? (stats.ongoing / stats.total) * 100 : 0}%` } }));
}

function villageText(owned) {
  if (!owned) return null;
  return owned.length > 1 ? `In your village: ${owned.length} copies · Lv ${formatLevels(owned)}` : `In your village: Lv ${owned[0]}`;
}

export function createUpgradeList({ onSetStatus }) {
  const el = h('div', { class: 'ulist' });
  const itemOpen = new Map();   // item key -> user's choice (true/false)
  const groupClosed = new Set();
  let autoOpen = false;

  function stepRow(item, s) {
    const fact = (label, value) => h('span', { class: `ustep__fact${value ? '' : ' is-na'}` }, `${label}: ${value ?? 'not available'}`);
    return h('div', { class: 'ustep', role: 'listitem' },
      h('div', { class: 'ustep__label' },
        s.level != null ? `Level ${s.level}` : 'Upgrade',
        s.fromVillage ? h('span', { class: 'ustep__tag' }, 'from your village') : null,
        h('span', { class: 'ustep__facts' }, fact('Cost', formatCost(s.cost)), fact('Time', formatDuration(s.duration)),
          s.unlockTH != null ? fact('Unlocks', `TH${s.unlockTH}`) : null)),
      statusControl({
        label: `Status for ${item.name}${s.level != null ? ` level ${s.level}` : ''}${item.copies > 1 ? `, copy ${s.instance}` : ''}`,
        status: s.status, locked: s.fromVillage, onChange: (st) => onSetStatus(s.id, st),
      }));
  }

  function steps(item) {
    const rows = [];
    let last = null;
    for (const s of item.steps) {
      if (item.copies > 1 && s.instance !== last) {
        last = s.instance;
        rows.push(h('div', { class: 'ucopy' }, `Copy ${s.instance}`));
      }
      rows.push(stepRow(item, s));
    }
    return h('div', { class: 'usteps', role: 'list' }, rows);
  }

  function itemEl(item) {
    const open = itemOpen.has(item.key) ? itemOpen.get(item.key) : autoOpen;
    const meta = [
      item.maxLevel != null ? `Max Lv ${item.maxLevel}` : null,
      item.unlockTH != null ? `Unlocks at TH${item.unlockTH}` : null,
      item.copiesAvailable != null ? `${item.copiesAvailable} ${item.copiesAvailable === 1 ? 'copy' : 'copies'} at this Town Hall` : null,
      item.copies > 1 ? `${item.copies} copies tracked` : null,
      villageText(item.owned),
    ].filter(Boolean);

    const root = h('div', { class: `uitem${open ? ' is-open' : ''}` },
      h('button', {
        type: 'button', class: 'uitem__head', 'aria-expanded': String(open),
        onClick: () => { itemOpen.set(item.key, !open); root.replaceWith(itemEl(item)); },
      },
      h('span', { class: 'uitem__main' },
        h('span', { class: 'uitem__name' }, item.name),
        meta.length ? h('span', { class: 'uitem__meta' }, meta.join(' · ')) : null),
      h('span', { class: 'uitem__prog' },
        h('span', { class: 'uitem__count' }, `${item.stats.done}/${item.stats.total}`),
        miniBar(item.stats))),
      open ? steps(item) : null);
    return root;
  }

  function groupEl(g, multi) {
    const none = g.stats.total === 0;
    const body = none
      ? h('p', { class: 'ugroup__none' }, `No verified upgrade data for ${g.label.toLowerCase()} in this dataset yet.`)
      : h('div', { class: 'ugroup__items' }, g.items.map(itemEl));
    return h('details', {
      class: `ugroup${none ? ' is-empty' : ''}`, open: !groupClosed.has(g.type) || !multi,
      onToggle: (e) => { if (e.target.open) groupClosed.delete(g.type); else groupClosed.add(g.type); },
    },
    h('summary', { class: 'ugroup__head' },
      h('span', { class: 'ugroup__title' }, g.label),
      h('span', { class: 'ugroup__stat' }, none ? 'No data' : `${g.stats.done}/${g.stats.total} · ${formatPercent(g.stats.percent)}%`),
      none ? null : miniBar(g.stats)),
    body);
  }

  return {
    el,
    update(view) {
      autoOpen = view.filtersActive && view.shownSteps <= AUTO_OPEN_LIMIT;
      const showEmpty = !view.filtersActive; // hide "no data" groups while filtering
      const groups = view.groups.filter((g) => (g.stats.total === 0 ? showEmpty : g.items.length > 0));
      if (!groups.length) {
        el.replaceChildren(h('p', { class: 'ulist__none' }, 'No upgrades match your filters.'));
        return;
      }
      el.replaceChildren(...groups.map((g) => groupEl(g, groups.length > 1)));
    },
  };
}
