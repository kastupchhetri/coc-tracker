// App chrome: sidebar (desktop), bottom nav (mobile), topbar.
import { h } from './dom.js';
import { icon } from './icons.js';

export function createShell({ routes, appName, renderAccount }) {
  const sidebar = document.getElementById('sidebar');
  const bottomNav = document.getElementById('bottom-nav');
  const topbar = document.getElementById('topbar');

  const link = (r, size) => h('a', { class: 'nav-link', href: `#${r.path}`, dataset: { route: r.id } },
    icon(r.icon, size),
    h('span', null, r.label),
    r.soon ? h('span', { class: 'nav-link__soon' }, 'Soon') : null);

  sidebar.replaceChildren(
    h('div', { class: 'brand' },
      h('div', { class: 'brand__mark' }, icon('shield', 22)),
      h('div', null,
        h('div', { class: 'brand__name' }, appName),
        h('div', { class: 'brand__sub' }, 'Clash of Clans'))),
    renderAccount ? h('div', { class: 'sidebar__acct' }, renderAccount()) : null,
    h('nav', { class: 'nav', 'aria-label': 'Main' }, routes.map((r) => link(r, 20))),
    h('p', { class: 'sidebar__foot' },
      'Unofficial fan project. Not affiliated with or endorsed by Supercell. Progress is saved on this device.'),
  );

  bottomNav.replaceChildren(...routes.map((r) => link(r, 22)));

  const title = h('h1', { class: 'topbar__title' });
  const actions = h('div', { class: 'topbar__actions' });
  topbar.replaceChildren(h('div', { class: 'topbar__brand' }, icon('shield', 20)),
    renderAccount ? h('div', { class: 'topbar__acct' }, renderAccount()) : null, title, actions);

  return {
    setActive(route) {
      document.querySelectorAll('.nav-link').forEach((a) => {
        if (a.dataset.route === route.id) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
      });
      title.textContent = route.title;
      document.title = `${route.title} · ${appName}`;
    },
    setActions(...nodes) { actions.replaceChildren(...nodes.filter(Boolean)); },
  };
}
