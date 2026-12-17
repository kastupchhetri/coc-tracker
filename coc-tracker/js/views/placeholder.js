// Generic "coming soon" screen for routes that aren't built yet.
import { h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';

export function mount(container, ctx, route) {
  container.replaceChildren(
    h('section', { class: 'card empty', style: { '--i': 0 } },
      h('div', { class: 'empty__icon' }, icon(route.icon, 28)),
      h('h2', { class: 'empty__title' }, `${route.title} is coming soon`),
      h('p', { class: 'empty__text' }, route.meta?.description ?? ''),
      h('div', { class: 'empty__actions' },
        h('a', { class: 'btn btn--primary', href: '#/dashboard' }, 'Back to dashboard'))));
}
