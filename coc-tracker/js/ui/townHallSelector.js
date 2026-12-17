// Town Hall selector: an accessible radiogroup (arrow keys move + select).
// `levels` is the registry's sorted list, so it grows automatically with new Town Halls.
import { h } from './dom.js';

export function createTownHallSelector({ levels, value, onChange }) {
  const buttons = new Map();

  const el = h('div', { class: 'th-selector', role: 'radiogroup', 'aria-label': 'Town Hall level' });

  for (const n of levels) {
    const b = h('button', {
      type: 'button', class: 'th-chip', role: 'radio', 'aria-checked': 'false', tabindex: '-1',
      'aria-label': `Town Hall ${n}`,
      onClick: () => onChange(n),
    }, h('span', { class: 'th-chip__tag' }, 'TH'), h('span', { class: 'th-chip__num' }, n));
    buttons.set(n, b);
    el.append(b);
  }

  el.addEventListener('keydown', (e) => {
    const cur = levels.findIndex((n) => buttons.get(n).getAttribute('aria-checked') === 'true');
    let i = cur < 0 ? 0 : cur;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') i = Math.min(levels.length - 1, i + 1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') i = Math.max(0, i - 1);
    else if (e.key === 'Home') i = 0;
    else if (e.key === 'End') i = levels.length - 1;
    else return;
    e.preventDefault();
    onChange(levels[i]);
    buttons.get(levels[i]).focus();
  });

  function update(th, { scroll = true } = {}) {
    for (const [n, b] of buttons) {
      const on = n === th;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }
    if (scroll) {
      // Keep the active chip visible in the horizontally scrolling (mobile) layout.
      const active = buttons.get(th);
      if (active && el.scrollWidth > el.clientWidth) {
        el.scrollTo({ left: active.offsetLeft - (el.clientWidth - active.offsetWidth) / 2, behavior: 'smooth' });
      }
    }
  }

  update(value, { scroll: false });
  // Initial centring once laid out (matters when the default is a high Town Hall on mobile).
  requestAnimationFrame(() => update(value));

  return { el, update };
}
