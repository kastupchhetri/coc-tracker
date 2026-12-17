# Backup file format (`coc-tracker.backup`)

Created by **Settings → Download full backup**. It is the app's own format (not a Clash of Clans format).

```json
{
  "format": "coc-tracker.backup",
  "version": 1,
  "exportedAt": "2026-12-16T00:00:00.000Z",
  "app": { "name": "Upgrade Tracker" },
  "data": {
    "state": { "version": 4, "activeId": "…", "order": ["…"], "trash": null,
               "accounts": { "<id>": { "id", "name", "tag", "notes", "createdAt", "selectedTH",
                                         "progress": { "<upgradeId>": { "status", "startedAt?", "completedAt?" } },
                                         "village": { …village model, see village-format.md… } | null,
                                         "villageBackup": null } } },
    "datasets": { "<townHall>": { "dataset": { …see data/README.md… }, "sample": false, "importedAt": 0 } }
  }
}
```

* One entry per village in `accounts`: its own name, tag, notes, Town Hall, upgrade progress and imported village.
* `datasets` are the upgrade datasets stored on the device (shared by all villages).
* One-step import-undo buffers are not included.
* Everything is re-validated on restore. A dataset that fails validation is skipped with a warning; the rest still restores.

## Restoring

* **Add as new villages** (default): keeps everything you have and appends the backup's villages. Colliding names get “(restored)”. Datasets are only added for Town Halls you have none for; a different existing dataset is never overwritten.
* **Replace everything**: needs an explicit confirmation. Before any restore (or erase) a copy of the current data is saved on the device so **Undo** works. If that copy cannot be saved, nothing is changed.

A single-village file (`coc-tracker.village`) is not a backup; use **Import village** for it.
