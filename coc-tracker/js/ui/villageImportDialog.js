// "Import village" dialog. Two steps, nothing is saved until the final Apply:
//   1. choose a file / paste JSON  -> validated live
//   2. review                      -> preview of exactly what would change + replace/merge choice
import { h } from './dom.js';
import { parseVillage, listFormats } from '../village/formats/index.js';
import { planImport, MODE } from '../village/diff.js';
import { maxLevelIndex } from '../village/derive.js';
import { loadIdMap } from '../village/formats/idMap.js';
import { downloadTemplate } from '../village/actions.js';
import { clashReport } from './clashReport.js';
import { messageList, incomingSummary, planView } from './villagePreview.js';

const MODE_INFO = {
  [MODE.MERGE]: ['Merge with my village', 'Keeps everything you have. Adds new items and raises levels. Lower levels in the file are ignored and nothing is removed.'],
  [MODE.REPLACE]: ['Replace my village', 'Your saved village becomes this file. Anything not in the file is removed.'],
};

export function createVillageImportDialog({ store, repository, registry, toast }) {
  let parsed = null;
  let mode = null;
  let confirmed = false;
  let timer = null;
  let token = 0;

  // ---- step 1
  const file = h('input', { class: 'file-input', type: 'file', accept: '.json,application/json', 'aria-label': 'Choose a village JSON file', onChange: onFile });
  const text = h('textarea', { class: 'input', spellcheck: 'false', placeholder: 'Or paste village JSON here…', 'aria-label': 'Village JSON', onInput: () => { clearTimeout(timer); timer = setTimeout(() => validate(text.value), 200); } });
  const feedback = h('div', { class: 'dialog__feedback', 'aria-live': 'polite' });
  const step1 = h('div', { class: 'dialog__body' },
    h('h2', { class: 'dialog__title', id: 'village-title' }, 'Import village'),
    h('p', { class: 'dialog__text' },
      'Upload a village ', h('code', null, '.json'), ' file. It is checked first, and you see a preview before anything is saved. ',
      'This is the app’s own format, not the official Clash of Clans API format.'),
    file, text, feedback,
    h('p', { class: 'dialog__text' },
      'Need a starting point? ',
      h('a', { class: 'link', href: 'data/examples/sample-village.json', download: 'sample-village.json' }, 'Sample village'), ' · ',
      h('button', { class: 'link link--btn', type: 'button', onClick: () => downloadTemplate(store.getState().selectedTH) }, 'Blank template'), ' · ',
      h('a', { class: 'link', href: 'docs/village-format.md', target: '_blank', rel: 'noopener' }, 'Format guide')));

  // ---- step 2
  const incomingHost = h('div');
  const modeHost = h('div', { class: 'mode-grid', role: 'radiogroup', 'aria-label': 'Import mode' });
  const planHost = h('div');
  const confirmBox = h('input', { type: 'checkbox', onChange: () => { confirmed = confirmBox.checked; sync(); } });
  const confirmRow = h('label', { class: 'check' }, confirmBox,
    h('span', null, 'I understand this replaces my current village. I can undo it right after.'));
  const step2 = h('div', { class: 'dialog__body dialog__scroll', hidden: true },
    h('h2', { class: 'dialog__title' }, 'Review import'),
    incomingHost, modeHost, planHost, confirmRow);

  // ---- footer
  const cancelBtn = h('button', { class: 'btn btn--ghost', type: 'button', onClick: () => dialog.close() }, 'Cancel');
  const backBtn = h('button', { class: 'btn btn--ghost', type: 'button', hidden: true, onClick: () => showStep(1) }, 'Back');
  const reviewBtn = h('button', { class: 'btn btn--primary', type: 'button', disabled: true, onClick: toReview }, 'Review import');
  const applyBtn = h('button', { class: 'btn btn--primary', type: 'button', hidden: true, disabled: true, onClick: apply }, 'Apply import');

  const dialog = h('dialog', { class: 'dialog dialog--wide', 'aria-labelledby': 'village-title' },
    step1, step2, h('div', { class: 'dialog__foot' }, cancelBtn, backBtn, reviewBtn, applyBtn));
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  document.body.append(dialog);

  // ---- behaviour
  const loadMaxLevels = async (th) => maxLevelIndex((await repository.load(th)).dataset);

  function say(kind, nodes) {
    feedback.className = `dialog__feedback${kind ? ` dialog__feedback--${kind}` : ''}`;
    feedback.replaceChildren(...[].concat(nodes));
  }

  async function validate(raw, options) {
    const my = ++token;
    parsed = null;
    reviewBtn.disabled = true;
    const t = raw.trim();
    if (!t) return say('', 'Choose a file or paste JSON.');

    let json;
    try { json = JSON.parse(t); } catch (e) { return say('err', `Not valid JSON: ${e.message}`); }

    const res = await parseVillage(json, { registry, loadMaxLevels, loadIdMap, options });
    if (my !== token) return; // a newer edit superseded this check
    parsed = res;
    reviewBtn.disabled = !res.ok;
    say(res.ok ? 'ok' : res.needsTownHall ? 'warn' : 'err', messageList(res, {
      levels: registry.levels,
      onPickTownHall: (townHall) => validate(raw, { townHall }),
    }));
  }

  async function onFile() {
    const f = file.files?.[0];
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) return say('err', 'This file is larger than 5 MB, which is far more than a village needs.');
    text.value = await f.text();
    validate(text.value);
  }

  const currentPlan = () => planImport(store.getState().village, parsed.village, mode);

  function showStep(n) {
    step1.hidden = n !== 1;
    step2.hidden = n !== 2;
    cancelBtn.hidden = n !== 1;
    backBtn.hidden = n !== 2;
    reviewBtn.hidden = n !== 1;
    applyBtn.hidden = n !== 2;
  }

  function toReview() {
    if (!parsed?.ok) return;
    const existing = store.getState().village;
    confirmed = false;
    confirmBox.checked = false;

    // Safest sensible default: merge when possible. Replacing is always an explicit choice.
    mode = !existing ? MODE.REPLACE : existing.townHall === parsed.village.townHall ? MODE.MERGE : null;

    incomingHost.replaceChildren(incomingSummary(parsed.village, parsed.importer.label), parsed.report ? clashReport(parsed.report) : null);
    modeHost.replaceChildren();
    modeHost.hidden = !existing;
    if (existing) {
      for (const m of [MODE.MERGE, MODE.REPLACE]) {
        const blocked = m === MODE.MERGE && existing.townHall !== parsed.village.townHall;
        const input = h('input', { type: 'radio', name: 'village-mode', value: m, disabled: blocked, checked: mode === m, onChange: () => { mode = m; confirmed = false; confirmBox.checked = false; sync(); } });
        modeHost.append(h('label', { class: `mode${blocked ? ' is-disabled' : ''}`, dataset: { mode: m } }, input,
          h('span', null,
            h('span', { class: 'mode__title' }, MODE_INFO[m][0]),
            h('span', { class: 'mode__text' }, MODE_INFO[m][1]),
            blocked ? h('span', { class: 'mode__why' }, `Unavailable: your village is Town Hall ${existing.townHall} but the file is Town Hall ${parsed.village.townHall}. Choose Replace to switch.`) : null)));
      }
    }
    showStep(2);
    sync();
  }

  function sync() {
    for (const el of modeHost.querySelectorAll('.mode')) el.classList.toggle('is-selected', el.dataset.mode === mode);
    const plan = currentPlan();
    planHost.replaceChildren(
      ...(parsed.warnings.length ? [h('div', { class: 'msg-warn' }, h('strong', null, 'Notes'), h('ul', null, parsed.warnings.map((m) => h('li', null, m))))] : []),
      planView(plan));
    confirmRow.hidden = !plan.requiresConfirm;
    applyBtn.disabled = !(plan.result && plan.hasChanges && (!plan.requiresConfirm || confirmed));
    applyBtn.textContent = plan.mode === MODE.MERGE ? 'Merge into my village' : plan.hasExisting ? 'Replace my village' : 'Save village';
  }

  function apply() {
    if (!parsed?.ok) return;
    const plan = currentPlan();
    if (!plan.result || !plan.hasChanges || (plan.requiresConfirm && !confirmed)) return;
    const accountId = store.actions.applyVillage(plan.result);   // undo stays bound to this village even if you switch
    const who = store.getState().accounts[accountId].name;
    dialog.close();
    toast(`${who}: village ${plan.mode === MODE.MERGE ? 'merged' : 'saved'} (Town Hall ${plan.result.townHall}).`, {
      action: { label: 'Undo', onClick: () => { if (store.actions.undoVillage(accountId)) toast('Previous village restored.'); } },
    });
  }

  return {
    formats: listFormats(),
    open() {
      token++;
      parsed = null; mode = null; confirmed = false;
      file.value = ''; text.value = '';
      reviewBtn.disabled = true;
      say('', 'Choose a file or paste JSON.');
      showStep(1);
      dialog.showModal();
      text.focus();
    },
  };
}
