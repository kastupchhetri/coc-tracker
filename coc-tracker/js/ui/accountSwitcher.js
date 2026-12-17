// Account switcher: a button showing the active village that opens a small menu.
// Rendered twice (sidebar on desktop, topbar on mobile); CSS decides which one is visible.
import { h } from './dom.js';
import { icon } from './icons.js';

export const initial = (name) => (name.trim()[0] ?? '?').toUpperCase();

export function createAccountSwitcher({ store, onAdd, onManage }) {
  let open = false;
  const avatar = h('span', { class: 'avatar', 'aria-hidden': 'true' });
  const nameEl = h('span', { class: 'acct__name' });
  const thEl = h('span', { class: 'acct__th' });
  const btn = h('button', { class: 'acct__btn', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onClick: () => toggle() },
    avatar, h('span', { class: 'acct__text' }, nameEl, thEl), h('span', { class: 'acct__caret', 'aria-hidden': 'true' }, '▾'));
  const menu = h('div', { class: 'acct__menu', role: 'menu', hidden: true, 'aria-label': 'Switch village' });
  const el = h('div', { class: 'acct' }, btn, menu);

  function toggle(force) {
    open = force ?? !open;
    menu.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    if (open) menu.querySelector('[aria-checked="true"]')?.focus();
  }

  function render() {
    const s = store.getState();
    avatar.textContent = initial(s.account.name);
    nameEl.textContent = s.account.name;
    thEl.textContent = `TH${s.selectedTH}`;
    btn.setAttribute('aria-label', `Village: ${s.account.name}, Town Hall ${s.selectedTH}. Switch village`);
    menu.replaceChildren(
      ...store.listAccounts().map((a) => h('button', {
        class: 'acct__item', type: 'button', role: 'menuitemradio', 'aria-checked': String(a.id === s.activeId), dataset: { id: a.id },
        onClick: () => { store.actions.switchAccount(a.id); toggle(false); btn.focus(); },
      }, h('span', { class: 'avatar avatar--sm', 'aria-hidden': 'true' }, initial(a.name)),
      h('span', { class: 'acct__text' }, h('span', { class: 'acct__name' }, a.name),
        h('span', { class: 'acct__th' }, `Town Hall ${a.selectedTH}${a.village ? ' · village imported' : ''}`)),
      a.id === s.activeId ? icon('check', 16) : null)),
      h('div', { class: 'acct__sep', role: 'separator' }),
      h('button', { class: 'acct__item acct__item--act', type: 'button', role: 'menuitem', dataset: { act: 'add' }, onClick: () => { toggle(false); onAdd(); } }, icon('upload', 16), 'Add village'),
      h('button', { class: 'acct__item acct__item--act', type: 'button', role: 'menuitem', dataset: { act: 'manage' }, onClick: () => { toggle(false); onManage(); } }, icon('settings', 16), 'Manage villages'));
  }

  document.addEventListener('pointerdown', (e) => { if (open && !el.contains(e.target)) toggle(false); });
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && open) { toggle(false); btn.focus(); }
    if (open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      const items = [...menu.querySelectorAll('button')];
      const i = items.indexOf(document.activeElement);
      items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    }
  });
  store.subscribe(render);
  render();
  return { el };
}
