// Presentational pieces for the village import preview. No state, no store access.
import { h } from './dom.js';
import { icon } from './icons.js';
import { countItems, formatLevels } from '../village/model.js';
import { clashReport, townHallPicker } from './clashReport.js';

const MAX_ROWS = 40;
const FIELD_LABEL = { name: 'Player name', tag: 'Player tag', experienceLevel: 'Experience level', clanName: 'Clan' };
const show = (v) => (v == null || v === '' ? 'none' : String(v));

/** Validation result: blocking errors, or a success line, plus any warnings. */
export function messageList(res, { levels, onPickTownHall } = {}) {
  if (!res) return [];
  const nodes = [];
  if (res.needsTownHall) {
    nodes.push(h('span', null, icon('check', 15), ` Recognised ${res.importer.label}.`));
  } else if (!res.ok) {
    nodes.push(h('strong', null, 'Cannot import this file:'), h('ul', null, res.errors.map((m) => h('li', null, m))));
  } else {
    nodes.push(h('span', null, icon('check', 15), ` Valid ${res.importer.label}.`));
  }
  if (res.report) nodes.push(clashReport(res.report));
  if (res.needsTownHall && onPickTownHall) nodes.push(townHallPicker({ levels, onPick: onPickTownHall }));
  if (res.warnings?.length) {
    nodes.push(h('div', { class: 'msg-warn' }, h('strong', null, 'Notes'), h('ul', null, res.warnings.map((m) => h('li', null, m)))));
  }
  return nodes;
}

/** What the file contains. */
export function incomingSummary(village, importerLabel) {
  const p = village.player;
  return h('div', { class: 'preview__incoming' },
    h('div', { class: 'village__who' },
      icon('user', 18),
      h('span', { class: 'village__name' }, p.name || 'Unnamed player'),
      p.tag ? h('span', { class: 'village__tag' }, p.tag) : null,
      h('span', { class: 'chip chip--gold' }, `Town Hall ${village.townHall}`),
      village.meta.sample ? h('span', { class: 'chip chip--warn' }, 'Sample data') : null,
      h('span', { class: 'chip' }, importerLabel)),
    h('div', { class: 'village-grid' }, countItems(village).map((c) =>
      h('div', { class: `village-stat${c.entries ? '' : ' is-zero'}` },
        h('div', { class: 'village-stat__n' }, c.entries),
        h('div', { class: 'village-stat__l' }, c.label)))));
}

const chip = (cls, text) => h('span', { class: `delta delta--${cls}` }, text);

function row(kind, label, name, detail) {
  return h('li', { class: `diff__row diff__row--${kind}` },
    h('span', { class: 'diff__tag' }, label), h('span', { class: 'diff__name' }, name), h('span', { class: 'diff__detail' }, detail));
}

function sectionRows(sec) {
  const rows = [
    ...sec.added.map((e) => row('add', 'New', e.name, `Lv ${formatLevels(e.levels)}`)),
    ...sec.changed.map((c) => row(c.dir === 'up' ? 'up' : 'down', c.dir === 'up' ? 'Raised' : 'Lowered',
      c.name, `Lv ${formatLevels(c.from)} → ${formatLevels(c.to)}`)),
    ...sec.kept.map((k) => row('keep', 'Kept', k.name, `keeps Lv ${formatLevels(k.existing)} (file has ${formatLevels(k.incoming)})`)),
    ...sec.removed.map((e) => row('remove', 'Removed', e.name, `Lv ${formatLevels(e.levels)}`)),
  ];
  const shown = rows.slice(0, MAX_ROWS);
  if (rows.length > MAX_ROWS) shown.push(h('li', { class: 'diff__more' }, `…and ${rows.length - MAX_ROWS} more`));
  return shown;
}

/** The change plan: totals first, then per-section detail. */
export function planView(plan) {
  if (plan.blocked) return h('div', { class: 'banner', role: 'alert' }, icon('alert', 20), h('div', { class: 'banner__text' }, plan.blocked));

  const t = plan.totals;
  const wrap = h('div', { class: 'preview__plan' });

  if (!plan.hasExisting) {
    wrap.append(h('p', { class: 'dialog__text' }, 'You have no saved village yet, so this file will be saved as your village.'));
  }

  const chips = [
    t.added && chip('add', `+${t.added} new`),
    t.upgraded && chip('up', `↑ ${t.upgraded} raised`),
    t.lowered && chip('down', `↓ ${t.lowered} lowered`),
    t.removed && chip('remove', `− ${t.removed} removed`),
    t.keptHigher && chip('keep', `${t.keptHigher} kept higher`),
    chip('same', `${t.unchanged} unchanged`),
  ].filter(Boolean);
  wrap.append(h('div', { class: 'delta-row' }, chips));

  const extra = [];
  if (plan.thChange) extra.push(`Town Hall changes from ${plan.thChange.from} to ${plan.thChange.to}.`);
  for (const c of plan.player.changes) extra.push(`${FIELD_LABEL[c.field]}: ${show(c.from)} → ${show(c.to)}.`);
  for (const k of plan.player.kept) extra.push(`${FIELD_LABEL[k.field]}: keeping "${k.existing}" (file has "${k.incoming}").`);
  if (extra.length) wrap.append(h('ul', { class: 'diff__notes' }, extra.map((m) => h('li', null, m))));

  if (!plan.hasChanges) {
    wrap.append(h('p', { class: 'dialog__text' }, 'Nothing would change: your village already matches this file.'));
  }

  for (const sec of plan.sections) {
    const rows = sectionRows(sec);
    if (!rows.length) continue;
    wrap.append(h('details', { class: 'diff', open: rows.length <= 8 },
      h('summary', null, h('span', null, sec.label), h('span', { class: 'diff__count' }, `${rows.length}`)),
      h('ul', { class: 'diff__list' }, rows)));
  }
  return wrap;
}
