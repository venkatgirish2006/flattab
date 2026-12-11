import {
  analyzeReceipt,
  balances,
  settlements,
  formatAmount,
  parseAmount,
  validateState,
} from './engine.mjs';
import { demoHousehold, localDate } from './seed.mjs';
import { icon, escape, dateText, avatar } from './ui.mjs';
import { newReceipt, viewReceipt } from './receipts.mjs';
import { openHousehold } from './household.mjs';
import { categories, ledgerCategory, spendingPanel } from './spending.mjs';

const key = 'flattab.workspace.v1';
const pages = { overview: 'Overview', receipts: 'Receipts', balances: 'Balances' };
const main = document.querySelector('#main');
let state;
let startupError = '';
let recoveryNeeded = false;
try {
  const stored = localStorage.getItem(key);
  state = stored ? JSON.parse(stored) : demoHousehold();
  validateState(state);
  if (!stored) localStorage.setItem(key, JSON.stringify(state));
} catch {
  state = demoHousehold();
  recoveryNeeded = true;
  startupError =
    'This browser could not open its ledger. Changes are paused to protect saved data. Household settings can restore a backup or start a new household.';
}

const api = {
  get: () => structuredClone(state),
  update(mutate) {
    if (recoveryNeeded)
      throw new Error(
        'Restore a backup or start a new household in settings before recording changes.',
      );
    const raw = localStorage.getItem(key);
    const current = raw ? JSON.parse(raw) : state;
    validateState(current);
    if (JSON.stringify(current) !== JSON.stringify(state)) {
      state = current;
      render();
      throw new Error(
        'The ledger changed in another tab. Reopen this form to use its latest values.',
      );
    }
    const draft = structuredClone(current);
    mutate(draft);
    persist(draft);
  },
  replace(next) {
    persist(structuredClone(next));
  },
  notify,
};
function persist(draft) {
  validateState(draft);
  localStorage.setItem(key, JSON.stringify(draft));
  state = draft;
  recoveryNeeded = false;
  render();
}
function page() {
  const hash = location.hash.slice(1);
  return Object.hasOwn(pages, hash) ? hash : 'overview';
}
const member = (id) => state.members.find((m) => m.id === id);
function money(amount) {
  return escape(formatAmount(amount));
}
function sortedReceipts() {
  return [...state.receipts].reverse().sort((a, b) => b.date.localeCompare(a.date));
}
let toastTimer;
function notify(text) {
  const box = document.querySelector('#notice');
  box.textContent = text;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    box.hidden = true;
  }, 4500);
}

document.querySelectorAll('[data-icon]').forEach((el) => {
  el.innerHTML = icon(el.dataset.icon);
});
function updateShell(active) {
  document.title = `${pages[active]} · FlatTab`;
  document.querySelector('#group-name').textContent = state.household;
  document
    .querySelector('#group-switch')
    .setAttribute('aria-label', `Household settings for ${state.household}`);
  const self = member(state.selfId);
  document.querySelector('#profile-initials').innerHTML = avatar(self, state.members.indexOf(self));
  for (const link of document.querySelectorAll('nav a')) {
    if (link.dataset.view === active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

function pageIntro(title, context, controls, illustrated = false) {
  const art = illustrated
    ? '<img class="ledger-art" src="assets/ledger-still-life.webp" width="980" height="392" alt="" fetchpriority="high">'
    : '';
  return `<header class="page-intro${illustrated ? ' illustrated' : ''}">
      <div class="intro-copy"><p class="dateline">${escape(context)}</p><h1>${title}</h1><div class="intro-actions">${controls}</div></div>${art}</header>`;
}
function addButton() {
  return `<button class="primary" type="button" data-action="new">${icon('plus', 16)} Add receipt</button>`;
}
function paymentButton(primary = false) {
  return `<button class="${primary ? 'primary' : 'secondary'}" type="button" data-action="pay">${icon('exchange', 16)} Record payment</button>`;
}
function sectionHead(title, link = '', label = '') {
  return `<div class="section-head"><h2>${title}</h2>${link ? `<a class="inline-link" href="${link}">${label}</a>` : ''}</div>`;
}
function receiptRows(receipts) {
  if (!receipts.length) {
    return `<div class="empty-panel">${icon('receipt', 26)}<h3>No receipts yet</h3><p>Add your first receipt to start the ledger.</p></div>`;
  }
  const rows = receipts
    .map((receipt) => {
      const total = analyzeReceipt(receipt, state.members).total;
      const payer =
        receipt.payerId === state.selfId ? 'you' : member(receipt.payerId).name.split(' ')[0];
      const displayCategory = ledgerCategory(receipt.category);
      return `<tr data-action="detail" data-id="${escape(receipt.id)}">
        <td class="receipt-date"><time datetime="${escape(receipt.date)}">${dateText(receipt.date)}</time></td>
        <th scope="row" class="receipt-name"><button type="button">${escape(receipt.title)}</button><small>Paid by ${escape(payer)}</small></th>
        <td class="receipt-category"><span class="category-tag tag-${displayCategory.toLowerCase()}">${escape(displayCategory)}</span></td>
        <td class="receipt-amount">${money(total)}</td></tr>`;
    })
    .join('');
  return `<table class="receipt-table"><thead><tr><th scope="col">Date</th><th scope="col">Receipt</th><th scope="col" class="receipt-category">Category</th><th scope="col" class="numeric">Amount</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function overview() {
  const receipts = sortedReceipts();
  const totals = balances(state);
  const selfBalance = totals[state.selfId];
  const refundCount = receipts.reduce((count, receipt) => count + receipt.refunds.length, 0);
  const amounts = receipts.map((receipt) => analyzeReceipt(receipt, state.members));
  const spending = amounts.reduce((sum, result) => sum + result.total, 0);
  const refunds = amounts.reduce((sum, result) => sum + result.refunded, 0);
  const members = state.members;
  const portraitStack = members
    .slice(0, 4)
    .map((m, i) => avatar(m, i))
    .join('');
  const summary = `<dl class="ledger-summary">
      <div><dt>Household spending</dt><dd>${money(spending)}</dd><small>${receipts.length} ${receipts.length === 1 ? 'receipt' : 'receipts'} · all time</small></div>
      <div><dt>Your balance</dt><dd class="${selfBalance < 0 ? 'red-ink' : 'blue-ink'}">${money(Math.abs(selfBalance))}</dd><small>${selfBalance > 0 ? 'To receive' : selfBalance < 0 ? 'To pay' : 'Settled up'} · ${escape(member(state.selfId).name.split(' ')[0])}</small></div>
      <div><dt>Refunds recorded</dt><dd>${money(refunds)}</dd><small>${refundCount} ${refundCount === 1 ? 'refund' : 'refunds'} applied</small></div>
      </dl>`;
  return (
    pageIntro(
      'The house <em>ledger.</em>',
      dateText(localDate(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
      addButton() + paymentButton(),
      true,
    ) +
    summary +
    `<div class="open-spread"><section class="register">${sectionHead('Recent receipts', '#receipts', 'View all receipts')}${receiptRows(receipts.slice(0, 5))}</section>
       <aside class="margin-notes">${spendingPanel(receipts, members)}
       <div class="household-note"><span class="avatar-stack" aria-hidden="true">${portraitStack}</span><a href="#balances">${members.length} ${members.length === 1 ? 'member' : 'members'} · View balances</a></div></aside></div>`
  );
}

let query = '',
  category = 'All categories';
function matchReceipts() {
  const text = query.toLowerCase().trim();
  return sortedReceipts().filter(
    (r) =>
      (category === 'All categories' || ledgerCategory(r.category) === category) &&
      (!text ||
        [r.title, r.category, member(r.payerId).name, ...r.items.map((i) => i.name)].some((s) =>
          s.toLowerCase().includes(text),
        )),
  );
}
function receiptResults() {
  const matches = matchReceipts();
  const target = document.querySelector('#receipt-results');
  if (!target) return;
  target.innerHTML =
    !matches.length && state.receipts.length
      ? `<div class="empty-panel">${icon('search', 26)}<h3>No matching receipts</h3><p>Try a different name or category.</p><button class="text-link" data-action="clear">Clear filters</button></div>`
      : receiptRows(matches);
  document.querySelector('#match-count').textContent =
    `${matches.length} ${matches.length === 1 ? 'receipt' : 'receipts'}`;
}
function receiptsPage() {
  const choices = ['All categories', ...categories]
    .map((c) => `<option${category === c ? ' selected' : ''}>${c}</option>`)
    .join('');
  return (
    pageIntro('Receipt <em>register.</em>', state.household, addButton()) +
    `<section aria-label="Receipt register"><div class="ledger-tools">
        <label class="search-field">${icon('search', 17)}<input id="receipt-search" type="search" aria-label="Search receipts" placeholder="Search receipts or items" value="${escape(query)}"></label>
        <select id="category-filter" aria-label="Filter by category">${choices}</select><span id="match-count" role="status"></span>
       </div><div id="receipt-results"></div></section>`
  );
}

function balanceTable(totals) {
  const rows = state.members
    .map((m, i) => {
      const value = totals[m.id];
      const name = `${escape(m.name)}${m.id === state.selfId ? ' <span class="you">You</span>' : ''}`;
      return `<tr><th scope="row"><span class="member-cell">${avatar(m, i)}<span>${name}</span></span></th>
        <td class="${value > 0 ? 'blue-ink' : 'dash'}">${value > 0 ? money(value) : '—'}</td>
        <td class="${value < 0 ? 'red-ink' : 'dash'}">${value < 0 ? money(-value) : '—'}</td>
      </tr>`;
    })
    .join('');
  return `<table class="balance-table"><thead><tr><th scope="col">Member</th><th scope="col">Gets back</th><th scope="col">Owes</th></tr></thead><tbody>${rows}</tbody></table>`;
}
function balancePage() {
  const totals = balances(state);
  const moves = settlements(state);
  const payments = [...state.payments].reverse().sort((a, b) => b.date.localeCompare(a.date));
  const transfers = moves.length
    ? `<ul class="transfers">${moves
        .map(
          (m, i) => `<li>
        <div><strong>${escape(member(m.fromId).name.split(' ')[0])} pays ${escape(member(m.toId).name.split(' ')[0])}</strong><small>${money(m.amount)}</small></div>
        <button type="button" class="small-btn" data-action="suggest" data-index="${i}">Record</button></li>`,
        )
        .join('')}</ul>`
    : '<p class="quiet-note">Everyone is settled up.</p>';
  const history = payments.length
    ? `<ul class="history">${payments
        .map(
          (p) => `<li>
        <time datetime="${escape(p.date)}">${dateText(p.date, { day: 'numeric', month: 'short', year: 'numeric' })}</time>
        <span>${escape(member(p.fromId).name)} paid ${escape(member(p.toId).name)}</span>
        <strong>${money(p.amount)}</strong></li>`,
        )
        .join('')}</ul>`
    : '<p class="quiet-note">Recorded payments appear here.</p>';
  return (
    pageIntro('Balance <em>sheet.</em>', state.household, paymentButton(true)) +
    `<div class="open-spread"><section>${sectionHead('Member balances')}${balanceTable(totals)}</section>
       <section class="margin-notes">${sectionHead('Suggested payments')}${transfers}</section></div>
       <section class="history-section">${sectionHead('Payment history')}${history}</section>`
  );
}
function render() {
  const active = page();
  updateShell(active);
  main.innerHTML =
    active === 'receipts' ? receiptsPage() : active === 'balances' ? balancePage() : overview();
  if (active === 'receipts') receiptResults();
}
function payDialog(suggested) {
  if (state.members.length < 2) {
    notify('Add a second person in household settings to record a payment.');
    return;
  }
  const m = suggested ||
    settlements(state)[0] || { fromId: state.members[0].id, toId: state.members[1].id, amount: 0 };
  const options = (val) =>
    state.members
      .map(
        (p) =>
          '<option value="' +
          escape(p.id) +
          '"' +
          (val === p.id ? ' selected' : '') +
          '>' +
          escape(p.name) +
          '</option>',
      )
      .join('');
  const dialog = document.createElement('dialog');
  dialog.className = 'pay-dialog';
  dialog.setAttribute('aria-labelledby', 'payment-title');
  dialog.innerHTML =
    '<form><header><h2 id="payment-title">Record payment</h2><button type="button" class="icon-btn" aria-label="Close payment dialog">' +
    icon('close') +
    '</button></header><p>Record money already paid between housemates.</p><div class="pay-grid"><label>From<select name="fromId">' +
    options(m.fromId) +
    '</select></label><label>To<select name="toId">' +
    options(m.toId) +
    '</select></label></div><label>Amount (₹)<input name="amount" inputmode="decimal" required placeholder="0.00" value="' +
    (m.amount ? (m.amount / 100).toFixed(2) : '') +
    '"></label><label>Date<input required type="date" name="date" value="' +
    localDate() +
    '"></label><p class="form-error" role="alert"></p><button class="primary">Save payment</button></form>';
  document.body.append(dialog);
  dialog.querySelector('.icon-btn').onclick = () => dialog.close();
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.querySelector('form').onsubmit = (event) => {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    try {
      const amount = parseAmount(String(f.get('amount')));
      if (f.get('fromId') === f.get('toId')) throw new Error('Choose two different housemates.');
      if (!amount) throw new Error('Enter an amount greater than zero.');
      api.update((draft) =>
        draft.payments.push({
          id: crypto.randomUUID(),
          fromId: f.get('fromId'),
          toId: f.get('toId'),
          amount,
          date: f.get('date'),
        }),
      );
      dialog.close();
      notify('Payment recorded.');
    } catch (err) {
      dialog.querySelector('.form-error').textContent = err.message;
    }
  };
  dialog.showModal();
}
document.body.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;
  if (action === 'category') {
    const selected = el.dataset.category;
    if (categories.includes(selected)) {
      category = selected;
      query = '';
      location.hash = 'receipts';
    }
  }
  if (action === 'new') newReceipt(api);
  if (action === 'detail') viewReceipt(api, el.dataset.id);
  if (action === 'settings') openHousehold(api);
  if (action === 'pay') payDialog();
  if (action === 'suggest') payDialog(settlements(state)[Number(el.dataset.index)]);
  if (action === 'clear') {
    query = '';
    category = 'All categories';
    render();
    document.getElementById('receipt-search').focus();
  }
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'receipt-search') {
    query = e.target.value;
    receiptResults();
  }
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'category-filter') {
    category = e.target.value;
    receiptResults();
  }
});
window.addEventListener('hashchange', () => {
  render();
  window.scrollTo(0, 0);
  main.focus({ preventScroll: true });
});
window.addEventListener('storage', (e) => {
  if (e.key !== key || !e.newValue) return;
  try {
    const next = JSON.parse(e.newValue);
    validateState(next);
    state = next;
    render();
  } catch {
    notify('A saved ledger could not be read.');
  }
});
render();
if (startupError) notify(startupError);
