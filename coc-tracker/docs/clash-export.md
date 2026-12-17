# Raw Clash of Clans village export

The app reads the raw village JSON exported from the game (top-level `tag`, `timestamp`, `buildings`, `units`, `heroes`, `buildings2`, … with numeric IDs like `{"data": 28000000, "lvl": 71, "timer": 91916}`). Upload it directly in **Import village**; no conversion is needed. It is detected by structure (`tag` + `timestamp` + item lists, and no `format` field). Our own format (`coc-tracker.village`) still works exactly as before.

**Important:** item names come only from `data/ids/clash-export.json`, which currently has **no entries** (see `data/ids/README.md`). Until verified entries are added, an upload is read and previewed, every item is listed as "unsupported (no verified name)", and nothing is imported. No ID is ever guessed.

## How it is read

| Raw list | Becomes | Base |
|---|---|---|
| `buildings`, `traps`, `units` (troops), `siege_machines`, `heroes`, `spells`, `pets`, `equipment` | the matching village section | Home Village |
| `buildings2`, `traps2`, `units2`, `heroes2` | stored separately under the village (`extra.clashExport.builderBase`) | Builder Base |
| `helpers`, `decos`, `obstacles`, `house_parts`, `skins`, `building_variants`, `sceneries`, `boosts` | counted in the preview, kept in the original file | not tracked |

* **Entry** `{ data, lvl, cnt?, timer? }`: `data` is the numeric ID, `lvl` the level, `cnt` an optional quantity (default 1). Several entries for one ID, or `cnt` above 1, become several copies in the `levels` list, highest first.
* **Tag**: normalised to `#UPPERCASE`; if unreadable it is kept as written with a warning.
* **Town Hall**: taken from a mapped building with `role: "townHall"`. If that is absent, ambiguous or not a Town Hall this app lists, the dialog asks you to choose it. A choice never overrides a verified detection.
* **Upgrades in progress**: an entry with a `timer` keeps its current `lvl`. The level being built is never counted as done. Timers are recorded and shown in the preview (assumed to be seconds, which is not verified).
* **Validation of mappings**: an ID mapped to a different section or base than the list it appears in is reported as unsupported, not imported.
* **Duplicates** of one-per-village items (heroes, troops, …) are kept as separate copies and flagged.

## Nothing is silently dropped

Unsupported entries (with ID, reason, count, levels, timers), untracked sections, unknown top-level fields and unrecognised entry fields are all listed in the preview. The whole original JSON is stored with the village (`extra.original`, up to about 800 KB, otherwise the preview says so), and so are the unsupported entries. They travel in full backups. The village export in our own format does not contain Builder Base data or the original file; the export message says so.

## Assumptions to confirm

* `*2` lists are the Builder Base.
* `cnt` is a quantity and `timer` is seconds remaining at `timestamp`.
