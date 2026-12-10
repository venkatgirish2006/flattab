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

const key = 'flattab.workspace.v1';
const pages = { overview: 'Overview', receipts: 'Receipts', balances: 'Balances' };
const categories = ['Groceries', 'Dining', 'Utilities', 'Home', 'Other'];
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
  document.title = pages[active] + ' · FlatTab';
  document.querySelector('#side-name').textContent = state.household;
  document
    .querySelector('#group-switch')
    .setAttribute('aria-label', 'Open household settings for ' + state.household);
  document.querySelector('#side-count').textContent =
    state.members.length + (state.members.length === 1 ? ' member' : ' members');
  document.querySelector('#crumb-house').textContent = state.household;
  document.querySelector('#crumb-view').textContent = pages[active];
  const self = member(state.selfId);
  document.querySelector('#side-person').innerHTML =
    avatar(self, state.members.indexOf(self)) +
    '<div><strong>' +
    escape(self.name) +
    '</strong><small>Your profile</small></div>';
  document.querySelectorAll('nav a').forEach((el) => {
    if (el.dataset.view === active) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  });
}
function top(title, sub, action = 'new') {
  const control =
    action === 'new'
      ? '<button class="primary" data-action="new">' + icon('plus', 17) + 'Add receipt</button>'
      : '<button class="primary" data-action="pay">' + icon('plus', 17) + 'Record payment</button>';
  return (
    '<div class="page-heading"><div><p class="page-date">' +
    escape(sub) +
    '</p><h1>' +
    title +
    '</h1></div>' +
    control +
    '</div>'
  );
}
function spendCard(total) {
  const n = state.receipts.length;
  return (
    '<section class="spend-card"><div class="spend-art" role="presentation"></div><div class="spend-copy"><span class="metric-label">' +
    icon('wallet', 18) +
    'Household spending</span><strong class="metric-value">' +
    money(total) +
    '</strong><small>' +
    n +
    ' receipt' +
    (n === 1 ? '' : 's') +
    ' · after discounts and refunds</small></div></section>'
  );
}
function selfCard(value) {
  const label = value > 0 ? 'You get back' : value < 0 ? 'You owe' : 'You’re settled up';
  return (
    '<section class="personal-card"><div class="metric-label"><span class="coin-box">' +
    icon('coins', 18) +
    '</span>Your balance</div><div class="personal-amount">' +
    money(Math.abs(value)) +
    '</div><span class="balance-tag ' +
    (value < 0 ? 'negative' : 'positive') +
    '">' +
    label +
    '</span></section>'
  );
}
function categoryMark(category) {
  const type = categories.includes(category) ? category.toLowerCase() : 'other';
  return '<span class="cat-mark cat-' + type + '">' + icon(type, 21) + '</span>';
}
function receiptRows(arr) {
  if (!arr.length)
    return (
      '<div class="empty-panel">' +
      icon('receipt', 28) +
      '<h3>No receipts here yet</h3><p>Add a receipt to split its items with your housemates.</p></div>'
    );
  return (
    '<ul class="receipt-rows">' +
    arr
      .map((receipt) => {
        const parts = analyzeReceipt(receipt, state.members);
        const payer =
          receipt.payerId === state.selfId ? 'you' : member(receipt.payerId).name.split(' ')[0];
        return (
          '<li><button class="receipt-row" data-action="detail" data-id="' +
          escape(receipt.id) +
          '">' +
          categoryMark(receipt.category) +
          '<span class="row-main"><strong>' +
          escape(receipt.title) +
          '</strong><small>' +
          escape(receipt.category) +
          ' <span>·</span> Paid by ' +
          escape(payer) +
          '</small></span><span class="row-right"><strong>' +
          money(parts.total) +
          '</strong><small>' +
          dateText(receipt.date) +
          '</small></span></button></li>'
        );
      })
      .join('') +
    '</ul>'
  );
}
function balanceRows(totals) {
  return (
    '<ul class="balance-rows">' +
    state.members
      .map((m, i) => {
        const val = totals[m.id],
          cls = val > 0 ? 'pos-ink' : val < 0 ? 'neg-ink' : '';
        return (
          '<li>' +
          avatar(m, i) +
          '<span class="row-main"><strong>' +
          escape(m.name) +
          (m.id === state.selfId ? ' <span class="you">You</span>' : '') +
          '</strong><small>' +
          (val === 0 ? 'Settled up' : val > 0 ? 'Gets back' : 'Owes') +
          '</small></span><strong class="bal-number ' +
          cls +
          '">' +
          money(Math.abs(val)) +
          '</strong></li>'
        );
      })
      .join('') +
    '</ul>'
  );
}
function overview() {
  const receipts = sortedReceipts(),
    totals = balances(state);
  const sum = receipts.reduce((n, r) => n + analyzeReceipt(r, state.members).total, 0);
  return (
    top(
      'Household overview',
      dateText(localDate(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
    ) +
    '<div class="metrics">' +
    spendCard(sum) +
    selfCard(totals[state.selfId]) +
    '</div>' +
    '<div class="overview-panels"><section class="panel"><div class="panel-heading"><h2>Recent receipts</h2><a href="#receipts">View all</a></div>' +
    receiptRows(receipts.slice(0, 5)) +
    '</section>' +
    '<section class="panel"><div class="panel-heading"><h2>Member balances</h2><span class="people-count" aria-label="' +
    state.members.length +
    ' housemates">' +
    icon('people', 16) +
    state.members.length +
    '</span></div>' +
    balanceRows(totals) +
    '<a class="panel-footer-link" href="#balances">' +
    icon('exchange', 16) +
    'View settlements</a></section></div>'
  );
}
let query = '',
  category = 'All categories';
function matchReceipts() {
  const text = query.toLowerCase().trim();
  return sortedReceipts().filter(
    (r) =>
      (category === 'All categories' || r.category === category) &&
      (!text ||
        [r.title, r.category, member(r.payerId).name, ...r.items.map((i) => i.name)].some((s) =>
          s.toLowerCase().includes(text),
        )),
  );
}
function receiptResults() {
  const matches = matchReceipts();
  const target = document.getElementById('receipt-results');
  if (target)
    target.innerHTML =
      !matches.length && state.receipts.length
        ? '<div class="empty-panel">' +
          icon('search', 27) +
          '<h3>No matching receipts</h3><p>Try another name or category.</p><button data-action="clear" class="text-link">Clear filters</button></div>'
        : receiptRows(matches);
  const count = document.getElementById('match-count');
  if (count) count.textContent = matches.length + ' receipt' + (matches.length === 1 ? '' : 's');
}
function receiptsPage() {
  return (
    top('Receipt ledger', state.household) +
    '<section class="panel full-panel"><div class="ledger-tools"><label class="search-field">' +
    icon('search', 18) +
    '<input id="receipt-search" type="search" aria-label="Search receipts" placeholder="Search receipts or items" value="' +
    escape(query) +
    '"></label><select id="category-filter" aria-label="Filter by category">' +
    ['All categories', ...categories]
      .map((c) => '<option' + (c === category ? ' selected' : '') + '>' + c + '</option>')
      .join('') +
    '</select><span id="match-count" role="status"></span></div><div id="receipt-results"></div></section>'
  );
}
function balancePage() {
  const totals = balances(state),
    moves = settlements(state);
  const payments = [...state.payments].reverse().sort((a, b) => b.date.localeCompare(a.date));
  const moveRows = moves.length
    ? '<ul class="move-rows">' +
      moves
        .map(
          (m, i) =>
            '<li><span class="move-icon">' +
            icon('exchange', 17) +
            '</span><div class="row-main"><strong>' +
            escape(member(m.fromId).name.split(' ')[0]) +
            ' pays ' +
            escape(member(m.toId).name.split(' ')[0]) +
            '</strong><small>' +
            money(m.amount) +
            '</small></div><button class="small-btn" data-action="suggest" data-index="' +
            i +
            '">Record</button></li>',
        )
        .join('') +
      '</ul>'
    : '<div class="empty-panel">' + icon('check', 28) + '<h3>Everyone is settled up</h3></div>';
  return (
    top('Household balances', state.household, 'pay') +
    '<div class="balance-panels"><section class="panel"><div class="panel-heading"><h2>Member balances</h2></div>' +
    balanceRows(totals) +
    '</section><section class="panel"><div class="panel-heading"><h2>Suggested payments</h2></div>' +
    moveRows +
    '</section></div>' +
    '<section class="panel payment-history"><div class="panel-heading"><h2>Payment history</h2></div>' +
    (payments.length
      ? '<ul class="move-rows">' +
        payments
          .map(
            (p) =>
              '<li><span class="move-icon">' +
              icon('check', 17) +
              '</span><span class="row-main"><strong>' +
              escape(member(p.fromId).name) +
              ' paid ' +
              escape(member(p.toId).name) +
              '</strong><small>' +
              dateText(p.date, { day: 'numeric', month: 'short', year: 'numeric' }) +
              '</small></span><strong>' +
              money(p.amount) +
              '</strong></li>',
          )
          .join('') +
        '</ul>'
      : '<p class="panel-note">Recorded payments will appear here.</p>') +
    '</section>'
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
