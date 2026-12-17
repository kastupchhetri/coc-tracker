// Offline app shell. Strategy: network-first (always fresh when online, cached when offline).
// Bump VERSION when adding files to SHELL.
const VERSION = 'v8';
const CACHE = `coc-tracker-${VERSION}`;

const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'data/townhalls.json',
  'data/upgrades/th1.json',
  'data/upgrades/th2.json',
  'data/upgrades/th3.json',
  'data/upgrades/th4.json',
  'data/upgrades/th5.json',
  'data/upgrades/th6.json',
  'data/upgrades/th7.json',
  'data/upgrades/th8.json',
  'data/upgrades/th9.json',
  'data/upgrades/th10.json',
  'data/upgrades/th11.json',
  'data/upgrades/th12.json',
  'data/upgrades/th13.json',
  'data/upgrades/th14.json',
  'data/upgrades/th15.json',
  'data/upgrades/th16.json',
  'data/upgrades/th17.json',
  'data/upgrades/th18.json',
  'data/upgrades/th19.json',
  'data/examples/sample-village.json',
  'assets/icons/icon.svg',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/icon-maskable-512.png',
  'css/tokens.css',
  'css/base.css',
  'css/layout.css',
  'css/components.css',
  'css/dashboard.css',
  'css/village.css',
  'css/upgrades.css',
  'css/accounts.css',
  'js/core/accounts.js',
  'js/backup/backup.js',
  'js/backup/snapshot.js',
  'js/backup/actions.js',
  'js/ui/confirm.js',
  'js/ui/accountDialog.js',
  'js/ui/accountSwitcher.js',
  'js/ui/accountRows.js',
  'js/ui/restoreDialog.js',
  'js/views/settings.js',
  'js/main.js',
  'js/config/app.js',
  'js/config/routes.js',
  'js/core/router.js',
  'js/core/storage.js',
  'js/core/store.js',
  'js/data/datasetLoader.js',
  'js/data/repository.js',
  'js/data/schema.js',
  'js/data/townhalls.js',
  'js/services/catalog.js',
  'js/services/completeness.js',
  'js/village/formats/clashExport.js',
  'js/village/formats/idMap.js',
  'js/ui/clashReport.js',
  'data/ids/clash-export.json',
  'js/ui/dataQuality.js',
  'js/services/progress.js',
  'js/ui/bars.js',
  'js/ui/coverage.js',
  'js/ui/dom.js',
  'js/ui/format.js',
  'js/ui/icons.js',
  'js/ui/importDialog.js',
  'js/ui/progressRing.js',
  'js/ui/quickUpdate.js',
  'js/ui/recentList.js',
  'js/ui/shell.js',
  'js/ui/statCard.js',
  'js/ui/statusControl.js',
  'js/ui/toast.js',
  'js/ui/townHallSelector.js',
  'js/ui/typeTiles.js',
  'js/ui/upgradeList.js',
  'js/ui/upgradeToolbar.js',
  'js/ui/villageCard.js',
  'js/ui/villageImportDialog.js',
  'js/ui/villagePreview.js',
  'js/village/actions.js',
  'js/village/derive.js',
  'js/village/diff.js',
  'js/village/download.js',
  'js/village/formats/index.js',
  'js/village/formats/trackerJson.js',
  'js/village/model.js',
  'js/views/dashboard.js',
  'js/views/placeholder.js',
  'js/views/upgrades.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('coc-tracker-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(async () => (await caches.match(req)) || (req.mode === 'navigate' ? caches.match('index.html') : Response.error())),
  );
});
