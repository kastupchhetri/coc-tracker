// "Which Town Halls have verified data?": makes missing datasets explicit.
import { h } from './dom.js';

const SOURCE = { bundled: 'bundled', imported: 'imported', sample: 'SAMPLE' };

export function createCoverage({ repository, registry, onSelectTH }) {
  const list = h('ul', { class: 'coverage' });
  const summary = h('p', { class: 'card__meta' }, 'Checking…');
  const el = h('div', null, summary, list);
  let token = 0;

  return {
    el,
    async refresh(currentTH) {
      const my = ++token;
      const rows = await repository.coverage(registry.levels);
      if (my !== token) return;
      const have = rows.filter((r) => r.count > 0);
      const failed = rows.filter((r) => r.error);
      summary.textContent = have.length
        ? `${have.length} of ${rows.length} Town Halls have upgrade data. The rest are missing and nothing is guessed for them.`
        : `No Town Hall has upgrade data yet (${rows.length} checked). Nothing is guessed.`;
      if (failed.length) summary.textContent += ` ${failed.length} could not be loaded.`;

      list.replaceChildren(...rows.map((r) => h('li', { class: `coverage__item${r.count ? ' has' : ''}${r.th === currentTH ? ' is-current' : ''}` },
        h('button', { type: 'button', class: 'coverage__btn', onClick: () => onSelectTH(r.th), 'aria-label': `Town Hall ${r.th}` },
          h('span', { class: 'coverage__th' }, `TH${r.th}`),
          h('span', { class: 'coverage__state' },
            r.error ? 'error' : r.count ? `${r.count} · ${SOURCE[r.source] ?? r.source}` : 'missing')))));
    },
    dispose() { token++; },
  };
}
