// One reusable confirmation dialog: `ask({ title, body, confirmLabel, danger, checkLabel })` -> Promise<boolean>.
// With `checkLabel` the confirm button stays disabled until the box is ticked.
import { h } from './dom.js';

export function createConfirm() {
  const title = h('h2', { class: 'dialog__title', id: 'confirm-title' });
  const body = h('div', { class: 'dialog__text' });
  const box = h('input', { type: 'checkbox', onChange: sync });
  const checkText = h('span');
  const checkRow = h('label', { class: 'check' }, box, checkText);
  const cancel = h('button', { class: 'btn btn--ghost', type: 'button', onClick: () => finish(false) }, 'Cancel');
  const ok = h('button', { class: 'btn btn--primary', type: 'button', onClick: () => finish(true) });
  const dialog = h('dialog', { class: 'dialog', 'aria-labelledby': 'confirm-title' },
    h('div', { class: 'dialog__body' }, title, body, checkRow),
    h('div', { class: 'dialog__foot' }, cancel, ok));
  dialog.addEventListener('click', (e) => { if (e.target === dialog) finish(false); });
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); finish(false); });
  document.body.append(dialog);

  let resolve = null;
  function sync() { ok.disabled = !checkRow.hidden && !box.checked; }
  function finish(value) {
    if (!resolve) return;
    const r = resolve; resolve = null;
    dialog.close();
    r(value);
  }

  return {
    ask({ title: t, body: b, confirmLabel = 'Confirm', danger = false, checkLabel = null }) {
      finish(false);
      title.textContent = t;
      body.replaceChildren(...[].concat(b));
      ok.textContent = confirmLabel;
      ok.classList.toggle('btn--danger', danger);
      box.checked = false;
      checkRow.hidden = !checkLabel;
      checkText.textContent = checkLabel ?? '';
      sync();
      dialog.showModal();
      return new Promise((r) => { resolve = r; });
    },
  };
}
