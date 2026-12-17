// Validate every bundled dataset and print what is known and what is missing, per Town Hall.
// Usage: node tools/check-data.mjs        (exit code 1 if any dataset file is invalid)
// No dependencies. Reads data/townhalls.json and data/upgrades/thN.json.
import { readFileSync, existsSync } from 'node:fs';
import { validateDataset } from '../js/data/schema.js';
import { datasetReport } from '../js/services/completeness.js';

const root = new URL('../', import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));

export function checkAll({ townhalls = read('data/townhalls.json'), load = (th) => (existsSync(new URL(`data/upgrades/th${th}.json`, root)) ? read(`data/upgrades/th${th}.json`) : null) } = {}) {
  const levels = townhalls.townHalls.map((t) => t.level);
  const registry = { has: (n) => levels.includes(n), levels, itemTypes: townhalls.itemTypes ?? [] };
  return levels.map((th) => {
    let json;
    try { json = load(th); } catch (e) { return { th, state: 'invalid', errors: [`Cannot read file: ${e.message}`] }; }
    if (!json) return { th, state: 'missing' };
    const v = validateDataset(json, { registry, expectedTH: th });
    if (!v.ok) return { th, state: 'invalid', errors: v.errors };
    return { th, state: 'ok', report: datasetReport(v.dataset) };
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const rows = checkAll();
  for (const r of rows) {
    if (r.state === 'missing') console.log(`TH${String(r.th).padEnd(3)} missing  (no data/upgrades/th${r.th}.json)`);
    else if (r.state === 'invalid') console.log(`TH${String(r.th).padEnd(3)} INVALID  ${r.errors.join(' | ')}`);
    else {
      const x = r.report;
      console.log(`TH${String(r.th).padEnd(3)} ${x.complete ? 'complete' : 'partial '}  ${x.steps} upgrades · cost ${x.percent.cost}% · time ${x.percent.duration}% · sourced ${x.percent.source}% · verified ${x.verifiedAt ?? 'never'}`);
      for (const m of x.missing) console.log(`        missing: ${m}`);
    }
  }
  const bad = rows.filter((r) => r.state === 'invalid').length;
  console.log(`\n${rows.filter((r) => r.state === 'ok').length}/${rows.length} Town Halls have data, ${bad} invalid.`);
  process.exit(bad ? 1 : 0);
}
