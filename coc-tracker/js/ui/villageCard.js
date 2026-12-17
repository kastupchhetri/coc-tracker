// Dashboard card showing the saved village and its import/export actions.
import { h } from './dom.js';
import { icon } from './icons.js';
import { timeAgo } from './format.js';
import { countItems } from '../village/model.js';

export function createVillageCard({ onImport, onExport, onUndo, onImportDataset, onSelectTH }) {
  const body = h('div');
  const actions = h('div', { class: 'village__actions' });
  const el = h('section', { class: 'card', 'aria-label': 'Village' },
    h('div', { class: 'card__head' },
      h('h2', { class: 'card__title' }, 'Village'),
      h('span', { class: 'card__meta' }, 'Saved on this device')),
    body, actions);

  const btn = (label, iconName, onClick, cls = 'btn btn--sm') => h('button', { class: cls, type: 'button', onClick }, icon(iconName, 15), label);

  return {
    el,
    update({ village, selectedTH, canUndo }) {
      if (!village) {
        body.replaceChildren(h('p', { class: 'card__meta' },
          'No village saved yet. Import a village file to record what you have: buildings, traps, heroes, troops, spells, pets, siege machines and equipment.'));
      } else {
        const p = village.player;
        body.replaceChildren(
          h('div', { class: 'village__who' },
            icon('user', 18),
            h('span', { class: 'village__name' }, p.name || 'Unnamed player'),
            p.tag ? h('span', { class: 'village__tag' }, p.tag) : null,
            h('span', { class: 'chip chip--gold' }, `Town Hall ${village.townHall}`),
            village.meta.sample ? h('span', { class: 'chip chip--warn' }, 'Sample data') : null,
            village.meta.importedAt ? h('span', { class: 'chip' }, `Updated ${timeAgo(village.meta.importedAt)}`) : null),
          h('div', { class: 'village-grid' }, countItems(village).map((c) =>
            h('div', { class: `village-stat${c.entries ? '' : ' is-zero'}` },
              h('div', { class: 'village-stat__n' }, c.entries),
              h('div', { class: 'village-stat__l' }, c.label)))),
          village.townHall !== selectedTH
            ? h('p', { class: 'village__note' }, `This village is Town Hall ${village.townHall}; you are viewing Town Hall ${selectedTH}. `,
              h('button', { class: 'link link--btn', type: 'button', onClick: () => onSelectTH(village.townHall) }, `View Town Hall ${village.townHall}`))
            : null);
      }

      actions.replaceChildren(
        btn('Import village', 'upload', onImport),
        village ? btn('Export village', 'download', onExport) : null,
        canUndo ? btn('Undo last import', 'undo', onUndo) : null,
        h('button', { class: 'link link--btn village__dataset', type: 'button', onClick: onImportDataset }, 'Import upgrade dataset'));
    },
  };
}
