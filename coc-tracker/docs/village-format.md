# Village JSON format (`coc-tracker.village`, version 1)

This is **this app's own format**. It is **not** the official Clash of Clans API format and is not compatible with it. Other sources (such as a real in-game village export) are handled by separate importers; see "Other formats" below.

A village file records what a player *has*: their Town Hall, buildings, traps, heroes, troops, spells, pets, siege machines and hero equipment, each with a level.

- Machine-readable schema: [`village.schema.json`](village.schema.json) (JSON Schema 2020-12). The app's own validator is the authority.
- Working example: [`../data/examples/sample-village.json`](../data/examples/sample-village.json). It uses **placeholder names**, not real game data.
- A blank, valid template for any Town Hall can be downloaded from the Import village dialog.

## Shape

```json
{
  "format": "coc-tracker.village",
  "formatVersion": 1,
  "exportedAt": "2026-12-15T00:00:00Z",
  "player": { "name": "Example", "tag": "#ABC123", "experienceLevel": 100, "clanName": "Example Clan" },
  "townHall": 19,
  "buildings": [
    { "id": "example-building", "name": "Example Building", "level": 3 },
    { "id": "example-wall", "name": "Example Wall", "levels": [5, 5, 4] }
  ],
  "traps": [], "heroes": [], "troops": [], "spells": [],
  "pets": [ { "id": "example-pet", "level": 1, "hero": "example-hero" } ],
  "siegeMachines": [],
  "equipment": [ { "id": "example-gear", "level": 5, "hero": "example-hero" } ]
}
```

(Names and numbers above are format examples only.)

## Fields

| Field | Required | Notes |
|---|---|---|
| `format` | yes | Must be `"coc-tracker.village"`. |
| `formatVersion` | yes | Integer. This app reads version 1. A higher number is rejected with a message to update the app. |
| `townHall` | yes | Integer listed in `data/townhalls.json` (currently 1 to 19). Never hardcoded in the app. |
| `player` | no | `name` (max 60 characters), `tag` (stored as `#UPPERCASE`; a warning if it doesn't look like a tag), `experienceLevel` (1 to 999), `clanName`. |
| `exportedAt`, `source`, `sample` | no | Informational. `"sample": true` makes the app label the village as sample data. |
| Sections | no | `buildings`, `traps`, `heroes`, `troops`, `spells`, `pets`, `siegeMachines`, `equipment`. A missing section means "none". |

### Entries (every section)

| Field | Required | Notes |
|---|---|---|
| `id` | yes | Stable identifier, unique **within its section**, at most 80 characters. Imports match items by this id. |
| `name` | no | Display name. Defaults to a title-cased `id`. |
| `level` **or** `levels` | exactly one | `level` is one integer (1 to 999). Use `levels` (a list) for several copies of one item at different levels, for example `[5, 5, 4]`. |
| `hero` | no | Only for `pets` and `equipment`. The `id` of a hero in `heroes`. A warning appears if that hero isn't in the file. |

Unknown fields are ignored with a warning. Keys starting with `$` or `_` (for example `$comment`) are ignored silently.

## Validation

Before anything is saved, the file is checked for: valid JSON, the right `format` and `formatVersion`, a known `townHall`, correct types and ranges, duplicate ids within a section, and exactly one of `level` or `levels`.

**Max levels come from data, never from code.** If the upgrade dataset for the file's Town Hall (`data/upgrades/thN.json`) declares `maxLevels`, any level above an item's max is an error. Items without max-level data are not range-checked, and the dialog tells you how many weren't. If there is no dataset for that Town Hall, nothing is range-checked and the dialog says so.

## Import modes

The dialog shows a preview of exactly what would change before anything is saved.

| Mode | What happens |
|---|---|
| **Replace** | Your saved village becomes the file. Items not in the file are removed. Requires ticking a confirmation. |
| **Merge** | Keeps everything you have. Adds new items and raises levels. Lower levels in the file are ignored; nothing is removed. Copies of one item are compared position by position, highest first. Requires the same Town Hall. A blank player field is filled in; a different existing value is kept. |

If you have no saved village, the file is simply saved. After any import an **Undo** button restores the previous village (one step).

## Export

**Export village** downloads your saved village in this format, so the file can be imported again, here or on another device. It contains the village only, not the per-upgrade statuses you set by hand.

## Linking a village to upgrade data

An upgrade in a dataset may name an `item` (an id from the dataset's `maxLevels`), a target `level`, and optionally an `instance` (default 1). With a village imported for the same Town Hall, that upgrade counts as **done** when the village's copy number `instance` (highest first) of that item is at that level or higher. These upgrades show "from your village" in Quick update and count toward completion.

## Other formats

Each source format is a module in `js/village/formats/` that converts into the app's internal village model; `formats/index.js` lists them. Adding a format does not change the dialog, preview, merge engine or storage. See the importer contract at the top of `formats/trackerJson.js`.
