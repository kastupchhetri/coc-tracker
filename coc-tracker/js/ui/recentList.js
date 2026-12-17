import { h } from './dom.js';
import { icon } from './icons.js';
import { timeAgo } from './format.js';

export function createRecentList() {
  const list = h('ul', { class: 'list' });
  const empty = h('p', { class: 'card__meta' }, 'Nothing completed yet. Mark an upgrade as Done and it will show up here.');
  const el = h('div', null, list, empty);

  return {
    el,
    update(items) {
      empty.hidden = items.length > 0;
      list.replaceChildren(...items.map((u, i) =>
        h('li', { class: 'list-item', style: { 'animation-delay': `${i * 40}ms` } },
          h('span', { class: 'list-item__icon' }, icon('check', 16)),
          h('div', { class: 'list-item__body' },
            h('div', { class: 'list-item__name' }, u.level != null ? `${u.name} · Lv ${u.level}` : u.name),
            h('div', { class: 'list-item__sub' }, u.categoryLabel)),
          h('time', { class: 'list-item__time', datetime: new Date(u.completedAt).toISOString() }, timeAgo(u.completedAt)))));
    },
  };
}
