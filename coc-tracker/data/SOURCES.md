# Data sources and verification policy

**Current status: no verified upgrade data is bundled.** `data/upgrades/` is empty, so every Town Hall (1 to 19) shows "No data". Run `npm run check-data` for the live per-Town-Hall status. The only dataset in the repo is `data/examples/sample.json`, placeholder values for trying the UI, labelled as such everywhere.

## What counts as verified

A value goes into a `thN.json` only if all of these hold:

1. It was read directly from a named source: the game itself, an official Supercell post or release note, or a community database that you opened and read (not recalled from memory).
2. For maximum levels, costs and durations, it agrees with a **second independent source**, or was read in-game. Disagreements are left out until resolved.
3. The source is listed in the file's `sources` (name, URL, retrieval date) and each record cites it with `source`.
4. `verifiedAt` is the day you last re-checked the file. Balance updates change costs and times, so re-verify after each game update.

## Fields you can fill in

Per upgrade step: `cost`, `duration`, `unlockTH`, `source`. Per item: `maxLevel`, `unlockTH`, `copies`. See `data/README.md`.

## Building it incrementally

* Add one Town Hall file at a time. A file may contain only the items you have verified: the app reports the rest as missing rather than hiding it.
* Do not pad a file with records to make it look complete. A step you cannot verify (including the level a troop or building starts at) is simply not there.
* Items that exist only at a later Town Hall belong only in that Town Hall's file, with `unlockTH`.

## Suitable sources

Machine-readable community datasets (for example MIT-licensed JSON collections of the game data) are the practical route for thousands of records, because they can be converted by a script instead of retyped. Record the repository, commit and date in `sources`. The conversion script itself belongs in `tools/`, so the data can be regenerated and audited.
