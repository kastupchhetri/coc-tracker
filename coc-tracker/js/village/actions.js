// App-level village actions that touch files. Kept out of the UI components.
import { serializeVillage } from './formats/index.js';
import { emptyVillage } from './model.js';
import { downloadJSON, villageFileName, safeFileName } from './download.js';

export function exportVillage({ store, toast }, accountId = store.getState().activeId) {
  const village = store.getState().accounts[accountId]?.village;
  if (!village) {
    toast('There is no village to export yet. Import one first.', { type: 'error' });
    return false;
  }
  const name = villageFileName(village);
  downloadJSON(name, serializeVillage(village));
  toast(village.extra ? `Exported ${name}. Builder Base data and the original export are not part of this format; a full backup keeps them.` : `Exported ${name}`);
  return true;
}

/** A valid, empty file for the chosen Town Hall that users can fill in by hand. */
export function downloadTemplate(townHall) {
  const data = serializeVillage(emptyVillage(townHall));
  delete data.source;
  data.$comment = 'Fill in the arrays. Each entry is {"id": "...", "name": "...", "level": N} or, for several copies, {"id": "...", "levels": [N, N]}. See docs/village-format.md. Custom format, not the official Clash of Clans API format.';
  downloadJSON(`${safeFileName('coc-village-template', `th${townHall}`)}.json`, data);
}
