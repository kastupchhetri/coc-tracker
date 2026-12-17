// "Import data" dialog: paste or pick a dataset JSON, validate live, then import.
import { h } from './dom.js';
import { validateDataset } from '../data/schema.js';

export function createImportDialog({ repository, store, toast, registry }) {
  let parsed = null;

  const file = h('input', { class: 'file-input', type: 'file', accept: '.json,application/json', 'aria-label': 'Choose a dataset file', onChange: onFile });
  const text = h('textarea', { class: 'input', spellcheck: 'false', placeholder: '{ "schemaVersion": 1, "townHall": 19, "upgrades": [ … ] }', 'aria-label': 'Dataset JSON', onInput: check });
  const feedback = h('div', { class: 'dialog__feedback', 'aria-live': 'polite' }, 'Choose a file or paste JSON.');
  const importBtn = h('button', { class: 'btn btn--primary', type: 'button', disabled: true, onClick: doImport }, 'Import');

  const dialog = h('dialog', { class: 'dialog', 'aria-labelledby': 'import-title' },
    h('div', { class: 'dialog__body' },
      h('h2', { class: 'dialog__title', id: 'import-title' }, 'Import upgrade data'),
      h('p', { class: 'dialog__text' },
        'Add a dataset for one Town Hall. The Town Hall is read from the file’s ', h('code', null, 'townHall'),
        ' field. It is stored on this device and replaces any previous import for that level. Format: see ', h('code', null, 'data/README.md'), '.'),
      file, text, feedback),
    h('div', { class: 'dialog__foot' },
      h('button', { class: 'btn btn--ghost', type: 'button', onClick: () => dialog.close() }, 'Cancel'),
      importBtn));

  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  document.body.append(dialog);

  function show(kind, content) {
    feedback.className = `dialog__feedback${kind ? ` dialog__feedback--${kind}` : ''}`;
    feedback.replaceChildren(...[].concat(content));
  }

  function check() {
    parsed = null;
    importBtn.disabled = true;
    const raw = text.value.trim();
    if (!raw) return show('', 'Choose a file or paste JSON.');

    let json;
    try { json = JSON.parse(raw); } catch (e) { return show('err', `Not valid JSON: ${e.message}`); }

    const v = validateDataset(json, { registry });
    if (!v.ok) {
      return show('err', [h('strong', null, 'Cannot import:'), h('ul', null, v.errors.map((m) => h('li', null, m)))]);
    }
    parsed = json;
    importBtn.disabled = false;
    const d = v.dataset;
    show('ok', `Valid: Town Hall ${d.townHall} · ${d.upgrades.length} upgrades · ${d.categories.length} categories${d.name ? ` · “${d.name}”` : ''}`);
  }

  async function onFile() {
    const f = file.files?.[0];
    if (!f) return;
    text.value = await f.text();
    check();
  }

  function doImport() {
    if (!parsed) return;
    const res = repository.importDataset(parsed);
    if (!res.ok) return show('err', res.errors.join(' '));
    store.actions.selectTH(res.dataset.townHall);
    toast(`Imported ${res.dataset.upgrades.length} upgrades for Town Hall ${res.dataset.townHall}.`);
    dialog.close();
  }

  return {
    open() {
      file.value = ''; text.value = ''; parsed = null; importBtn.disabled = true;
      show('', 'Choose a file or paste JSON.');
      dialog.showModal();
      text.focus();
    },
  };
}
