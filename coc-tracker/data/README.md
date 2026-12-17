# Game data

All game data lives in this folder and **nowhere in the JavaScript**. The code has no built-in list of Town Halls, no highest level and no max levels. Generated upgrade data is stored one file per Town Hall in `upgrades/`. The original Goblins Farm JSON export is retained in `source/goblinsfarm/` so the conversion is reproducible. Unknown values remain absent; the generator does not estimate or interpolate them.

## Which Town Halls exist: `townhalls.json`

```json
{
  "schemaVersion": 1,
  "defaultTownHall": 19,
  "townHalls": [ { "level": 1 }, …, { "level": 19 } ],
  "itemTypes": [ { "id": "building", "label": "Buildings" }, … ]
}
```

- The selector, validation and storage all read this list. **Nothing assumes a latest Town Hall.**
- `defaultTownHall` is what a new user starts on. If it is missing or not listed, the newest listed Town Hall is used.
- `itemTypes` defines the allowed values for `maxLevels[].type` (buildings, troops, spells, heroes, pets, equipment). Add a type here to support a new kind of item.

### When a new Town Hall is released

1. Add `{ "level": 20 }` to `townHalls` in `townhalls.json` (and change `defaultTownHall` if you want it as the start level).
2. Add `data/upgrades/th20.json` with that Town Hall’s verified data.
3. Bump `VERSION` in `service-worker.js` so installed copies refresh.

No code changes are needed.

## Per-Town-Hall dataset: `upgrades/thN.json`

```json
{
  "schemaVersion": 1,
  "townHall": 19,
  "name": "optional label",
  "source": "optional: where this data came from",
  "categories": [ { "id": "defenses", "label": "Defenses" } ],
  "maxLevels": [
    { "id": "example-item", "name": "Example item", "type": "building", "maxLevel": 10 }
  ],
  "upgrades": [
    { "id": "th19-example-lv10", "name": "Example item", "category": "defenses", "item": "example-item", "level": 10 }
  ]
}
```

(The names and numbers above are format examples only.)

| Field | Required | Notes |
|---|---|---|
| `townHall` | yes | Must be listed in `townhalls.json` and match the file name. |
| `maxLevels[]` | no | The **maximum level of each item at this Town Hall**, taken from the game. One entry per building, troop, spell, hero, pet or equipment piece. `type` must be an id from `itemTypes`. |
| `upgrades[].id` | yes | **Unique and stable.** User progress is saved against this id, so never reuse or rename one. |
| `upgrades[].name` | yes | Display name. |
| `upgrades[].category` | yes | Must match a declared category id. |
| `upgrades[].item` | no | References a `maxLevels[].id`. |
| `upgrades[].level` | no | Shown as “Lv N”. If `item` is set, the import is **rejected** when `level` exceeds that item’s `maxLevel`, so a typo can’t slip in. |
| `upgrades[].type` | no | Which Upgrades-page group the step belongs to (an id from `itemTypes`: building, trap, troop, spell, hero, pet, siege, equipment). Optional when `item` is set (the item's type is used). If both are given they must agree, otherwise the import is rejected. A step with neither lands in "Other". |
| `upgrades[].instance` | no | Positive integer: which copy of a building this step is for (1 = first). Lets you track several buildings of one type. A village copy counts when its level reaches `level`; copies are matched highest level first. Default 1. |
| `upgrades[].cost` | no | `{ "resource": "…", "amount": 1234 }`. Whole-number amount (0 is a real value). Leave the field out when you do not know it. |
| `upgrades[].duration` | no | Seconds, whole number (0 = instant). Leave out when unknown. |
| `upgrades[].unlockTH` | no | The Town Hall at which this upgrade becomes available. Must be a known Town Hall no higher than the file's. |
| `upgrades[].source` | no | The `id` of an entry in `sources`. |
| `maxLevels[].unlockTH` | no | First Town Hall that has this item. |
| `maxLevels[].copies` | no | How many of it exist at this Town Hall (e.g. number of buildings). |
| `sources[]` | no | `{ "id", "name", "url?", "retrievedAt?" }`. Where the numbers came from. `url` must be http(s). |
| `verifiedAt` | no | `YYYY-MM-DD`: the day the whole file was last checked against its sources. |
| `categories` | no | If omitted, derived from the upgrades. Declare them to control order and labels. |
| other upgrade fields | no | Kept untouched (cost, duration, …) for future features. |

Each upgrade entry is **one trackable step** (for example one building at one target level). The dashboard counts each entry once.

Max levels differ per Town Hall, so each `thN.json` carries its own `maxLevels`. Copy them from the game or a source you trust, and put that source in `source`.

## Verified data only

Every number in `data/upgrades/` must come from a source you can name. **Unknown means absent**: leave the field out and the app shows "Not available". Never estimate, interpolate, copy a neighbouring level or carry a value over from another Town Hall. A file may be partial; add `sources` and `verifiedAt` as soon as anything in it is verified. See [`SOURCES.md`](SOURCES.md) for the checklist.

Check your work with `npm run check-data` (validates each `thN.json` and prints, per Town Hall, how much is known: costs, durations, sources, last-verified date).

## Missing data and the Upgrades page

The Upgrades page groups steps into Buildings, Traps, Troops, Spells, Heroes, Pets, Siege Machines and Hero Equipment. A group with no steps is shown as "No data", and the "Data coverage by Town Hall" panel lists which Town Halls have a dataset (bundled, imported or sample). Nothing is filled in for missing Town Halls. Steps without `item` cannot be matched to an imported village.

## Sample file

`examples/sample.json` contains clearly-labelled placeholder names so you can try the interface. It is flagged as sample data in the app and can be removed in one click. It is not real game data.


## Generate the bundled upgrade data

Run:

```bash
npm run generate-data
npm run check-data
npm test
```

The generator reads `data/source/goblinsfarm/` by default. To use another extracted source folder:

```bash
node tools/generate-upgrades.mjs /path/to/extracted/data
```

It creates `data/upgrades/th1.json` through `th19.json`. It uses the source level records for per-level costs, durations and Town Hall requirements. The Town Hall building's individual costs are derived as differences between the source's cumulative Town Hall totals. Upgrade entries preserve their queue as `builder`, `laboratory` or `pet`.

The current conversion includes Home Village buildings, traps, troops, spells, heroes, pets and siege machines. Hero equipment, guardians, squads, Builder Base and Clan Capital collections are deliberately excluded. Equipment/Blacksmith requirements can be added in a later stage.

The source export reports game build `19.32.5` and read date `2026-11-27`. It is a single named source and has not yet been independently cross-checked, so generated files deliberately omit `verifiedAt`. Missing costs, durations, unlock requirements or copy counts remain absent rather than guessed.
