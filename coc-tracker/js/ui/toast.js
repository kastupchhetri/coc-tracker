import { h } from './dom.js';

/** show(message, { type, duration, action: { label, onClick } }) */
export function createToaster(container) {
  return function show(message, { type = 'success', duration, action } = {}) {
    const ms = duration ?? (action ? 10000 : 3200);
    const el = h('div', { class: `toast toast--${type}`, role: type === 'error' ? 'alert' : 'status' }, message);

    const dismiss = () => {
      el.classList.add('is-leaving');
      setTimeout(() => el.remove(), 320);
    };
    if (action) {
      el.append(h('button', {
        class: 'btn btn--sm', type: 'button',
        onClick: () => { action.onClick(); dismiss(); },
      }, action.label));
    }
    container.append(el);
    setTimeout(dismiss, ms);
  };
}
