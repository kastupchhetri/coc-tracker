// Upgrades page: every upgrade for the selected Town Hall, grouped by type, with status
// controls, filters and progress. Imported village data marks matching upgrades completed.
import { h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { computeStats } from '../services/progress.js';
import { buildCatalog, viewCatalog, emptyTypes } from '../services/catalog.js';
import { villageDoneIds, villageIndex } from '../village/derive.js';
import { createDatasetLoader } from '../data/datasetLoader.js';
import { formatPercent } from '../ui/format.js';
import { createTownHallSelector } from '../ui/townHallSelector.js';
import { createProgressRing } from '../ui/progressRing.js';
import { createStackedBar } from '../ui/bars.js';
import { createTypeTiles } from '../ui/typeTiles.js';
import { createUpgradeToolbar } from '../ui/upgradeToolbar.js';
import { createUpgradeList } from '../ui/upgradeList.js';
import { createDataQuality } from '../ui/dataQuality.js';
import { createCoverage } from '../ui/coverage.js';

const SOURCE_LABEL = { bundled: 'Bundled data', imported: 'Imported data', sample: 'Sample data' };
const EMPTY = { query: '', type: '', category: '', status: '' };
let savedFilters = { ...EMPTY }; // survives leaving and returning to the page

export function mount(container, ctx) {
  const { store, repository, registry, toast, setActions, importDialog, villageImport } = ctx;

  let filters = { ...savedFilters };
  let catalog = null;
  let catalogFor = null; // dataset the catalog was built from

  // ---- components
  const selector = createTownHallSelector({ levels: registry.levels, value: store.getState().selectedTH, onChange: (th) => store.actions.selectTH(th) });
  const ring = createProgressRing();
  const overall = createStackedBar();
  const tiles = createTypeTiles({ onSelect: (type) => setFilters({ type }) });
  const toolbar = createUpgradeToolbar({ onChange: (patch) => setFilters(patch) });
  const list = createUpgradeList({ onSetStatus: (id, s) => store.actions.setStatus(id, s) });
  const coverage = createCoverage({ repository, registry, onSelectTH: (th) => store.actions.selectTH(th) });

  // ---- static pieces
  const heroTitle = h('h2', { class: 'hero__title' });
  const heroSub = h('p', { class: 'hero__sub' });
  const heroChips = h('div', { class: 'hero__eyebrow' });
  const hero = h('section', { class: 'card hero', 'aria-label': 'Overall completion' },
    ring.el, h('div', { class: 'hero__body' }, heroChips, heroTitle, heroSub, overall.el));

  const picker = h('section', { class: 'card dash-picker' },
    h('span', { class: 'dash-picker__label' }, 'Town Hall'), selector.el);

  const villageNote = h('div', { class: 'banner banner--info', role: 'status' });
  const sampleNote = h('div', { class: 'banner', role: 'status' }, icon('alert', 20),
    h('div', { class: 'banner__text' }, h('strong', null, 'Sample data. '), 'Placeholder items for testing, not real Clash of Clans upgrades.'));
  const missing = h('section', { class: 'card notice', 'aria-label': 'Missing data' });

  const emptyTitle = h('h2', { class: 'empty__title' });
  const emptyText = h('p', { class: 'empty__text' });
  const sampleBtn = h('button', { class: 'btn', type: 'button', onClick: loadSample }, 'Load sample data');
  const emptyCard = h('section', { class: 'card empty' },
    h('div', { class: 'empty__icon' }, icon('database', 28)), emptyTitle, emptyText,
    h('div', { class: 'empty__actions' },
      h('button', { class: 'btn btn--primary', type: 'button', onClick: () => importDialog.open() }, icon('upload', 17), 'Import dataset'),
      sampleBtn));

  const quality = createDataQuality();
  const coverageBox = h('details', { class: 'card coverage-box', onToggle: (e) => { if (e.target.open) coverage.refresh(store.getState().selectedTH); } },
    h('summary', { class: 'coverage-box__head' }, 'Data coverage by Town Hall'), coverage.el);

  const sections = [picker, sampleNote, villageNote, hero, tiles.el, toolbar.el, missing, list.el, emptyCard, quality.el, coverageBox];
  sections.forEach((s, i) => s.style.setProperty('--i', Math.min(i, 8)));
  container.replaceChildren(...sections);

  setActions(h('button', { class: 'btn btn--primary btn--sm', type: 'button', onClick: () => villageImport.open() }, icon('upload', 16), 'Import village'));

  // ---- actions
  function setFilters(patch) {
    filters = { ...filters, ...patch };
    savedFilters = { ...filters };
    render();
  }

  async function loadSample() {
    const th = store.getState().selectedTH;
    const res = await repository.loadSample(th);
    if (res.ok) toast(`Loaded sample data for Town Hall ${th}.`);
    else toast(res.errors[0], { type: 'error' });
  }

  // ---- data
  const loader = createDatasetLoader(repository, () => render());
  let loadedTH = null;

  function ensureLoaded() {
    const th = store.getState().selectedTH;
    if (th !== loadedTH) { loadedTH = th; loader.load(th); return true; }
    return false;
  }

  // ---- render
  function render() {
    const state = store.getState();
    const th = state.selectedTH;
    const { dataset, source, error, loading } = loader.state;
    const has = !!dataset;

    if (has && dataset !== catalogFor) { catalog = buildCatalog(dataset, registry.itemTypes); catalogFor = dataset; }
    if (!has) { catalog = null; catalogFor = null; }

    const village = has && state.village && state.village.townHall === dataset.townHall ? state.village : null;
    const derived = villageDoneIds(dataset, village);
    const stats = computeStats(dataset, state.progress, derived);
    const view = has ? viewCatalog(catalog, { progress: state.progress, derived, owned: villageIndex(village) }, filters) : null;

    quality.update(dataset, source);
    selector.update(th);
    ring.update(stats.percent);
    overall.update(stats);

    heroTitle.replaceChildren('Town Hall ', h('span', null, th));
    heroSub.textContent = loading ? 'Loading…' : has ? `${stats.done} of ${stats.total} upgrades completed` : 'No verified upgrade data for this Town Hall yet';
    heroChips.replaceChildren(...(has ? [
      h('span', { class: `chip ${source === 'sample' ? 'chip--warn' : 'chip--gold'}` }, icon('database', 13), SOURCE_LABEL[source]),
      derived.size ? h('span', { class: 'chip' }, icon('user', 13), `${derived.size} matched from your village`) : null,
    ] : []).filter(Boolean));

    sampleNote.hidden = source !== 'sample';
    renderVillageNote(state, th, dataset, has, derived);

    for (const el of [tiles.el, toolbar.el, list.el]) el.hidden = !has;
    emptyCard.hidden = loading || has;
    if (has) {
      tiles.update(view.groups, filters.type);
      toolbar.update({ filters, categories: stats.categories, groups: view.groups, shown: view.shownSteps, total: view.totalSteps, active: view.filtersActive });
      list.update(view);
      renderMissing(catalog, dataset);
    } else {
      missing.hidden = true;
      if (!loading) renderEmpty(th, error);
    }
    if (!has && !loading) coverageBox.open = true;
    if (coverageBox.open) coverage.refresh(th);
  }

  function renderVillageNote(state, th, dataset, has, derived) {
    const v = state.village;
    villageNote.hidden = !has;
    if (!has) return;
    const act = (label, fn) => h('button', { class: 'btn btn--sm', type: 'button', onClick: fn }, label);
    if (!v) {
      villageNote.replaceChildren(icon('user', 20), h('div', { class: 'banner__text' }, 'No village imported. Import one to mark upgrades you already have as completed.'), act('Import village', () => villageImport.open()));
    } else if (v.townHall !== dataset.townHall) {
      villageNote.replaceChildren(icon('alert', 20), h('div', { class: 'banner__text' }, `Your village is Town Hall ${v.townHall}, so it isn't matched to Town Hall ${th} upgrades.`), act(`View Town Hall ${v.townHall}`, () => store.actions.selectTH(v.townHall)));
    } else {
      villageNote.replaceChildren(icon('check', 20), h('div', { class: 'banner__text' }, `${derived.size} upgrade${derived.size === 1 ? '' : 's'} marked completed from your imported village${v.player.name ? ` (${v.player.name})` : ''}. Those can't be changed here; update the village instead.`));
    }
  }

  function renderMissing(cat, dataset) {
    const notes = [];
    const none = emptyTypes(cat).map((g) => g.label);
    if (none.length) notes.push(`No verified data yet for: ${none.join(', ')}.`);
    if (cat.unlinked) notes.push(`${cat.unlinked} upgrade${cat.unlinked === 1 ? ' is' : 's are'} not linked to an item, so they can't be matched to your village.`);
    if (!dataset.maxLevels.length) notes.push('This dataset has no max-level list, so village levels are not range-checked.');
    missing.hidden = notes.length === 0;
    missing.replaceChildren(h('strong', null, 'Missing or incomplete data'), h('ul', null, notes.map((n) => h('li', null, n))));
  }

  function renderEmpty(th, error) {
    emptyTitle.textContent = error ? 'Couldn’t load upgrade data' : `No verified upgrade data for Town Hall ${th}`;
    emptyText.replaceChildren(...(error ? [error] : [
      'This app only shows upgrades from verified datasets and never fills gaps with guesses. Add ',
      h('code', null, `data/upgrades/th${th}.json`), ' or import a dataset. The coverage list below shows which Town Halls have data.']));
    sampleBtn.hidden = !!error;
  }

  const unsub = store.subscribe(() => { if (!ensureLoaded()) render(); });
  ensureLoaded();
  const unsubRepo = repository.subscribe(() => { loadedTH = null; ensureLoaded(); });

  return function unmount() { loader.dispose(); coverage.dispose(); unsub(); unsubRepo(); };
}
