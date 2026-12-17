import { h } from './dom.js';
import { icon } from './icons.js';
import { animateNumber } from './format.js';

/** tone: "done" | "ongoing" | "remaining" */
export function createStatCard({ label, tone, iconName }) {
  const value = h('div', { class: 'stat__value' }, '0');
  const hint = h('div', { class: 'stat__hint' });

  const el = h('article', { class: `card stat stat--${tone}` },
    h('div', { class: 'stat__top' }, h('span', { class: 'stat__icon' }, icon(iconName, 18)), label),
    value,
    hint,
  );

  return {
    el,
    update(count, hintText) {
      animateNumber(value, count);
      hint.textContent = hintText;
    },
  };
}
