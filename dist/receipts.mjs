import { analyzeReceipt, formatAmount, parseAmount } from './engine.mjs';

import { categories } from './spending.mjs';
const escape = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[character],
  );

function newId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (value) =>
    value.toString(16).padStart(2, '0'),
  ).join('');
}

function localDate() {
  const date = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
}

function displayDate(value) {
  return new Date(value + 'T12:00:00').toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function moneyInput(paise) {
  return (paise / 100).toFixed(2);
}

function enteredAmount(value, label, allowZero = false) {
  const message = 'Enter ' + label + ' in rupees, with up to two decimal places.';
  let amount;
  try {
    amount = parseAmount(value.trim());
  } catch {
    throw new Error(message);
  }
  if (!Number.isSafeInteger(amount) || amount < 0 || (!allowZero && amount === 0))
    throw new Error(message);
  return amount;
}

const icons = {
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  receipt:
    '<path d="M5 3l2 2 2-2 3 2 3-2 2 2 2-2v18l-2-2-2 2-3-2-3 2-2-2-2 2z"/><path d="M9 9h6M9 13h6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  remove: '<path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 10v7M14 10v7"/>',
  down: '<path d="m7 10 5 5 5-5"/>',
  refund: '<path d="m8 5-4 4 4 4M4 9h10a5 5 0 0 1 0 10h-3"/>',
};
function icon(name, size = 18) {
  return (
    '<svg aria-hidden="true" width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
    icons[name] +
    '</svg>'
  );
}
function fieldError(dialog, error) {
  const el = dialog.querySelector('.fr-error');
  el.textContent = error ? error.message || String(error) : '';
  el.hidden = !error;
  if (error) el.focus();
}

function openDialog(title) {
  const dialog = document.createElement('dialog');
  const titleId = 'fr-heading-' + newId();
  dialog.className = 'fr-modal';
  dialog.setAttribute('aria-labelledby', titleId);
  dialog.innerHTML =
    '<div class="fr-shell"><header class="fr-head"><div class="fr-title-group"><span class="fr-symbol">' +
    icon('receipt', 22) +
    '</span><h2 id="' +
    titleId +
    '">' +
    escape(title) +
    '</h2></div><button type="button" class="fr-icon" data-fr-close aria-label="Close dialog">' +
    icon('close') +
    '</button></header><div class="fr-body"></div><p class="fr-error" tabindex="-1" role="alert" hidden></p></div>';
  document.body.append(dialog);
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog || event.target.closest('[data-fr-close]')) dialog.close();
  });
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (!document.querySelector('dialog[open]'))
      document.documentElement.classList.remove('fr-modal-open');
  });
  document.documentElement.classList.add('fr-modal-open');
  return { dialog, body: dialog.querySelector('.fr-body') };
}

function memberOptions(members, selected) {
  return members
    .map(
      (person) =>
        '<option value="' +
        escape(person.id) +
        '"' +
        (person.id === selected ? ' selected' : '') +
        '>' +
        escape(person.name) +
        '</option>',
    )
    .join('');
}

function newLine(members) {
  return { id: newId(), name: '', amount: '', memberIds: members.map((person) => person.id) };
}

function renderLine(line, members, index, removable) {
  const chips = members
    .map(
      (person) =>
        '<label class="fr-chip"><input type="checkbox" value="' +
        escape(person.id) +
        '" data-fr-member' +
        (line.memberIds.includes(person.id) ? ' checked' : '') +
        '><span>' +
        escape(person.name) +
        '</span></label>',
    )
    .join('');
  return (
    '<section class="fr-item" data-fr-line="' +
    escape(line.id) +
    '"><div class="fr-item-top"><label class="fr-field fr-flex">Item name<input type="text" data-fr-key="name" maxlength="100" required placeholder="e.g. Milk" value="' +
    escape(line.name) +
    '"></label><label class="fr-field fr-price">Amount (₹)<input type="text" data-fr-key="amount" inputmode="decimal" maxlength="16" required placeholder="0.00" value="' +
    escape(line.amount) +
    '"></label>' +
    (removable
      ? '<button type="button" class="fr-icon fr-remove" data-fr-remove aria-label="Remove item ' +
        (index + 1) +
        '">' +
        icon('remove', 16) +
        '</button>'
      : '') +
    '</div><fieldset class="fr-assign"><legend>Split between</legend><div class="fr-chips">' +
    chips +
    '</div></fieldset></section>'
  );
}

function shareList(shares, members, compact = false) {
  return (
    '<ul class="' +
    (compact ? 'fr-share-inline' : 'fr-share-list') +
    '">' +
    members
      .filter((member) => Object.hasOwn(shares, member.id))
      .map(
        (member) =>
          '<li><span>' +
          escape(member.name) +
          '</span><b>' +
          escape(formatAmount(shares[member.id])) +
          '</b></li>',
      )
      .join('') +
    '</ul>'
  );
}

export function newReceipt(api) {
  const state = api.get();
  const members = state.members;
  if (!members.length) {
    api.notify?.('Add a household member before adding a receipt.');
    return;
  }
  const receiptId = newId();
  const date = localDate();
  const payer = members.some((member) => member.id === state.selfId) ? state.selfId : members[0].id;
  let lines = [newLine(members)];
  const { dialog, body } = openDialog('New receipt');
  body.innerHTML =
    '<form class="fr-form" id="fr-new-form"><label class="fr-field">Receipt title<input name="title" autofocus required maxlength="120" placeholder="e.g. Sunday groceries"></label><div class="fr-meta-fields"><label class="fr-field">Paid by<select name="payer">' +
    memberOptions(members, payer) +
    '</select></label><label class="fr-field">Date<input type="date" name="date" required value="' +
    date +
    '"></label><label class="fr-field">Category<select name="category">' +
    categories.map((category) => '<option>' + category + '</option>').join('') +
    '</select></label></div>' +
    '<div class="fr-section-head"><h3>Line items</h3><button type="button" class="fr-link" data-fr-add>' +
    icon('plus', 16) +
    ' Add item</button></div><div class="fr-items"></div>' +
    '<div class="fr-discount-row"><label class="fr-field">Receipt discount (₹)<input name="discount" type="text" inputmode="decimal" maxlength="16" placeholder="0.00"></label><p>Applied proportionally across items.</p></div><section class="fr-preview" aria-label="Split preview"><div class="fr-preview-heading"><span>Split preview</span><strong data-fr-total>₹0.00</strong></div><div data-fr-preview></div></section>' +
    '<footer class="fr-actions"><button class="fr-secondary" type="button" data-fr-close>Cancel</button><button type="submit" class="fr-primary">Save receipt</button></footer></form>';
  const form = body.querySelector('form');
  const itemsEl = form.querySelector('.fr-items');
  const previewEl = form.querySelector('[data-fr-preview]');
  const totalEl = form.querySelector('[data-fr-total]');

  function materialize(preview) {
    const ready = [];
    for (const [index, line] of lines.entries()) {
      if (preview && !line.amount.trim()) continue;
      const label = 'the amount for item ' + (index + 1);
      const amount = enteredAmount(line.amount, label);
      if (!preview && !line.name.trim())
        throw new Error('Enter a name for item ' + (index + 1) + '.');
      if (!line.memberIds.length)
        throw new Error('Choose who shares ' + (line.name.trim() || 'item ' + (index + 1)) + '.');
      ready.push({
        id: line.id,
        name: line.name.trim() || 'Item ' + (index + 1),
        amount,
        memberIds: [...line.memberIds],
      });
    }
    if (!ready.length) return null;
    const discountValue = form.elements.discount.value.trim();
    const discount = discountValue ? enteredAmount(discountValue, 'the receipt discount', true) : 0;
    if (discount > ready.reduce((total, item) => total + item.amount, 0))
      throw new Error('The discount cannot exceed the subtotal.');
    const title = form.elements.title.value.trim();
    if (!preview && !title) throw new Error('Enter a receipt title.');
    return {
      id: receiptId,
      title: title || 'New receipt',
      category: form.elements.category.value,
      date: form.elements.date.value || date,
      payerId: form.elements.payer.value,
      discount,
      items: ready,
      refunds: [],
    };
  }

  function updatePreview() {
    try {
      const receipt = materialize(true);
      if (!receipt) {
        totalEl.textContent = formatAmount(0);
        previewEl.innerHTML = '<p>Enter an item amount to see each person’s share.</p>';
        return;
      }
      const analysis = analyzeReceipt(receipt, members);
      totalEl.textContent = formatAmount(analysis.total);
      previewEl.innerHTML = shareList(analysis.shares, members, true);
    } catch (error) {
      totalEl.textContent = '—';
      previewEl.innerHTML = '<p>' + escape(error.message) + '</p>';
    }
  }

  function drawItems(focusId) {
    itemsEl.innerHTML = lines
      .map((line, index) => renderLine(line, members, index, lines.length > 1))
      .join('');
    if (focusId)
      itemsEl
        .querySelector('[data-fr-line="' + CSS.escape(focusId) + '"] [data-fr-key="name"]')
        ?.focus();
    updatePreview();
  }
  form.addEventListener('input', (event) => {
    const element = event.target;
    const row = element.closest('[data-fr-line]');
    if (row) {
      const line = lines.find((value) => value.id === row.dataset.frLine);
      if (element.hasAttribute('data-fr-member')) {
        line.memberIds = [...row.querySelectorAll('[data-fr-member]:checked')].map(
          (input) => input.value,
        );
      } else if (element.dataset.frKey) line[element.dataset.frKey] = element.value;
    }
    fieldError(dialog, null);
    updatePreview();
  });
  form.addEventListener('click', (event) => {
    if (event.target.closest('[data-fr-add]')) {
      const item = newLine(members);
      lines.push(item);
      drawItems(item.id);
    }
    if (event.target.closest('[data-fr-remove]')) {
      const row = event.target.closest('[data-fr-line]');
      const index = lines.findIndex((item) => item.id === row.dataset.frLine);
      lines = lines.filter((item) => item.id !== row.dataset.frLine);
      drawItems(lines[Math.min(index, lines.length - 1)]?.id);
    }
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    try {
      const receipt = materialize(false);
      if (!receipt) throw new Error('Add at least one item.');
      api.update((draft) => {
        analyzeReceipt(receipt, draft.members);
        draft.receipts.unshift(receipt);
      });
      dialog.close();
      api.notify?.('Receipt saved.');
    } catch (error) {
      fieldError(dialog, error);
    }
  });
  drawItems();
  dialog.showModal();
}

function detailItem(item, calculation, members) {
  const split = shareList(calculation.shares, members, true);
  const adjustments =
    (calculation.discount
      ? '<span>Discount −' + escape(formatAmount(calculation.discount)) + '</span>'
      : '') +
    (calculation.refunded
      ? '<span>Refunded −' + escape(formatAmount(calculation.refunded)) + '</span>'
      : '');
  return (
    '<details class="fr-detail-item"><summary><span class="fr-item-identity"><strong>' +
    escape(item.name) +
    '</strong><small>' +
    escape(
      members
        .filter((member) => item.memberIds.includes(member.id))
        .map((person) => person.name)
        .join(', '),
    ) +
    '</small></span><b>' +
    escape(formatAmount(calculation.total)) +
    '</b>' +
    icon('down', 15) +
    '</summary><div class="fr-item-breakdown"><div class="fr-adjustments"><span>Original ' +
    escape(formatAmount(calculation.gross)) +
    '</span>' +
    adjustments +
    '</div>' +
    split +
    '</div></details>'
  );
}

export function viewReceipt(api, id) {
  const initial = api.get().receipts.find((receipt) => receipt.id === id);
  if (!initial) {
    api.notify?.('This receipt is no longer available.');
    return;
  }
  const { dialog, body } = openDialog(initial.title);
  let refunding = false;
  let selectedId = '';
  let amountDraft = '';
  let refundDate = localDate();

  function draw() {
    const state = api.get();
    const receipt = state.receipts.find((entry) => entry.id === id);
    if (!receipt) {
      dialog.close();
      return;
    }
    const members = state.members;
    const names = new Map(members.map((person) => [person.id, person.name]));
    const result = analyzeReceipt(receipt, members);
    const results = new Map(result.items.map((item) => [item.id, item]));
    const refundable = receipt.items.filter((item) => results.get(item.id).total > 0);
    const log = receipt.refunds || [];
    if (!refundable.some((item) => item.id === selectedId)) selectedId = refundable[0]?.id || '';
    const summaryRows = [
      ['Subtotal', result.gross],
      ...(result.discount ? [['Discount', -result.discount]] : []),
      ...(result.refunded ? [['Refunds', -result.refunded]] : []),
    ];
    const ordered = receipt.items
      .map((item) => detailItem(item, results.get(item.id), members))
      .join('');
    const history = log.length
      ? '<section><div class="fr-section-head"><h3>Refund history</h3></div><ul class="fr-history">' +
        log
          .map((refund) => {
            const item = receipt.items.find((entry) => entry.id === refund.itemId);
            return (
              '<li><div><strong>' +
              escape(item?.name || 'Item') +
              '</strong><small>' +
              escape(displayDate(refund.date)) +
              '</small></div><b>−' +
              escape(formatAmount(refund.amount)) +
              '</b></li>'
            );
          })
          .join('') +
        '</ul></section>'
      : '';
    let refundForm = '';
    if (refunding && refundable.length) {
      refundForm =
        '<form class="fr-refund-form"><div class="fr-section-head"><h3>Record a refund</h3><button type="button" data-fr-cancel-refund class="fr-link">Cancel</button></div><label class="fr-field">Refunded item<select name="item">' +
        refundable
          .map(
            (item) =>
              '<option value="' +
              escape(item.id) +
              '"' +
              (item.id === selectedId ? ' selected' : '') +
              '>' +
              escape(item.name) +
              '</option>',
          )
          .join('') +
        '</select></label><div class="fr-refund-inputs"><label class="fr-field">Refund amount (₹)<input required name="amount" type="text" inputmode="decimal" maxlength="16" placeholder="0.00" value="' +
        escape(amountDraft) +
        '"></label><label class="fr-field">Refund date<input required type="date" name="date" min="' +
        escape(receipt.date) +
        '" value="' +
        escape(refundDate) +
        '"></label></div><div class="fr-refund-max"><small data-fr-remaining></small><button type="button" class="fr-link" data-fr-max>Use full amount</button></div><button type="submit" class="fr-primary">Save refund</button></form>';
    }
    body.innerHTML =
      '<div class="fr-detail"><div class="fr-metadata"><span>' +
      escape(receipt.category) +
      '</span><span>' +
      escape(displayDate(receipt.date)) +
      '</span><span>Paid by ' +
      escape(names.get(receipt.payerId) || 'Unknown') +
      '</span></div><section><div class="fr-section-head"><h3>Line items</h3><span class="fr-column-label">Net amount</span></div><div class="fr-detail-items">' +
      ordered +
      '</div></section><section class="fr-totals">' +
      summaryRows
        .map(
          ([label, value]) =>
            '<div><span>' + label + '</span><span>' + escape(formatAmount(value)) + '</span></div>',
        )
        .join('') +
      '<div class="fr-grand"><span>Receipt total</span><strong>' +
      escape(formatAmount(result.total)) +
      '</strong></div></section><section><div class="fr-section-head"><h3>Each person’s share</h3></div>' +
      shareList(result.shares, members) +
      '</section>' +
      history +
      refundForm +
      '<footer class="fr-actions">' +
      (!refunding && refundable.length
        ? '<button type="button" class="fr-secondary" data-fr-start-refund>' +
          icon('refund', 16) +
          ' Record refund</button>'
        : '') +
      '<button type="button" class="fr-primary" data-fr-close>Done</button></footer></div>';
    function remaining() {
      const el = body.querySelector('[data-fr-remaining]');
      if (el) el.textContent = formatAmount(results.get(selectedId).total) + ' available to refund';
    }
    remaining();
    const form = body.querySelector('.fr-refund-form');
    if (!form) return;
    form.addEventListener('input', (event) => {
      if (event.target.name === 'item') {
        selectedId = event.target.value;
        amountDraft = '';
        form.elements.amount.value = '';
        remaining();
      }
      if (event.target.name === 'amount') amountDraft = event.target.value;
      if (event.target.name === 'date') refundDate = event.target.value;
      fieldError(dialog, null);
    });
    form.querySelector('[data-fr-max]').addEventListener('click', () => {
      amountDraft = moneyInput(results.get(selectedId).total);
      form.elements.amount.value = amountDraft;
      fieldError(dialog, null);
      form.elements.amount.focus();
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      try {
        const amount = enteredAmount(form.elements.amount.value, 'a positive refund amount');
        const itemId = form.elements.namedItem('item').value;
        const date = form.elements.date.value;
        api.update((draft) => {
          const target = draft.receipts.find((entry) => entry.id === id);
          if (!target) throw new Error('This receipt is no longer available.');
          const current = analyzeReceipt(target, draft.members).items.find(
            (item) => item.id === itemId,
          );
          if (!current || amount > current.total)
            throw new Error('The refund exceeds the amount remaining on this item.');
          target.refunds.push({ id: newId(), itemId, amount, date });
        });
        refunding = false;
        amountDraft = '';
        fieldError(dialog, null);
        draw();
        body.querySelector('[data-fr-start-refund], [data-fr-close]')?.focus();
        api.notify?.('Refund recorded.');
      } catch (error) {
        fieldError(dialog, error);
      }
    });
  }

  body.addEventListener('click', (event) => {
    if (event.target.closest('[data-fr-start-refund]')) {
      refunding = true;
      fieldError(dialog, null);
      draw();
      body.querySelector('[name=item]')?.focus();
    } else if (event.target.closest('[data-fr-cancel-refund]')) {
      refunding = false;
      amountDraft = '';
      fieldError(dialog, null);
      draw();
      body.querySelector('[data-fr-start-refund]')?.focus();
    }
  });
  draw();
  dialog.showModal();
}
