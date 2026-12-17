// Settings: one row per village with Switch / Edit / Export / Delete.
import { h } from './dom.js';
import { icon } from './icons.js';
import { initial } from './accountSwitcher.js';
import { countProgress } from '../backup/backup.js';
import { totalEntries } from '../village/model.js';

export function accountRows({ accounts, activeId, onSwitch, onEdit, onExport, onDelete }) {
  return accounts.map((a) => {
    const p = countProgress(a);
    const act = (label, ic, fn, extra = '', attrs = {}) => h('button', { class: `btn btn--sm ${extra}`.trim(), type: 'button', onClick: fn, ...attrs }, icon(ic, 15), h('span', null, label));
    return h('li', { class: `acct-row${a.id === activeId ? ' is-active' : ''}`, dataset: { id: a.id } },
      h('span', { class: 'avatar', 'aria-hidden': 'true' }, initial(a.name)),
      h('div', { class: 'acct-row__main' },
        h('div', { class: 'acct-row__name' }, h('strong', null, a.name),
          a.id === activeId ? h('span', { class: 'chip chip--gold' }, 'Active') : null,
          h('span', { class: 'chip' }, `Town Hall ${a.selectedTH}`),
          a.tag ? h('span', { class: 'village__tag' }, a.tag) : null),
        h('div', { class: 'acct-row__meta' },
          a.village
            ? `Imported village: ${a.village.player.name || 'unnamed player'}, Town Hall ${a.village.townHall}, ${totalEntries(a.village)} items`
            : 'No village file imported',
          ` · ${p.done} completed, ${p.ongoing} upgrading`),
        a.notes ? h('div', { class: 'acct-row__notes' }, a.notes) : null),
      h('div', { class: 'acct-row__actions' },
        a.id === activeId ? null : act('Switch', 'check', () => onSwitch(a.id), 'btn--primary', { 'data-act': 'switch' }),
        act('Edit', 'file', () => onEdit(a.id), '', { 'data-act': 'edit' }),
        act('Export', 'download', () => onExport(a.id), '', { 'data-act': 'export', disabled: !a.village, title: a.village ? '' : 'Import a village file first' }),
        act('Delete', 'trash', () => onDelete(a.id), 'btn--ghost btn--warn', { 'data-act': 'delete' })));
  });
}
