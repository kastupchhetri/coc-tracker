// Bootstrap: wires modules together. Contains no feature logic.
import { APP } from './config/app.js';
import { routes } from './config/routes.js';
import { createStore } from './core/store.js';
import { createRouter } from './core/router.js';
import { loadRegistry } from './data/townhalls.js';
import { createRepository } from './data/repository.js';
import { createShell } from './ui/shell.js';
import { createToaster } from './ui/toast.js';
import { createImportDialog } from './ui/importDialog.js';
import { createVillageImportDialog } from './ui/villageImportDialog.js';
import { createConfirm } from './ui/confirm.js';
import { createAccountDialog } from './ui/accountDialog.js';
import { createRestoreDialog } from './ui/restoreDialog.js';
import { createAccountSwitcher } from './ui/accountSwitcher.js';
import { h } from './ui/dom.js';

const viewEl = document.getElementById('view');

async function boot() {
  // The Town Hall registry is data. Everything else depends on it, so it loads first.
  let registry;
  try {
    registry = await loadRegistry(APP.registryPath);
  } catch (e) {
    console.error(e);
    viewEl.replaceChildren(h('section', { class: 'card empty' },
      h('h2', { class: 'empty__title' }, 'Couldn’t load Town Hall list'),
      h('p', { class: 'empty__text' }, `${e.message}. Check your connection and reload.`),
      h('div', { class: 'empty__actions' },
        h('button', { class: 'btn btn--primary', type: 'button', onClick: () => location.reload() }, 'Reload'))));
    return;
  }

  const store = createStore({ storageKey: APP.storageKey, registry });
  const repository = createRepository({
    dataPath: APP.dataPath, samplePath: APP.samplePath, datasetsKey: APP.datasetsKey, registry,
  });
  const toast = createToaster(document.getElementById('toasts'));
  const importDialog = createImportDialog({ repository, store, toast, registry });
  const villageImport = createVillageImportDialog({ store, repository, registry, toast });
  const confirm = createConfirm();
  const accountDialog = createAccountDialog({ store, registry, toast, onAfterAdd: () => villageImport.open() });
  const restoreDialog = createRestoreDialog({ store, repository, registry, toast });
  const shell = createShell({
    routes, appName: APP.name,
    renderAccount: () => createAccountSwitcher({ store, onAdd: () => accountDialog.openAdd(), onManage: () => { location.hash = '#/settings'; } }).el,
  });

  // Everything a view may need. Views never import each other or touch globals.
  const ctx = {
    store, repository, registry, toast, importDialog, villageImport, confirm, accountDialog, restoreDialog,
    setActions: shell.setActions,
  };

  let unmount = null;
  let navToken = 0;

  async function show(route) {
    const my = ++navToken;
    unmount?.();
    unmount = null;
    shell.setActive(route);
    shell.setActions();
    viewEl.replaceChildren();

    try {
      const mod = await route.load();
      if (my !== navToken) return; // user navigated away while loading
      unmount = mod.mount(viewEl, ctx, route) ?? null;
      window.scrollTo(0, 0);
    } catch (e) {
      console.error(e);
      viewEl.replaceChildren(h('section', { class: 'card empty' },
        h('h2', { class: 'empty__title' }, 'Something went wrong'),
        h('p', { class: 'empty__text' }, 'This screen failed to load. Try reloading the app.')));
    }
  }

  createRouter({ routes, onRoute: show });

  // Make sure the last change is saved when the page is hidden or closed.
  addEventListener('pagehide', store.flush);
  document.addEventListener('visibilitychange', () => { if (document.hidden) store.flush(); });
}

boot();

// PWA: offline app shell. Only on http(s); skipped for file:// and unsupported browsers.
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  addEventListener('load', () => {
    navigator.serviceWorker.register('service-worker.js').catch((e) => console.warn('SW registration failed', e));
  });
}
