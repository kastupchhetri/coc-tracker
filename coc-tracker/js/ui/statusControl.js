// Three-way status control: Not started / Upgrading / Completed.
import { h } from './dom.js';
import { STATUS, STATUS_LABEL } from '../config/app.js';

/** locked: status comes from the imported village and can't be changed here. */
export function statusControl({ label, status, locked = false, onChange }) {
  return h('div', { class: 'seg', role: 'group', 'aria-label': label },
    Object.values(STATUS).map((s) => h('button', {
      type: 'button', class: 'seg__btn', dataset: { status: s },
      'aria-pressed': String(status === s),
      disabled: locked,
      onClick: () => onChange(s),
    }, STATUS_LABEL[s])));
}
