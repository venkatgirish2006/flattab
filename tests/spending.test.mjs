import test from 'node:test';
import assert from 'node:assert/strict';
import { spendingMix, spendingPanel } from '../dist/spending.mjs';

const members = [{ id: 'a', name: 'Alex' }];
function receipt(id, category, gross, discount = 0, returned = 0) {
  const date = '2026-12-10';
  return {
    id,
    title: id,
    category,
    date,
    payerId: 'a',
    discount,
    items: [{ id: 'item', name: 'Item', amount: gross, memberIds: ['a'] }],
    refunds: returned ? [{ id: 'return', itemId: 'item', date, amount: returned }] : [],
  };
}

test('spending mix uses net receipt values and keeps fractional percentages', () => {
  const receipts = [
    receipt('snacks', 'Groceries', 900, 290, 211),
    receipt('market', 'Groceries', 200),
    receipt('lamp', 'Home', 300),
  ];
  const result = spendingMix(receipts, members);
  assert.deepEqual(
    result.map(({ category, amount }) => [category, amount]),
    [
      ['Groceries', 599],
      ['Home', 300],
    ],
  );
  assert.equal(result[0].percent, (599 / 899) * 100);
  assert.ok(Math.abs(result[0].percent + result[1].percent - 100) < 1e-10);
});

test('unknown categories and Other share one row and category-filter action', () => {
  const receipts = [
    receipt('1', '<custom>', 200),
    receipt('2', 'Other', 350),
    receipt('3', 'Travel', 600),
  ];
  assert.deepEqual(spendingMix(receipts, members), [
    { category: 'Other', amount: 1150, percent: 100 },
  ]);
  const html = spendingPanel(receipts, members);
  assert.match(html, /data-action="category" data-category="Other"/);
  assert.doesNotMatch(html, /<custom>|Travel/);
  assert.match(html, /width:100%/);
});

test('no receipts shows the empty state and fully refunded categories remain visible at zero', () => {
  assert.deepEqual(spendingMix([], members), []);
  assert.match(spendingPanel([], members), /Add a receipt/);
  const receipts = [receipt('1', 'Groceries', 300, 30, 270), receipt('2', 'Dining', 150, 150)];
  assert.deepEqual(spendingMix(receipts, members), [
    { category: 'Groceries', amount: 0, percent: 0 },
    { category: 'Dining', amount: 0, percent: 0 },
  ]);
  assert.doesNotMatch(spendingPanel(receipts, members), /NaN|Infinity/);
});
