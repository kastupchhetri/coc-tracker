// "Data sources & quality": where the dataset came from, when it was verified, and what is still missing.
import { h } from './dom.js';
import { datasetReport } from '../services/completeness.js';

export function createDataQuality() {
  const body = h('div', { class: 'quality__body' });
  const el = h('details', { class: 'card coverage-box quality', hidden: true },
    h('summary', { class: 'coverage-box__head' }, 'Data sources & quality'), body);

  return {
    el,
    update(dataset, source) {
      el.hidden = !dataset;
      if (!dataset) return;
      const r = datasetReport(dataset);
      const sample = source === 'sample';
      body.replaceChildren(
        sample ? h('p', { class: 'msg-warn' }, 'This is placeholder sample data for trying the app. It is not real Clash of Clans data and has no verified sources.') : null,
        h('dl', { class: 'quality__grid' },
          h('div', null, h('dt', null, 'Last verified'), h('dd', { class: r.verifiedAt ? '' : 'is-na' }, r.verifiedAt ?? 'Not available')),
          h('div', null, h('dt', null, 'Upgrades'), h('dd', null, String(r.steps))),
          h('div', null, h('dt', null, 'Costs'), h('dd', { class: r.withCost ? '' : 'is-na' }, r.withCost ? `${r.withCost} of ${r.steps} upgrades` : 'Not available')),
          h('div', null, h('dt', null, 'Durations'), h('dd', { class: r.withDuration ? '' : 'is-na' }, r.withDuration ? `${r.withDuration} of ${r.steps} upgrades` : 'Not available')),
          h('div', null, h('dt', null, 'Unlock Town Hall'), h('dd', { class: r.itemsWithUnlock ? '' : 'is-na' }, r.itemsWithUnlock ? `${r.itemsWithUnlock} of ${r.items} items` : 'Not available')),
          h('div', null, h('dt', null, 'Building copies'), h('dd', { class: r.itemsWithCopies ? '' : 'is-na' }, r.itemsWithCopies ? `${r.itemsWithCopies} of ${r.items} items` : 'Not available'))),
        h('h3', { class: 'quality__h' }, 'Sources'),
        r.sources.length
          ? h('ul', { class: 'quality__list' }, r.sources.map((s) => h('li', null,
            s.url ? h('a', { class: 'link', href: s.url, target: '_blank', rel: 'noopener noreferrer' }, s.name) : s.name,
            s.retrievedAt ? ` · retrieved ${s.retrievedAt}` : '')))
          : h('p', { class: 'is-na' }, dataset.source ? `Only a free-text note: ${dataset.source}` : 'No sources recorded.'),
        r.missing.length
          ? h('div', null, h('h3', { class: 'quality__h' }, 'Not available in this dataset'), h('ul', { class: 'quality__list' }, r.missing.map((m) => h('li', null, m))))
          : h('p', null, 'Nothing is marked as missing.'));
    },
  };
}
