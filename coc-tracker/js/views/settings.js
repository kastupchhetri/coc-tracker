// Settings: villages, backup & restore, upgrade data, storage.
import { h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { formatDate } from '../ui/format.js';
import { accountRows } from '../ui/accountRows.js';
import { exportVillage } from '../village/actions.js';
import { downloadBackup, lastSnapshot, undoLastRestore, eraseAll } from '../backup/actions.js';
import { APP } from '../config/app.js';

const REASON = { erase: 'erase', 'restore-replace': 'restore', 'restore-add': 'restore' };

function storageBytes() {
  try {
    return Object.keys(localStorage).filter((k) => k.startsWith('coc-tracker:')).reduce((n, k) => n + k.length + (localStorage.getItem(k)?.length ?? 0), 0) * 2;
  } catch { return null; }
}
const kb = (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export function mount(container, ctx) {
  const { store, repository, toast, confirm, accountDialog, restoreDialog, importDialog, villageImport, setActions } = ctx;

  const section = (title, sub, ...body) => h('section', { class: 'card settings-sec' },
    h('div', { class: 'card__head' }, h('h2', { class: 'card__title' }, title), sub ? h('span', { class: 'card__meta' }, sub) : null), ...body);

  // ---- villages
  const list = h('ul', { class: 'acct-list', 'aria-label': 'Villages' });
  const addBtn = h('button', { class: 'btn btn--primary btn--sm', type: 'button', onClick: () => accountDialog.openAdd() }, icon('upload', 15), 'Add village');
  const villages = section('Villages', 'Each one has its own player info, Town Hall, progress and village file.',
    list, h('div', { class: 'village__actions' }, addBtn,
      h('button', { class: 'btn btn--sm', type: 'button', onClick: () => villageImport.open() }, icon('upload', 15), 'Import village into active')));

  async function remove(id) {
    const a = store.getState().accounts[id];
    const only = store.listAccounts().length === 1;
    const done = Object.keys(a.progress).length;
    const ok = await confirm.ask({
      title: `Delete “${a.name}”?`,
      body: [
        h('p', null, `This removes its progress (${done} tracked upgrade${done === 1 ? '' : 's'})${a.village ? ' and its imported village' : ''} from this device.`),
        only ? h('p', null, 'It is your only village, so a new empty one will take its place.') : null,
        h('p', null, 'You can undo right after, but a backup or an exported village file is the safe copy.')],
      confirmLabel: 'Delete village', danger: true,
    });
    if (!ok) return;
    store.actions.deleteAccount(id);
    toast(`Deleted “${a.name}”.`, { action: { label: 'Undo', onClick: () => { if (store.actions.restoreDeleted()) toast(`Restored “${a.name}”.`); } } });
  }

  // ---- backup
  const undoHost = h('div');
  const backup = section('Backup & restore', 'Everything on this device in one file.',
    h('p', { class: 'dialog__text' }, 'A full backup holds every village (player info, Town Hall, progress, imported village data) and every upgrade dataset you imported. Restoring never happens without a preview.'),
    h('div', { class: 'village__actions' },
      h('button', { class: 'btn btn--primary btn--sm', type: 'button', onClick: () => downloadBackup({ store, repository, toast }) }, icon('download', 15), 'Download full backup'),
      h('button', { class: 'btn btn--sm', type: 'button', onClick: () => restoreDialog.open() }, icon('upload', 15), 'Restore from backup…')),
    undoHost);

  // ---- datasets
  const dsList = h('ul', { class: 'acct-list' });
  const data = section('Upgrade data', 'Shared by all villages.', dsList,
    h('div', { class: 'village__actions' }, h('button', { class: 'btn btn--sm', type: 'button', onClick: () => importDialog.open() }, icon('database', 15), 'Import upgrade dataset')));

  // ---- storage / danger
  const usage = h('p', { class: 'dialog__text' });
  const danger = section('Storage', null, usage,
    h('div', { class: 'village__actions' },
      h('button', { class: 'btn btn--sm btn--warn', type: 'button', onClick: erase }, icon('trash', 15), 'Erase all data on this device')),
    h('p', { class: 'dialog__text' }, 'Unofficial fan project. Not affiliated with or endorsed by Supercell. Everything is stored in this browser only.'));

  async function erase() {
    const ok = await confirm.ask({
      title: 'Erase all data?',
      body: [h('p', null, 'This removes every village, all progress and all imported upgrade datasets from this device.'), h('p', null, 'Download a backup first if you may want any of it back. You can undo right after.')],
      confirmLabel: 'Erase everything', danger: true, checkLabel: 'I understand every village on this device will be erased.',
    });
    if (!ok) return;
    const res = eraseAll({ store, repository });
    if (!res.ok) return toast(res.error, { type: 'error' });
    toast('All data erased.', { action: { label: 'Undo', onClick: () => { if (undoLastRestore({ store, repository })) toast('Your data is back.'); } } });
  }

  function render() {
    const s = store.getState();
    list.replaceChildren(...accountRows({
      accounts: store.listAccounts(), activeId: s.activeId,
      onSwitch: (id) => store.actions.switchAccount(id),
      onEdit: (id) => accountDialog.openEdit(id),
      onExport: (id) => exportVillage({ store, toast }, id),
      onDelete: remove,
    }));

    const snap = lastSnapshot();
    undoHost.replaceChildren(snap ? h('div', { class: 'banner banner--info' }, icon('undo', 18),
      h('div', { class: 'banner__text' }, `A copy of your data from before the last ${REASON[snap.reason] ?? 'change'} (${formatDate(snap.savedAt)}) is kept.`),
      h('button', { class: 'btn btn--sm', type: 'button', onClick: () => { if (undoLastRestore({ store, repository })) toast('Undone. Your earlier data is back.'); } }, icon('undo', 15), 'Undo it')) : null);

    const imported = repository.listImported();
    dsList.replaceChildren(...(imported.length ? imported.map((d) => h('li', { class: 'acct-row acct-row--ds', dataset: { th: d.th } },
      h('div', { class: 'acct-row__main' },
        h('div', { class: 'acct-row__name' }, h('strong', null, `Town Hall ${d.th}`),
          h('span', { class: `chip ${d.sample ? 'chip--warn' : 'chip--gold'}` }, d.sample ? 'Sample data' : 'Imported')),
        h('div', { class: 'acct-row__meta' }, `${d.count} upgrades${d.importedAt ? ` · added ${formatDate(d.importedAt)}` : ''}`)),
      h('div', { class: 'acct-row__actions' }, h('button', { class: 'btn btn--sm btn--ghost btn--warn', type: 'button', onClick: () => {
        const ids = repository.removeImported(d.th);
        if (d.sample) store.actions.forgetProgress(ids);   // sample progress is meaningless without it; real progress is kept
        toast(d.sample ? 'Sample data removed.' : `Removed the Town Hall ${d.th} dataset. Your progress is kept and returns if you import it again.`);
      } }, icon('trash', 15), h('span', null, 'Remove')))))
      : [h('li', { class: 'acct-row__meta' }, `Nothing imported. Bundled data in ${APP.dataPath}/ is used where it exists.`)]));

    const b = storageBytes();
    usage.textContent = b == null ? 'Browser storage is not available.' : `Using about ${kb(b)} of browser storage on this device.`;
  }

  container.replaceChildren(villages, backup, data, danger);
  [villages, backup, data, danger].forEach((el, i) => el.style.setProperty('--i', i));
  setActions();
  render();
  const un1 = store.subscribe(render);
  const un2 = repository.subscribe(render);
  return () => { un1(); un2(); };
}
