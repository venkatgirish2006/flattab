import { validateState } from './engine.mjs';
import { localDate } from './seed.mjs';
import { icon } from './ui.mjs';

const MAX_MEMBERS = 50;
const MAX_BACKUP_BYTES = 10 * 1024 * 1024;

function memberId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return 'member-' + [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function fieldValue(input) {
  const value = input.value.trim();
  if (!value) {
    input.setCustomValidity('Please enter a name.');
    input.reportValidity();
    throw new Error('Please fill in each name.');
  }
  return value;
}

function addMemberRow(list, member, selected) {
  const row = document.createElement('div');
  row.className = 'hh-member';
  row.dataset.member = member.id;
  row.innerHTML =
    '<input class="hh-name" type="text" maxlength="100" required placeholder="Member name"><label class="hh-self"><input type="radio" name="hh-current"> Me</label>';
  const name = row.querySelector('.hh-name');
  const radio = row.querySelector('input[type=radio]');
  name.value = member.name;
  name.setAttribute('aria-label', 'Member ' + (list.children.length + 1) + ' name');
  const updateRadioLabel = () =>
    radio.setAttribute('aria-label', 'View as ' + (name.value.trim() || 'new member'));
  name.addEventListener('input', updateRadioLabel);
  radio.checked = selected;
  updateRadioLabel();
  list.append(row);
  return name;
}

function exportBackup(state) {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const slug = state.household
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  link.download = 'flattab-' + (slug || 'household') + '-' + localDate() + '.json';
  link.href = url;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function replacementSummary(state) {
  return (
    state.household +
    ' · ' +
    state.members.length +
    ' member' +
    (state.members.length === 1 ? '' : 's') +
    ' · ' +
    state.receipts.length +
    ' receipt' +
    (state.receipts.length === 1 ? '' : 's') +
    ' · ' +
    state.payments.length +
    ' payment' +
    (state.payments.length === 1 ? '' : 's')
  );
}

export function openHousehold(api) {
  if (document.querySelector('.hh-dialog[open]')) return;
  const original = structuredClone(api.get());
  const dialog = document.createElement('dialog');
  dialog.className = 'hh-dialog';
  dialog.setAttribute('aria-labelledby', 'hh-title');
  dialog.innerHTML = `
    <header class="hh-head"><div class="hh-head-icon">${icon('house', 22)}</div>
      <h2 id="hh-title">Household settings</h2>
      <button type="button" class="hh-close" aria-label="Close household settings">${icon('close', 19)}</button>
    </header>
    <div class="hh-main">
      <form id="hh-edit" class="hh-panel" data-panel="edit">
        <label class="hh-label">Household name<input name="household" type="text" required maxlength="100"></label>
        <fieldset class="hh-members"><legend>Members</legend>
          <p class="hh-hint">Choose “Me” to see balances from that member’s perspective.</p>
          <div class="hh-list"></div>
          <button class="hh-add" type="button">${icon('plus', 16)} Add member</button>
        </fieldset>
        <details class="hh-tools">
          <summary>Backups &amp; new household</summary>
          <p class="hh-hint">Download a copy of the saved household or restore a FlatTab JSON backup.</p>
          <div class="hh-buttons"><button type="button" data-task="export">Export backup</button>
            <button type="button" data-task="import">Import backup</button>
            <button type="button" data-task="new">New household</button></div>
          <input type="file" name="backup" accept=".json,application/json" hidden>
        </details>
      </form>
      <form class="hh-panel" id="hh-new" data-panel="new" hidden>
        <p class="hh-help" data-message></p>
        <label class="hh-label">New household name<input required type="text" name="household" maxlength="100" placeholder="e.g. Park Street Flat"></label>
        <label class="hh-label">Your name<input required type="text" name="person" maxlength="100"></label>
        <label class="hh-consent"><input type="checkbox" required> Replace the household saved on this device.</label>
      </form>
      <form class="hh-panel" id="hh-restore" data-panel="restore" hidden>
        <p class="hh-help" data-message></p>
        <div class="hh-summary"></div>
        <label class="hh-consent"><input type="checkbox" required> Replace the household saved on this device with this backup.</label>
      </form>
      <div class="hh-error" role="alert" hidden></div>
    </div>
    <footer class="hh-footer"><button type="button" class="hh-secondary">Cancel</button>
      <button type="submit" class="hh-primary" form="hh-edit">Save changes</button></footer>`;
  const get = (selector) => dialog.querySelector(selector);
  const title = get('#hh-title');
  const error = get('.hh-error');
  const settings = get('#hh-edit');
  const newForm = get('#hh-new');
  const restore = get('#hh-restore');
  const list = get('.hh-list');
  const add = get('.hh-add');
  const fileInput = settings.elements.backup;
  let importState;
  let page = 'edit';
  let replaceSnapshot;

  function showError(message) {
    error.textContent = message;
    error.hidden = !message;
    if (message) error.scrollIntoView({ block: 'nearest' });
  }

  function setPage(next) {
    page = next;
    for (const panel of dialog.querySelectorAll('[data-panel]'))
      panel.hidden = panel.dataset.panel !== next;
    const labels = {
      edit: ['Household settings', 'Save changes', settings],
      new: ['Start a new household', 'Create household', newForm],
      restore: ['Restore a backup', 'Restore backup', restore],
    };
    const [heading, action, form] = labels[next];
    title.textContent = heading;
    get('.hh-primary').textContent = action;
    get('.hh-primary').setAttribute('form', form.id);
    get('.hh-secondary').textContent = next === 'edit' ? 'Cancel' : 'Back';
    showError('');
    get('.hh-main').scrollTop = 0;
    if (next === 'edit') get('[data-task="new"]').focus();
    else {
      replaceSnapshot = JSON.stringify(api.get());
      form.querySelector('input[type=checkbox]').checked = false;
      const first = form.querySelector('input');
      first.focus();
    }
  }

  function finish(message) {
    dialog.close();
    api.notify(message);
  }

  function replaceWith(next) {
    validateState(next);
    if (JSON.stringify(api.get()) !== replaceSnapshot)
      throw new Error('The household changed. Go back and review it before replacing it.');
    const { version, household, selfId, members, receipts, payments } = next;
    api.replace({ version, household, selfId, members, receipts, payments });
  }

  function addRow(member, selected = false) {
    const input = addMemberRow(list, member, selected);
    add.disabled = list.children.length >= MAX_MEMBERS;
    return input;
  }

  settings.elements.household.value = original.household;
  original.members.forEach((member) => addRow(member, member.id === original.selfId));
  add.addEventListener('click', () => {
    const field = addRow({ id: memberId(), name: '' });
    const row = field.closest('.hh-member');
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'hh-remove';
    remove.setAttribute('aria-label', 'Discard new member');
    remove.innerHTML = icon('close', 16);
    remove.addEventListener('click', () => {
      if (row.querySelector('input[type=radio]').checked)
        list.querySelector('input[type=radio]').checked = true;
      row.remove();
      add.disabled = false;
      add.focus();
    });
    row.append(remove);
    field.focus();
  });
  dialog.addEventListener('input', (event) => {
    if (event.target instanceof HTMLInputElement) event.target.setCustomValidity('');
    if (!error.hidden) showError('');
  });

  settings.addEventListener('submit', (event) => {
    event.preventDefault();
    try {
      const household = fieldValue(settings.elements.household);
      let selfId;
      const members = [...list.children].map((row) => {
        const id = row.dataset.member;
        if (row.querySelector('input[type=radio]').checked) selfId = id;
        return { id, name: fieldValue(row.querySelector('.hh-name')) };
      });
      api.update((current) => {
        if (
          current.household !== original.household ||
          current.selfId !== original.selfId ||
          JSON.stringify(current.members) !== JSON.stringify(original.members)
        ) {
          throw new Error(
            'Household settings changed while this window was open. Reopen settings to use the latest names.',
          );
        }
        Object.assign(current, { household, members, selfId });
      });
      finish('Household settings saved.');
    } catch (err) {
      showError(err.message);
    }
  });

  settings
    .querySelector('[data-task="export"]')
    .addEventListener('click', () => exportBackup(api.get()));
  settings.querySelector('[data-task="import"]').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    try {
      if (file.size > MAX_BACKUP_BYTES) throw new Error('Select a JSON backup smaller than 10 MB.');
      let data;
      const source = await file.text();
      try {
        data = JSON.parse(source);
      } catch {
        throw new Error('This file contains invalid JSON. Choose a FlatTab backup.');
      }
      importState = validateState(data);
      if (!dialog.open) return;
      restore.querySelector('[data-message]').textContent =
        'Restoring this backup will replace the saved members, receipts, and payments in ' +
        api.get().household +
        '.';
      restore.querySelector('.hh-summary').textContent = replacementSummary(importState);
      setPage('restore');
    } catch (err) {
      showError(err.message);
    }
  });
  settings.querySelector('[data-task="new"]').addEventListener('click', () => {
    newForm.reset();
    newForm.querySelector('[data-message]').textContent =
      'Create a fresh ledger with one member. This replaces the saved members, receipts, and payments in ' +
      api.get().household +
      '.';
    setPage('new');
  });

  newForm.addEventListener('submit', (event) => {
    event.preventDefault();
    try {
      const person = { id: memberId(), name: fieldValue(newForm.elements.person) };
      const next = {
        version: 1,
        household: fieldValue(newForm.elements.household),
        selfId: person.id,
        members: [person],
        receipts: [],
        payments: [],
      };
      replaceWith(next);
      finish('New household created.');
    } catch (err) {
      showError(err.message);
    }
  });
  restore.addEventListener('submit', (event) => {
    event.preventDefault();
    try {
      replaceWith(importState);
      finish('Household restored from backup.');
    } catch (err) {
      showError(err.message);
    }
  });

  get('.hh-close').addEventListener('click', () => dialog.close());
  get('.hh-secondary').addEventListener('click', () =>
    page === 'edit' ? dialog.close() : setPage('edit'),
  );
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
}
