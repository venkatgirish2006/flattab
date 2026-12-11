import { analyzeReceipt, formatAmount } from './engine.mjs';
import { escape } from './ui.mjs';

export const categories = ['Groceries', 'Dining', 'Utilities', 'Home', 'Other'];

export function ledgerCategory(category) {
  return categories.includes(category) ? category : 'Other';
}
const displayPercent = new Intl.NumberFormat('en-IN', {
  style: 'percent',
  maximumFractionDigits: 1,
});

export function spendingMix(receipts, members) {
  const amounts = new Map();
  let total = 0;
  for (const receipt of receipts) {
    const category = ledgerCategory(receipt.category);
    const amount = analyzeReceipt(receipt, members).total;
    amounts.set(category, (amounts.get(category) ?? 0) + amount);
    total += amount;
  }

  return categories
    .filter((category) => amounts.has(category))
    .map((category) => {
      const amount = amounts.get(category);
      return { category, amount, percent: total ? (amount / total) * 100 : 0 };
    })
    .sort((a, b) => b.amount - a.amount);
}

function categoryRow({ category, amount, percent }) {
  const name = escape(category);
  const formatted = escape(formatAmount(amount));
  const fraction = escape(displayPercent.format(percent / 100));
  return `<li>
    <button type="button" class="spending-category" data-action="category" data-category="${name}"
      aria-label="View ${name} receipts, ${formatted}, ${fraction} of spending">
      <span class="spending-label">${name}</span>
      <span class="spending-amount">${formatted}</span>
      <span class="spending-track" aria-hidden="true"><span class="spending-fill" style="width:${percent}%"></span></span>
    </button>
  </li>`;
}

export function spendingPanel(receipts, members) {
  const rows = spendingMix(receipts, members);
  return `<section class="spending-panel" aria-labelledby="spending-heading">
    <header class="spending-header">
      <h2 id="spending-heading">Spending breakdown</h2>
      <span class="spending-period">All time</span>
    </header>
    ${
      rows.length
        ? '<ul class="spending-mix">' + rows.map(categoryRow).join('') + '</ul>'
        : '<p class="spending-empty">Add a receipt to see spending by category.</p>'
    }
  </section>`;
}
