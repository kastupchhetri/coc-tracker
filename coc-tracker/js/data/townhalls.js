// Town Hall registry: the ONLY source of which Town Halls exist.
// Nothing in the code knows the lowest, highest or default level; it is all read from
// data/townhalls.json. A new Town Hall release = add one entry there (+ its dataset file).

export function validateRegistry(input) {
  const errors = [];
  if (!input || typeof input !== 'object' || !Array.isArray(input.townHalls)) {
    return { ok: false, errors: ['Registry must be an object with a "townHalls" array.'] };
  }

  const levels = [];
  const seen = new Set();
  input.townHalls.forEach((t, i) => {
    const n = t?.level;
    if (!Number.isInteger(n) || n < 1) return errors.push(`townHalls[${i}] needs an integer "level" of 1 or more.`);
    if (seen.has(n)) return errors.push(`Duplicate Town Hall level ${n}.`);
    seen.add(n);
    levels.push(n);
  });
  if (levels.length === 0) errors.push('"townHalls" is empty.');

  const itemTypes = [];
  const typeIds = new Set();
  for (const [i, t] of (Array.isArray(input.itemTypes) ? input.itemTypes : []).entries()) {
    if (!t || typeof t.id !== 'string' || !t.id) { errors.push(`itemTypes[${i}] needs an "id".`); continue; }
    if (typeIds.has(t.id)) { errors.push(`Duplicate item type "${t.id}".`); continue; }
    typeIds.add(t.id);
    itemTypes.push({ id: t.id, label: typeof t.label === 'string' && t.label ? t.label : t.id });
  }

  if (errors.length) return { ok: false, errors };

  levels.sort((a, b) => a - b);
  const latest = levels[levels.length - 1];
  // The configured default wins if it exists; otherwise fall back to the newest Town Hall.
  const preferred = input.defaultTownHall;
  const defaultTH = seen.has(preferred) ? preferred : latest;

  return {
    ok: true,
    errors: [],
    registry: {
      levels,
      first: levels[0],
      latest,
      defaultTH,
      itemTypes,
      has: (n) => seen.has(n),
    },
  };
}

export async function loadRegistry(path) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${path}`);
  const v = validateRegistry(await res.json());
  if (!v.ok) throw new Error(`${path} is invalid: ${v.errors[0]}`);
  return v.registry;
}
