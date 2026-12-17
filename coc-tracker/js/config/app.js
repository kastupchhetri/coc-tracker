// App-wide constants. No game data lives here, and deliberately no Town Hall
// bounds: which Town Halls exist (and the default) comes from data/townhalls.json.

export const APP = Object.freeze({
  name: 'Upgrade Tracker',
  storageKey: 'coc-tracker:v1',            // user progress + selection
  datasetsKey: 'coc-tracker:datasets:v1',  // user-imported datasets
  snapshotKey: 'coc-tracker:prerestore:v1', // undo copy taken before a restore/erase
  registryPath: 'data/townhalls.json',     // list of Town Halls, default, item types
  dataPath: 'data/upgrades',               // bundled datasets: th{N}.json
  samplePath: 'data/examples/sample.json', // placeholder dataset for UI testing only
  schemaVersion: 1,
});

export const STATUS = Object.freeze({
  TODO: 'todo',
  ONGOING: 'ongoing',
  DONE: 'done',
});

export const STATUS_LABEL = Object.freeze({
  todo: 'Not started',
  ongoing: 'Upgrading',
  done: 'Completed',
});
