// Format registry: the single place that knows which village file formats exist.
//
// To support another source (an official-API response, a third-party tool's export, …):
//   1. add a module here that implements the importer contract (see trackerJson.js)
//   2. add it to `formats` below
// Nothing else changes: the dialog, preview, merge engine and store only see the
// canonical village model.

import { trackerJson, FORMAT_ID } from './trackerJson.js';
import { clashExport } from './clashExport.js';

const formats = [trackerJson, clashExport];

export const DEFAULT_EXPORT_FORMAT = FORMAT_ID;

export function registerFormat(format) { formats.push(format); }
export const listFormats = () => formats.map(({ id, label, serialize }) => ({ id, label, canExport: typeof serialize === 'function' }));

/**
 * Detect the format of already-parsed JSON and convert it to a canonical village.
 * loadMaxLevels(townHall) -> Promise<Map|null> is optional and supplies max-level data
 * so the importer can range-check levels. loadIdMap() -> Promise<{map, meta}|null> supplies the
 * numeric-ID mapping; options (e.g. { townHall }) carries choices the user made in the dialog.
 */
export async function parseVillage(raw, { registry, loadMaxLevels, loadIdMap, options } = {}) {
  const format = formats.find((f) => f.detect(raw));
  if (!format) {
    return {
      ok: false, warnings: [], importer: null,
      errors: [`This file is not a recognised village format. Supported: ${formats.map((f) => f.label).join('; ')}.`],
    };
  }

  // Formats that identify items by numeric ID get the (optional) ID map; they report it missing themselves.
  let idMap = null;
  if (format.needsIdMap && loadIdMap) {
    try { idMap = await loadIdMap(); } catch { idMap = null; }
  }

  const th = format.townHallOf?.(raw, options);
  let maxLevels = null;
  if (loadMaxLevels && Number.isInteger(th) && registry?.has(th)) {
    try { maxLevels = await loadMaxLevels(th); } catch { maxLevels = null; }
  }

  const res = format.parse(raw, { registry, maxLevels, idMap, options });
  return { ...res, importer: { id: format.id, label: format.label } };
}

export function serializeVillage(village, formatId = DEFAULT_EXPORT_FORMAT, meta) {
  const format = formats.find((f) => f.id === formatId && typeof f.serialize === 'function');
  if (!format) throw new Error(`No exporter for format "${formatId}".`);
  return format.serialize(village, meta);
}
