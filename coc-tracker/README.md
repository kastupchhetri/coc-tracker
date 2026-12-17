# Upgrade Tracker for Clash of Clans (v0.5: multiple villages, settings, backup/restore)

Unofficial fan project. Not affiliated with or endorsed by Supercell.

Plain HTML/CSS/JavaScript (ES modules). No build step, no dependencies.

## Run

ES modules and service workers need `http://`, not `file://`:

```bash
cd coc-tracker
python3 -m http.server 8080     # or: npx serve
# open http://localhost:8080
```

Progress saves automatically to the browser's LocalStorage.

## Add game data

See [`data/README.md`](data/README.md). Town Halls (currently 1–19, default 19) are listed in `data/townhalls.json`, not in code, so a new release is a data edit. The app contains no upgrade data until you add `data/upgrades/thN.json` files or import one from the dashboard. Use **Load sample data** on the empty state to try the UI with placeholders.

## Structure

```
index.html · manifest.webmanifest · service-worker.js
css/    tokens → base → layout → components → dashboard
data/   game data only: townhalls.json (registry), upgrades/, examples/
docs/   village JSON format guide + JSON Schema
js/
  main.js            bootstrap / wiring only
  config/            constants, route table
  core/              storage, store (state + actions), router
  data/              Town Hall registry, schema validation, repository (data access)
  village/           village model, file formats (formats/), import planning (diff), export
  services/          pure calculations (progress.js)
  ui/                reusable components
  views/             one module per screen
tests/               node tests for pure logic (npm test)
```

## Upgrades page

`#/upgrades` lists every upgrade for the selected Town Hall, grouped by type (Buildings, Traps, Troops, Spells, Heroes, Pets, Siege Machines, Hero Equipment). Mark each step Not started / Upgrading / Completed (saved automatically), search, filter by type, category and status, and see overall and per-group completion. Items you own several copies of show one subsection per copy. Steps already reached in an imported village show as Completed and are locked ("from your village"). Groups with no data say so, and a coverage panel shows which Town Halls have data. Logic lives in `js/services/catalog.js` (pure, tested).

## Multiple villages and Settings

Each village (account) has its own name, player tag, notes, Town Hall, upgrade progress and imported village file. Switch with the picker at the top of the sidebar (top-left on mobile). **Settings** lets you add, edit, delete and export each village, download a **full backup** of everything, restore one (add alongside, or replace everything, always with a preview and an undo), manage imported upgrade datasets and erase all data. Delete and erase are undoable. Format: [`docs/backup-format.md`](docs/backup-format.md). Saves from earlier versions migrate into one village automatically.

## Game database status

No verified Clash of Clans upgrade data is bundled yet, by design: nothing is estimated or recalled from memory. The format supports costs, durations, unlock Town Halls, building copies, sources and last-verified dates; anything unknown shows as "Not available". Policy and checklist: [`data/SOURCES.md`](data/SOURCES.md). Status per Town Hall: `npm run check-data`.

## Raw Clash of Clans export

**Import village** also accepts the raw game export (numeric IDs). It is detected automatically, previewed (player tag, Town Hall, items by type, Builder Base, upgrades in progress, unsupported items, warnings) and the original file is kept. Item names need a verified ID map, which is not bundled yet, so today a raw upload is previewed but not imported. Details: [`docs/clash-export.md`](docs/clash-export.md), [`data/ids/README.md`](data/ids/README.md).

## Villages

Import/export village JSON is documented in [`docs/village-format.md`](docs/village-format.md) (custom format, not the official game API format). New source formats are modules in `js/village/formats/` registered in `formats/index.js`.

## Adding a screen

1. Create `js/views/foo.js` exporting `mount(container, ctx, route)` that returns an optional unmount function.
2. Add an entry to `js/config/routes.js`.
3. Add the file to `SHELL` in `service-worker.js` and bump `VERSION`.

## New Town Hall released

Data only: add it to `data/townhalls.json`, add `data/upgrades/thN.json`, bump the service worker `VERSION`. See `data/README.md`.

## Android later

The app is a PWA (manifest + service worker + hash routing), so it can be wrapped as a Trusted Web Activity (Bubblewrap) or Capacitor project without restructuring. `state` is a plain JSON object, so moving storage to a different backend only touches `core/storage.js`.
