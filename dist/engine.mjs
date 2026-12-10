// All amounts in the ledger are integer paise. Products of two amounts may
// exceed Number's exact range, so proportional allocations use BigInt.
const MAX_AMOUNT = 1_000_000_000; // ₹1 crore in paise
const limits = { members: 50, receipts: 2000, items: 100, refunds: 500, payments: 10000 };
const byId = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const currency = { style: 'currency', currency: 'INR' };
const wholeRupees = new Intl.NumberFormat('en-IN', { ...currency, maximumFractionDigits: 0 });
const fractionalRupees = new Intl.NumberFormat('en-IN', currency);

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function record(value, label) {
  check(
    value !== null && typeof value === 'object' && !Array.isArray(value),
    'Invalid ' + label + '.',
  );
}

function text(value, label, max = 160) {
  check(
    typeof value === 'string' && value.trim().length > 0 && value.length <= max,
    'Enter a valid ' + label + '.',
  );
}

function amount(value, label, minimum = 1) {
  check(
    Number.isSafeInteger(value) && value >= minimum && value <= MAX_AMOUNT,
    label +
      ' must be ' +
      (minimum ? 'a positive' : 'a nonnegative') +
      ' amount of ₹1 crore or less.',
  );
}

function date(value) {
  check(
    typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value),
    'Enter a date in YYYY-MM-DD format.',
  );
  const instant = new Date(value + 'T00:00:00Z');
  check(
    Number.isFinite(instant.valueOf()) && instant.toISOString().slice(0, 10) === value,
    'Enter a valid calendar date.',
  );
}

function collection(value, label, max, minimum = 0) {
  check(
    Array.isArray(value) && value.length >= minimum && value.length <= max,
    label + ' must contain between ' + minimum + ' and ' + max + ' entries.',
  );
}

function uniqueRecords(rows, label, max, minimum = 0) {
  collection(rows, label, max, minimum);
  const ids = new Set();
  for (const row of rows) {
    record(row, label + ' entry');
    text(row.id, label + ' ID', 128);
    check(!ids.has(row.id), label + ' contains a repeated ID.');
    ids.add(row.id);
  }
  return ids;
}

function memberSet(members) {
  const ids = uniqueRecords(members, 'Members', limits.members, 1);
  for (const member of members) text(member.name, 'member name', 100);
  return ids;
}

export function parseAmount(raw) {
  check(typeof raw === 'string' || typeof raw === 'number', 'Enter an amount in rupees.');
  const source = String(raw).trim();
  check(
    source.length <= 24 && /^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(source),
    'Use rupees with up to two decimal places, such as 12.50.',
  );
  const [whole, fraction = ''] = source.split('.');
  const value = Number(whole || '0') * 100 + Number(fraction.padEnd(2, '0'));
  amount(value, 'Amount', 0);
  return value;
}

export function formatAmount(paise) {
  check(Number.isSafeInteger(paise), 'Amount must be an integer number of paise.');
  const formatter = paise % 100 === 0 ? wholeRupees : fractionalRupees;
  return formatter.format(paise / 100);
}

// Hamilton allocation: start with exact floors and distribute spare paise in
// descending fractional-remainder order. Opaque IDs give stable ties after edits.
function allocate(total, entries) {
  const weight = BigInt(entries.reduce((sum, entry) => sum + entry.weight, 0));
  if (weight === 0n) return new Map(entries.map((entry) => [entry.id, 0]));
  let unassigned = total;
  const rows = entries.map(({ id, weight: part }) => {
    const product = BigInt(total) * BigInt(part);
    const value = Number(product / weight);
    unassigned -= value;
    return { id, value, remainder: product % weight };
  });
  rows.sort((a, b) =>
    a.remainder === b.remainder ? byId(a.id, b.id) : a.remainder > b.remainder ? -1 : 1,
  );
  for (let i = 0; i < unassigned; i++) rows[i].value++;
  return new Map(rows.map((row) => [row.id, row.value]));
}

// Jefferson's highest-averages rule allocates cumulative refunds against the
// ORIGINAL paid shares. Increasing a refund never takes a refunded paisa back
// from a member. Exact quota floors preassign the seats whose priority is at
// least (original total / refund), leaving fewer than one extra per member on average.
function returnedShares(refund, paid) {
  const net = [...paid.values()].reduce((sum, share) => sum + share, 0);
  if (refund === net) return new Map(paid);
  const rows = [...paid].map(([id, share]) => ({
    id,
    share: BigInt(share),
    value: Number((BigInt(refund) * BigInt(share)) / BigInt(net)),
  }));
  let remaining = refund - rows.reduce((sum, row) => sum + row.value, 0);
  while (remaining > 0) {
    let best = rows[0];
    for (const row of rows) {
      const left = row.share * BigInt(best.value + 1);
      const right = best.share * BigInt(row.value + 1);
      if (left > right || (left === right && byId(row.id, best.id) < 0)) best = row;
    }
    best.value++;
    remaining--;
  }
  return new Map(rows.map((row) => [row.id, row.value]));
}

function receiptDetail(receipt, memberIds) {
  record(receipt, 'receipt');
  text(receipt.id, 'receipt ID', 128);
  text(receipt.title, 'receipt title');
  text(receipt.category, 'category', 100);
  date(receipt.date);
  check(memberIds.has(receipt.payerId), 'Select a household member as payer.');
  amount(receipt.discount, 'Discount', 0);
  const itemIds = uniqueRecords(receipt.items, 'Receipt items', limits.items, 1);
  let gross = 0;
  for (const item of receipt.items) {
    text(item.name, 'item name');
    amount(item.amount, 'Item amount');
    gross += item.amount;
    collection(item.memberIds, 'Item participants', memberIds.size, 1);
    const selected = new Set(item.memberIds);
    check(
      selected.size === item.memberIds.length && [...selected].every((id) => memberIds.has(id)),
      'Choose each item participant from the household once.',
    );
  }
  amount(gross, 'Receipt subtotal');
  check(receipt.discount <= gross, 'Discount cannot exceed the receipt subtotal.');
  uniqueRecords(receipt.refunds, 'Refunds', limits.refunds);
  const refunds = new Map();
  for (const refund of receipt.refunds) {
    date(refund.date);
    check(refund.date >= receipt.date, 'Refund date must be on or after the purchase.');
    check(itemIds.has(refund.itemId), 'Select an item on this receipt for the refund.');
    amount(refund.amount, 'Refund amount');
    refunds.set(refund.itemId, (refunds.get(refund.itemId) || 0) + refund.amount);
  }

  const discounts = allocate(
    receipt.discount,
    receipt.items.map((item) => ({ id: item.id, weight: item.amount })),
  );
  const shares = new Map([...memberIds].map((id) => [id, 0]));
  const items = receipt.items.map((item) => {
    const discount = discounts.get(item.id);
    const net = item.amount - discount;
    const refunded = refunds.get(item.id) || 0;
    check(refunded <= net, 'Refunds for ' + item.name + ' exceed its discounted price.');
    const paid = allocate(
      net,
      item.memberIds.map((id) => ({ id, weight: 1 })),
    );
    if (refunded) {
      for (const [id, value] of returnedShares(refunded, paid)) paid.set(id, paid.get(id) - value);
    }
    for (const [id, value] of paid) shares.set(id, shares.get(id) + value);
    return {
      id: item.id,
      gross: item.amount,
      discount,
      net,
      refunded,
      total: net - refunded,
      shares: Object.fromEntries(paid),
    };
  });
  const net = gross - receipt.discount;
  const refunded = items.reduce((sum, item) => sum + item.refunded, 0);
  return {
    gross,
    discount: receipt.discount,
    net,
    refunded,
    total: net - refunded,
    items,
    shares: Object.fromEntries(shares),
  };
}

export function analyzeReceipt(receipt, members) {
  return receiptDetail(receipt, memberSet(members));
}

function ledger(state) {
  record(state, 'household');
  check(state.version === 1, 'Unsupported household data version.');
  text(state.household, 'household name', 100);
  const memberIds = memberSet(state.members);
  check(memberIds.has(state.selfId), 'Choose a household member as yourself.');
  uniqueRecords(state.receipts, 'Receipts', limits.receipts);
  uniqueRecords(state.payments, 'Payments', limits.payments);
  const accounts = new Map([...memberIds].map((id) => [id, 0]));
  function credit(id, value) {
    accounts.set(id, accounts.get(id) + value);
  }
  for (const receipt of state.receipts) {
    const detail = receiptDetail(receipt, memberIds);
    credit(receipt.payerId, detail.total);
    for (const [id, value] of Object.entries(detail.shares)) credit(id, -value);
  }
  for (const payment of state.payments) {
    date(payment.date);
    amount(payment.amount, 'Payment');
    check(
      memberIds.has(payment.fromId) &&
        memberIds.has(payment.toId) &&
        payment.fromId !== payment.toId,
      'Select two different household members for a payment.',
    );
    credit(payment.fromId, payment.amount);
    credit(payment.toId, -payment.amount);
  }
  return accounts;
}

export function validateState(state) {
  ledger(state);
  return state;
}

export function balances(state) {
  return Object.fromEntries(ledger(state));
}

export function settlements(state) {
  const owed = [];
  const owing = [];
  for (const [id, value] of ledger(state)) {
    if (value > 0) owed.push({ id, remaining: value });
    if (value < 0) owing.push({ id, remaining: -value });
  }
  const rank = (a, b) => b.remaining - a.remaining || byId(a.id, b.id);
  owed.sort(rank);
  owing.sort(rank);
  const transfers = [];
  let creditor = 0;
  let debtor = 0;
  while (debtor < owing.length && creditor < owed.length) {
    const from = owing[debtor];
    const to = owed[creditor];
    // A running household balance can exceed the cap on one payment.
    const amount = Math.min(from.remaining, to.remaining, MAX_AMOUNT);
    transfers.push({ fromId: from.id, toId: to.id, amount });
    from.remaining -= amount;
    to.remaining -= amount;
    if (!from.remaining) debtor++;
    if (!to.remaining) creditor++;
  }
  return transfers;
}
