# ID map for raw Clash of Clans village exports

The raw export names every item by a numeric game ID (for example `{"data": 28000000, "lvl": 71}`). `clash-export.json` is the only place the app learns what an ID means. **It currently has no entries**: no verified ID list was available, and nothing is guessed. Until entries are added, an uploaded raw export is read, previewed and kept, but every item is reported as "unsupported (no verified name)".

## Entry format

```json
{ "gameId": 1000000, "section": "buildings", "base": "home", "id": "dataset-item-id",
  "name": "Display name", "role": "townHall", "source": "source-id" }
```

* `section`: `buildings`, `traps`, `troops`, `spells`, `heroes`, `pets`, `siegeMachines` or `equipment`. It must match the raw list the ID appears in (`units` is `troops`, `siege_machines` is `siegeMachines`).
* `base`: `home`, or `builder` for the `*2` lists.
* `id`: use the same id as the item's `maxLevels` entry in `data/upgrades/thN.json`, so an imported level lines up with upgrade steps.
* `role: "townHall"`: marks the Town Hall building. Its `lvl` in the export is used as the village's Town Hall. Without such an entry the importer asks the user to pick the Town Hall.
* `source`: required, an `id` from `sources`. `verifiedAt` is required once there are entries.

Rules: one entry per `gameId`; every entry cites a source; unsourced files are rejected at load. Read the numbers from a source, never from memory. A mapping built by a script belongs in `tools/` so it can be regenerated and audited.
