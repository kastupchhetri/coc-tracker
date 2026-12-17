// Import preview for a raw Clash of Clans export: what was understood, what was not.
import { h } from './dom.js';
import { icon } from './icons.js';
import { SECTIONS } from '../village/model.js';
import { formatDuration } from '../services/completeness.js';
import { formatDate } from './format.js';

const MAX_ROWS = 30;
const LABEL = Object.fromEntries(SECTIONS.map((s) => [s.key, s.label]));
const SHOWN = ['buildings', 'troops', 'heroes', 'spells', 'pets', 'equipment', 'traps', 'siegeMachines'];

const stat = (label, c) => h('div', { class: `village-stat${c.items ? '' : ' is-zero'}` },
  h('div', { class: 'village-stat__n' }, c.items),
  h('div', { class: 'village-stat__l' }, label, c.copies > c.items ? ` (${c.copies} copies)` : ''));

const thText = (t) => (t.value == null ? 'Not determined' : `Town Hall ${t.value} (${t.how === 'detected' ? 'detected from your buildings' : 'chosen by you'})`);

export function clashReport(r) {
  const nodes = [
    h('dl', { class: 'quality__grid' },
      h('div', null, h('dt', null, 'Player tag'), h('dd', { class: r.tag ? '' : 'is-na' }, r.tag ?? 'Not readable')),
      h('div', null, h('dt', null, 'Town Hall'), h('dd', { class: r.townHall.value == null ? 'is-na' : '' }, thText(r.townHall))),
      h('div', null, h('dt', null, 'Exported'), h('dd', null, formatDate(r.timestamp * 1000) || String(r.timestamp))),
      h('div', null, h('dt', null, 'Tracked entries'), h('dd', null, `${r.tracked} in file · ${r.mappedItems} items matched · ${r.unsupportedCopies} unsupported`))),
    h('h3', { class: 'quality__h' }, 'Home Village: imported'),
    h('div', { class: 'village-grid' }, SHOWN.map((k) => stat(LABEL[k], r.home[k]))),
  ];

  if (SHOWN.some((k) => r.builder[k].items)) {
    nodes.push(h('h3', { class: 'quality__h' }, 'Builder Base: imported (kept separately)'),
      h('div', { class: 'village-grid' }, SHOWN.filter((k) => r.builder[k].items).map((k) => stat(LABEL[k], r.builder[k]))));
  }

  if (r.upgrading.length) {
    nodes.push(h('h3', { class: 'quality__h' }, `Upgrading in the file (${r.upgrading.length})`),
      h('p', { class: 'field__hint' }, 'Their current level is imported as-is. The level being built is not counted as done. Timer values are shown as seconds (assumed).'),
      h('ul', { class: 'quality__list' }, r.upgrading.slice(0, 10).map((u) => h('li', null, `${u.name}${u.base === 'builder' ? ' (Builder Base)' : ''}: Lv ${u.level}, timer ${u.timer} (${formatDuration(u.timer)})`))));
  }

  if (r.unsupported.length || r.untracked.length || r.unknownKeys.length) {
    const rows = r.unsupported.slice(0, MAX_ROWS).map((u) => h('li', null,
      h('code', null, u.raw), u.gameId != null ? ` ID ${u.gameId}` : '', `: ${u.reason}`,
      ` · ${u.copies} ${u.copies === 1 ? 'entry' : 'entries'}`, u.levels.length ? ` · Lv ${[...new Set(u.levels)].sort((a, b) => b - a).join(', ')}` : '',
      u.timers.length ? ` · ${u.timers.length} upgrading` : ''));
    if (r.unsupported.length > MAX_ROWS) rows.push(h('li', null, `…and ${r.unsupported.length - MAX_ROWS} more groups`));
    nodes.push(h('div', { class: 'msg-warn' }, icon('alert', 15), h('strong', null, ' Unsupported: kept in the original file, not imported as items'),
      rows.length ? h('ul', null, rows) : null,
      r.untracked.length ? h('p', null, `Not upgrade data: ${r.untracked.map((u) => `${u.key} (${u.entries})`).join(', ')}.`) : null,
      r.unknownKeys.length ? h('p', null, `Unknown fields: ${r.unknownKeys.join(', ')}.`) : null));
  }
  return h('div', { class: 'clash-report' }, nodes);
}

/** Shown when the Town Hall cannot be read reliably: the user chooses, then the file is re-read. */
export function townHallPicker({ levels, onPick }) {
  const select = h('select', { class: 'input select', 'aria-label': 'Town Hall of this village' },
    h('option', { value: '' }, 'Choose Town Hall…'), levels.map((n) => h('option', { value: n }, `Town Hall ${n}`)));
  const btn = h('button', { class: 'btn btn--primary btn--sm', type: 'button', disabled: true, onClick: () => onPick(Number(select.value)) }, 'Use this Town Hall');
  select.addEventListener('change', () => { btn.disabled = !select.value; });
  return h('div', { class: 'msg-warn th-picker' },
    h('strong', null, 'Which Town Hall is this village?'),
    h('p', null, 'It could not be read reliably from the file (no verified Town Hall building entry). Choose it to continue.'),
    h('div', { class: 'village__actions' }, select, btn));
}
