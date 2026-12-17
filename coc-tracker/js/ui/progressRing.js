import { h, svg } from './dom.js';
import { animateNumber, formatPercent } from './format.js';

const R = 78;
const C = 2 * Math.PI * R;

export function createProgressRing() {
  const value = svg('circle', {
    class: 'ring__value', cx: 92, cy: 92, r: R,
    'stroke-dasharray': C.toFixed(2), 'stroke-dashoffset': C.toFixed(2),
  });

  const graphic = svg('svg', { viewBox: '0 0 184 184', 'aria-hidden': 'true' },
    svg('defs', null,
      svg('linearGradient', { id: 'ring-grad', x1: '0', y1: '0', x2: '1', y2: '1' },
        svg('stop', { offset: '0', 'stop-color': '#ffdf8a' }),
        svg('stop', { offset: '0.5', 'stop-color': '#f6c453' }),
        svg('stop', { offset: '1', 'stop-color': '#ff7a1a' }))),
    svg('circle', { class: 'ring__track', cx: 92, cy: 92, r: R }),
    value);

  const num = h('span', null, '0');
  const el = h('div', { class: 'ring', role: 'img', 'aria-label': 'Overall completion 0 percent' },
    graphic,
    h('div', { class: 'ring__center' },
      h('div', { class: 'ring__pct' }, num, h('small', null, '%')),
      h('div', { class: 'ring__label' }, 'Complete')));

  return {
    el,
    update(percent) {
      const p = Math.max(0, Math.min(100, percent));
      value.setAttribute('stroke-dashoffset', (C * (1 - p / 100)).toFixed(2));
      animateNumber(num, p, { format: formatPercent });
      el.setAttribute('aria-label', `Overall completion ${formatPercent(p)} percent`);
    },
  };
}
