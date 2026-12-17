// Dashboard view. Builds its DOM once; components expose update() so state changes
// animate in place instead of re-rendering the page.
import { h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { computeStats, recentlyCompleted } from '../services/progress.js';
import { villageDoneIds } from '../village/derive.js';
import { exportVillage } from '../village/actions.js';
import { formatPercent } from '../ui/format.js';
import { createTownHallSelector } from '../ui/townHallSelector.js';
import { createProgressRing } from '../ui/progressRing.js';
import { createStatCard } from '../ui/statCard.js';
import { createStackedBar, createCategoryBars } from '../ui/bars.js';
import { createRecentList } from '../ui/recentList.js';
import { createQuickUpdate } from '../ui/quickUpdate.js';
import { createVillageCard } from '../ui/villageCard.js';

const SOURCE_LABEL = { bundled: 'Bundled data', imported: 'Imported data', sample: 'Sample data' };

export function mount(container, ctx) {
  const { store, repository, registry, toast, setActions, importDialog, villageImport } = ctx;

  let dataset = null;
  let source = null;
  let loadError = null;
  let loading = true;
  let loadedTH = null;
  let token = 0;

  // ---- components
  const selector = createTownHallSelector({
    levels: registry.levels, value: store.getState().selectedTH,
    onChange: (th) => store.actions.selectTH(th),
  });
  const ring = createProgressRing();
  const overall = createStackedBar();
  const statDone = createStatCard({ label: 'Completed', tone: 'done', iconName: 'checkCircle' });
  const statOngoing = createStatCard({ label: 'Ongoing', tone: 'ongoing', iconName: 'clock' });
  const statRemaining = createStatCard({ label: 'Remaining', tone: 'remaining', iconName: 'layers' });
  const categories = createCategoryBars();
  const recent = createRecentList();
  const quick = createQuickUpdate({ onSetStatus: (id, s) => store.actions.setStatus(id, s) });
  const villageCard = createVillageCard({
    onImport: () => villageImport.open(),
    onExport: () => exportVillage({ store, toast }),
    onUndo: () => { if (store.actions.undoVillage()) toast('Previous village restored.'); },
    onImportDataset: () => importDialog.open(),
    onSelectTH: (th) => store.actions.selectTH(th),
  });

  // ---- static pieces
  const heroTitle = h('h2', { class: 'hero__title' });
  const heroSub = h('p', { class: 'hero__sub' });
  const heroChips = h('div', { class: 'hero__eyebrow' });

  const hero = h('section', { class: 'card hero', 'aria-label': 'Overall progress' },
    ring.el,
    h('div', { class: 'hero__body' }, heroChips, heroTitle, heroSub, overall.el));

  const stats = h('section', { class: 'stats', 'aria-label': 'Upgrade counts' },
    statDone.el, statOngoing.el, statRemaining.el);

  const dataGrid = h('div', { class: 'dash-grid' },
    h('section', { class: 'card' },
      h('div', { class: 'card__head' }, h('h2', { class: 'card__title' }, 'Progress by category')),
      categories.el),
    h('section', { class: 'card' },
      h('div', { class: 'card__head' }, h('h2', { class: 'card__title' }, 'Recently upgraded')),
      recent.el));

  const quickCard = h('section', { class: 'card' },
    h('div', { class: 'card__head' },
      h('h2', { class: 'card__title' }, 'Quick update'),
      h('span', { class: 'card__meta' }, 'Set an upgrade’s status')),
    quick.el);

  // Sample-dataset banner
  const banner = h('div', { class: 'banner', role: 'status' },
    icon('alert', 20),
    h('div', { class: 'banner__text' },
      h('strong', null, 'Sample data. '),
      'These are placeholder items for testing the app, not real Clash of Clans upgrades.'),
    h('button', { class: 'btn btn--sm', type: 'button', onClick: removeSample }, icon('trash', 15), 'Remove sample'));

  // Empty / error state
  const emptyTitle = h('h2', { class: 'empty__title' });
  const emptyText = h('p', { class: 'empty__text' });
  const sampleBtn = h('button', { class: 'btn', type: 'button', onClick: loadSample }, 'Load sample data');
  const emptyCard = h('section', { class: 'card empty' },
    h('div', { class: 'empty__icon' }, icon('database', 28)),
    emptyTitle, emptyText,
    h('div', { class: 'empty__actions' },
      h('button', { class: 'btn btn--primary', type: 'button', onClick: () => importDialog.open() }, icon('upload', 17), 'Import dataset'),
      sampleBtn));

  const picker = h('section', { class: 'card dash-picker' },
    h('span', { class: 'dash-picker__label', id: 'th-label' }, 'Town Hall'),
    selector.el);

  const sections = [picker, banner, hero, stats, villageCard.el, emptyCard, dataGrid, quickCard];
  sections.forEach((s, i) => s.style.setProperty('--i', i));
  container.replaceChildren(...sections);

  const exportBtn = h('button', { class: 'btn btn--sm', type: 'button', 'aria-label': 'Export village', onClick: () => exportVillage({ store, toast }) },
    icon('download', 16), h('span', { class: 'btn__label' }, 'Export village'));
  setActions(
    exportBtn,
    h('button', { class: 'btn btn--primary btn--sm', type: 'button', onClick: () => villageImport.open() }, icon('upload', 16), 'Import village'));

  // ---- actions
  async function loadSample() {
    const th = store.getState().selectedTH;
    const res = await repository.loadSample(th);
    if (res.ok) toast(`Loaded sample data for Town Hall ${th}.`);
    else toast(res.errors[0], { type: 'error' });
  }

  function removeSample() {
    const th = store.getState().selectedTH;
    const ids = repository.removeImported(th);
    store.actions.forgetProgress(ids);
    quick.reset();
    toast('Sample data removed.');
  }

  // ---- data loading (guards against out-of-order responses)
  function applyResult(res) {
    dataset = res.dataset; source = res.source; loadError = res.error ?? null; loading = false;
  }

  function refresh() {
    const th = store.getState().selectedTH;
    loadedTH = th;
    const my = ++token;
    quick.reset();

    const cached = repository.peek(th);
    if (cached) { applyResult(cached); render(); return; }

    dataset = null; source = null; loadError = null; loading = true;
    render();
    repository.load(th).then((res) => {
      if (my !== token) return;
      applyResult(res);
      render();
    });
  }

  // ---- rendering
  function render() {
    const state = store.getState();
    const th = state.selectedTH;
    const derived = villageDoneIds(dataset, state.village);
    const s = computeStats(dataset, state.progress, derived);
    const hasData = !!dataset;

    selector.update(th);
    container.classList.toggle('is-loading', loading);
    exportBtn.disabled = !state.village;
    villageCard.update({ village: state.village, selectedTH: th, canUndo: !!state.villageBackup });

    ring.update(s.percent);
    overall.update(s);
    statDone.update(s.done, hasData ? `${formatPercent(s.percent)}% of ${s.total} upgrades` : '—');
    statOngoing.update(s.ongoing, hasData ? 'in progress right now' : '—');
    statRemaining.update(s.remaining, hasData ? 'not started yet' : '—');

    heroTitle.replaceChildren('Town Hall ', h('span', null, th));
    heroSub.textContent = loading ? 'Loading…'
      : hasData ? `${s.done} of ${s.total} upgrades complete`
        : 'No upgrade data for this Town Hall yet';
    heroChips.replaceChildren(...(hasData
      ? [
        h('span', { class: `chip ${source === 'sample' ? 'chip--warn' : 'chip--gold'}` }, icon('database', 13), SOURCE_LABEL[source]),
        derived.size ? h('span', { class: 'chip' }, icon('user', 13), `${derived.size} from your village`) : null,
      ]
      : []).filter(Boolean));

    banner.hidden = source !== 'sample';
    emptyCard.hidden = loading || hasData;
    dataGrid.hidden = !hasData;
    quickCard.hidden = !hasData;

    if (!loading && !hasData) {
      emptyTitle.textContent = loadError ? 'Couldn’t load upgrade data' : `No data for Town Hall ${th} yet`;
      emptyText.replaceChildren(...(loadError
        ? [loadError]
        : ['This app ships without invented upgrade numbers. Add a verified ',
          h('code', null, `data/upgrades/th${th}.json`),
          ' file, or import a dataset now. See ', h('code', null, 'data/README.md'), ' for the format.']));
      sampleBtn.hidden = !!loadError;
    }

    if (hasData) {
      categories.update(s.categories);
      recent.update(recentlyCompleted(dataset, state.progress));
      quick.update(dataset, state.progress, derived);
    }
  }

  // ---- subscriptions
  const unsubStore = store.subscribe((state) => {
    if (state.selectedTH !== loadedTH) refresh(); else render();
  });
  const unsubRepo = repository.subscribe(refresh);

  refresh();

  return function unmount() {
    token++;
    unsubStore();
    unsubRepo();
  };
}
