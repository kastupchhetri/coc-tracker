// "Restore from backup": choose a file, review exactly what it holds, pick Replace or Add, confirm.
import { h } from './dom.js';
import { parseBackup, planRestore, RESTORE_MODE } from '../backup/backup.js';
import { applyPlan, undoLastRestore } from '../backup/actions.js';
import { formatDate } from './format.js';

const MODES = {
  [RESTORE_MODE.ADD]: ['Add as new villages', 'Keeps everything you have now and adds the backup’s villages next to it. Nothing is overwritten.'],
  [RESTORE_MODE.REPLACE]: ['Replace everything', 'Your current villages and upgrade data become exactly what is in the backup. You can undo this right after.'],
};

export function createRestoreDialog({ store, repository, registry, toast }) {
  let parsed = null;
  let mode = RESTORE_MODE.ADD;
  let confirmed = false;

  const file = h('input', { class: 'file-input', type: 'file', accept: '.json,application/json', 'aria-label': 'Choose a backup file', onChange: onFile });
  const feedback = h('div', { class: 'dialog__feedback', 'aria-live': 'polite' }, 'Choose a backup file you downloaded from this app.');
  const summary = h('div');
  const modeHost = h('div', { class: 'mode-grid', role: 'radiogroup', 'aria-label': 'Restore mode' });
  const planHost = h('p', { class: 'preview__plan' });
  const box = h('input', { type: 'checkbox', onChange: () => { confirmed = box.checked; sync(); } });
  const confirmRow = h('label', { class: 'check' }, box, h('span', null, 'I understand this replaces my current villages and upgrade data. I can undo it right after.'));
  const review = h('div', { hidden: true }, summary, modeHost, planHost, confirmRow);
  const apply = h('button', { class: 'btn btn--primary', type: 'button', disabled: true, onClick: doRestore }, 'Restore');
  const dialog = h('dialog', { class: 'dialog dialog--wide', 'aria-labelledby': 'restore-title' },
    h('div', { class: 'dialog__body dialog__scroll' },
      h('h2', { class: 'dialog__title', id: 'restore-title' }, 'Restore from backup'),
      h('p', { class: 'dialog__text' }, 'Nothing changes until you press Restore. A copy of your current data is kept first so you can undo.'),
      file, feedback, review),
    h('div', { class: 'dialog__foot' }, h('button', { class: 'btn btn--ghost', type: 'button', onClick: () => dialog.close() }, 'Cancel'), apply));
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  document.body.append(dialog);

  const fb = (kind, content) => {
    feedback.className = `dialog__feedback${kind ? ` dialog__feedback--${kind}` : ''}`;
    feedback.replaceChildren(...[].concat(content));
  };

  async function onFile() {
    const f = file.files?.[0];
    parsed = null; review.hidden = true; apply.disabled = true;
    if (!f) return;
    parsed = parseBackup(await f.text(), registry);
    if (!parsed.ok) return fb('err', [h('strong', null, 'Cannot restore:'), h('ul', null, parsed.errors.map((m) => h('li', null, m)))]);
    const s = parsed.summary;
    fb('ok', `Valid backup${s.exportedAt ? ` from ${formatDate(Date.parse(s.exportedAt))}` : ''}: ${s.accounts.length} village${s.accounts.length === 1 ? '' : 's'}, ${s.datasets.length} upgrade dataset${s.datasets.length === 1 ? '' : 's'}.`);
    summary.replaceChildren(
      h('ul', { class: 'bk-list' },
        s.accounts.map((a) => h('li', null, h('strong', null, a.name), ` · Town Hall ${a.townHall}`,
          a.hasVillage ? ' · village imported' : ' · no village file', ` · ${a.done} completed, ${a.ongoing} upgrading`)),
        s.datasets.map((d) => h('li', { class: 'bk-list__ds' }, `Upgrade data: Town Hall ${d.th} · ${d.count} upgrades${d.sample ? ' (sample)' : ''}`))),
      parsed.warnings.length ? h('div', { class: 'msg-warn' }, h('ul', null, parsed.warnings.map((m) => h('li', null, m)))) : null);
    mode = RESTORE_MODE.ADD; confirmed = false; box.checked = false;
    review.hidden = false;
    sync();
  }

  function sync() {
    if (!parsed?.ok) return;
    modeHost.replaceChildren(...Object.entries(MODES).map(([m, [t, d]]) => h('label', { class: `mode${m === mode ? ' is-selected' : ''}`, dataset: { mode: m } },
      h('input', { type: 'radio', name: 'restore-mode', checked: m === mode, onChange: () => { mode = m; confirmed = false; box.checked = false; sync(); } }),
      h('span', null, h('span', { class: 'mode__title' }, t), h('span', { class: 'mode__text' }, d)))));
    const plan = planRestore({ core: store.getCore(), datasets: repository.exportImported() }, parsed.backup, mode, registry);
    planHost.replaceChildren(mode === RESTORE_MODE.REPLACE
      ? `Replaces your ${plan.removes} current village${plan.removes === 1 ? '' : 's'} with ${plan.adds} from the backup.`
      : `Adds ${plan.adds} village${plan.adds === 1 ? '' : 's'} to the ${store.listAccounts().length} you have.`,
    ...plan.notes.map((n) => h('span', { class: 'preview__note' }, n)));
    confirmRow.hidden = mode !== RESTORE_MODE.REPLACE;
    apply.textContent = mode === RESTORE_MODE.REPLACE ? 'Replace everything' : 'Add villages';
    apply.disabled = mode === RESTORE_MODE.REPLACE && !confirmed;
  }

  function doRestore() {
    if (!parsed?.ok) return;
    const plan = planRestore({ core: store.getCore(), datasets: repository.exportImported() }, parsed.backup, mode, registry);
    const res = applyPlan({ store, repository, plan, reason: `restore-${mode}` });
    if (!res.ok) return fb('err', res.error);
    dialog.close();
    toast(mode === RESTORE_MODE.REPLACE ? 'Backup restored.' : `Added ${plan.adds} village${plan.adds === 1 ? '' : 's'} from the backup.`, {
      action: { label: 'Undo', onClick: () => { if (undoLastRestore({ store, repository })) toast('Restore undone.'); } },
    });
  }

  return {
    open() {
      file.value = ''; parsed = null; review.hidden = true; apply.disabled = true;
      fb('', 'Choose a backup file you downloaded from this app.');
      dialog.showModal();
    },
  };
}
