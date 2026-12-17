// Add village / Edit village form.
import { h } from './dom.js';
import { LIMITS } from '../core/store.js';

export function createAccountDialog({ store, registry, toast, onAfterAdd }) {
  let editId = null;

  const label = (text, control, hint) => h('label', { class: 'field' },
    h('span', { class: 'field__label' }, text), control, hint ? h('span', { class: 'field__hint' }, hint) : null);

  const name = h('input', { class: 'input', type: 'text', maxlength: LIMITS.name, autocomplete: 'off', required: true, 'aria-label': 'Village name', placeholder: 'e.g. Main account' });
  const tag = h('input', { class: 'input', type: 'text', maxlength: LIMITS.tag, autocomplete: 'off', 'aria-label': 'Player tag', placeholder: '#ABC123 (optional)' });
  const th = h('select', { class: 'input select', 'aria-label': 'Town Hall' },
    registry.levels.map((n) => h('option', { value: n }, `Town Hall ${n}`)));
  const notes = h('textarea', { class: 'input input--plain', maxlength: LIMITS.notes, 'aria-label': 'Notes', placeholder: 'Anything you want to remember about this account (optional)' });
  const error = h('p', { class: 'field__error', role: 'alert', hidden: true });
  const village = h('p', { class: 'field__hint', hidden: true });
  const importNext = h('input', { type: 'checkbox' });
  const importRow = h('label', { class: 'check check--soft' }, importNext, h('span', null, 'Import a village file for it right after'));

  const title = h('h2', { class: 'dialog__title', id: 'account-title' });
  const saveBtn = h('button', { class: 'btn btn--primary', type: 'submit' });
  const form = h('form', { novalidate: true },
    h('div', { class: 'dialog__body' },
      title,
      label('Name', name, 'Only shown here. Your own label for this account.'),
      label('Player tag', tag),
      label('Town Hall', th, 'The Town Hall you are tracking. Importing a village sets it for you.'),
      village,
      label('Notes', notes),
      importRow, error),
    h('div', { class: 'dialog__foot' },
      h('button', { class: 'btn btn--ghost', type: 'button', onClick: () => dialog.close() }, 'Cancel'),
      saveBtn));
  const dialog = h('dialog', { class: 'dialog', 'aria-labelledby': 'account-title' }, form);
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  document.body.append(dialog);

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = { name: name.value, tag: tag.value, notes: notes.value, townHall: th.value };
    if (editId) {
      const res = store.actions.updateAccount(editId, input);
      if (!res.ok) return fail(res.error);
      toast('Village updated.');
      dialog.close();
      return;
    }
    const res = store.actions.addAccount(input);
    if (!res.ok) return fail(res.error);
    toast(`Added “${store.getState().account.name}” and switched to it.`);
    dialog.close();
    if (importNext.checked) onAfterAdd?.();
  });

  function fail(msg) {
    error.textContent = msg; error.hidden = false;
    name.focus();
  }

  function open(id) {
    editId = id;
    const a = id ? store.getState().accounts[id] : null;
    error.hidden = true;
    title.textContent = a ? 'Edit village' : 'Add village';
    saveBtn.textContent = a ? 'Save changes' : 'Add village';
    name.value = a?.name ?? '';
    tag.value = a?.tag ?? '';
    notes.value = a?.notes ?? '';
    th.value = String(a?.selectedTH ?? registry.defaultTH);
    importRow.hidden = !!a;
    importNext.checked = false;
    const p = a?.village?.player;
    village.hidden = !p;
    if (p) village.textContent = `Imported player info: ${p.name || 'unnamed'}${p.tag ? ` (${p.tag})` : ''}, Town Hall ${a.village.townHall}. It stays with this village.`;
    dialog.showModal();
    name.focus();
  }

  return { openAdd: () => open(null), openEdit: (id) => open(id) };
}
