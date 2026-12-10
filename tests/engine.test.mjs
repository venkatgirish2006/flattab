import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeReceipt,
  balances,
  formatAmount,
  parseAmount,
  settlements,
  validateState,
} from '../dist/engine.mjs';

const members = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase() }));
const day = '2026-12-10';
const item = (id, amount, memberIds) => ({ id, name: id, amount, memberIds });
const refund = (id, itemId, amount) => ({ id, itemId, amount, date: day });
const receipt = (items, changes = {}) => ({
  id: 'shop',
  title: 'Groceries',
  category: 'Food',
  date: day,
  payerId: 'a',
  discount: 0,
  items,
  refunds: [],
  ...changes,
});
const state = (receipts) => ({
  version: 1,
  household: 'Oak House',
  selfId: 'a',
  members,
  receipts,
  payments: [],
});
const sum = (object) => Object.values(object).reduce((a, b) => a + b, 0);

test('parse decimal rupees without floating-point rounding', () => {
  for (const [input, value] of [
    ['0', 0],
    ['.01', 1],
    ['1.09', 109],
    [' 12.3 ', 1230],
    ['10000000.00', 1_000_000_000],
  ]) {
    assert.equal(parseAmount(input), value);
  }
  for (const input of [null, '', '-1', '0.001', '1e3', Infinity, '10000000.01'])
    assert.throws(() => parseAmount(input));
  assert.equal(formatAmount(-12345678), '-₹1,23,456.78');
  assert.equal(formatAmount(200), '₹2');
  assert.equal(formatAmount(250), '₹2.50');
});

test('discount weighs each item by gross and remainder ties use stable IDs', () => {
  const meal = receipt(
    [item('z', 101, ['b', 'a']), item('y', 101, ['c', 'a']), item('x', 100, ['d'])],
    { discount: 4 },
  );
  const calc = analyzeReceipt(meal, members);
  assert.equal(calc.gross, 302);
  assert.equal(calc.net, 298);
  assert.deepEqual(
    calc.items.map((i) => i.discount),
    [1, 2, 1],
  );
  assert.deepEqual(calc.items[1].shares, { a: 50, c: 49 });
  assert.equal(sum(calc.shares), calc.total);
  const reordered = structuredClone(meal);
  reordered.items.reverse();
  for (const line of reordered.items) line.memberIds.reverse();
  assert.deepEqual(analyzeReceipt(reordered, [...members].reverse()).shares, calc.shares);
});

test('discount allocation remains exact when intermediate products exceed safe integer precision', () => {
  const meal = receipt([item('one', 555_555_553, ['a']), item('two', 444_444_447, ['b'])], {
    discount: 999_999_998,
  });
  const calc = analyzeReceipt(meal, members);
  assert.equal(calc.total, 2);
  assert.deepEqual(
    calc.items.map((line) => line.total),
    [1, 1],
  );
});

test('successive refunds reverse original shares monotonically from zero through a full refund', () => {
  for (let gross = 1; gross <= 64; gross++) {
    const meal = receipt([item('rice', gross, ['d', 'b', 'a', 'c'])], {
      discount: Math.floor(gross / 5),
    });
    const initial = analyzeReceipt(meal, members);
    let previous = initial.shares;
    for (let refunded = 1; refunded <= initial.net; refunded++) {
      meal.refunds.push(refund(String(refunded), 'rice', 1));
      const result = analyzeReceipt(meal, members);
      assert.equal(result.refunded, refunded);
      assert.equal(result.total, initial.net - refunded);
      assert.equal(sum(result.shares), result.total);
      for (const { id } of members)
        assert.ok(result.shares[id] >= 0 && result.shares[id] <= previous[id]);
      const cumulative = { ...meal, refunds: [refund('one-return', 'rice', refunded)] };
      assert.deepEqual(analyzeReceipt(cumulative, members).shares, result.shares);
      previous = result.shares;
    }
    assert.deepEqual(balances(state([meal])), { a: 0, b: 0, c: 0, d: 0 });
  }
});

test('item-specific refunds preserve other item shares; payer and settlement signs clear debt', () => {
  const meal = receipt([item('rice', 900, ['a', 'b', 'c']), item('tea', 451, ['b', 'd'])], {
    discount: 1,
    refunds: [refund('return', 'rice', 30)],
  });
  const s = state([meal]);
  const result = analyzeReceipt(meal, members);
  assert.deepEqual(result.items[1].shares, { b: 226, d: 225 });
  assert.equal(sum(balances(s)), 0);
  assert.equal(balances(s).a, result.total - result.shares.a);
  s.payments.push({ id: 'earlier', date: day, fromId: 'b', toId: 'a', amount: 10 });
  assert.equal(balances(s).b, -result.shares.b + 10);
  const suggested = settlements(s);
  for (const [i, p] of suggested.entries())
    s.payments.push({ ...p, id: 'settled-' + i, date: day });
  assert.deepEqual(balances(s), { a: 0, b: 0, c: 0, d: 0 });
  assert.deepEqual(settlements(s), []);
});

test('a fully discounted bill charges nobody and a member can pay for someone else', () => {
  const meal = receipt([item('gift', 1, ['b'])], { discount: 1 });
  const s = state([meal]);
  assert.deepEqual(settlements(s), []);
  meal.discount = 0;
  assert.deepEqual(settlements(s), [{ fromId: 'b', toId: 'a', amount: 1 }]);
});

test('balanced plan remains recordable when a debt exceeds a single payment cap', () => {
  const meal = receipt([item('kitchen', 800_000_000, ['c'])]);
  const s = state([meal, { ...structuredClone(meal), id: 'second' }]);
  assert.deepEqual(
    settlements(s).map((p) => p.amount),
    [1_000_000_000, 600_000_000],
  );
});

test('malformed imported data is rejected before balance calculations', () => {
  const meal = receipt([item('rice', 110, ['a', 'b'])], {
    discount: 10,
    refunds: [refund('r', 'rice', 40)],
  });
  const initial = state([meal]);
  for (const mutate of [
    (s) => s.version++,
    (s) => (s.selfId = 'absent'),
    (s) => s.members.push(s.members[0]),
    (s) => s.receipts.push(s.receipts[0]),
    (s) => (s.receipts[0].date = '2025-02-29'),
    (s) => (s.receipts[0].items = []),
    (s) => (s.receipts[0].items[0].amount = 2.3),
    (s) => s.receipts[0].items[0].memberIds.push('a'),
    (s) => (s.receipts[0].items[0].memberIds = ['ghost']),
    (s) => s.receipts[0].refunds.push(refund('r2', 'rice', 61)),
    (s) => (s.receipts[0].refunds[0].itemId = 'ghost'),
    (s) => (s.receipts[0].refunds[0].date = '2000-01-01'),
    (s) => (s.receipts[0].discount = 111),
    (s) => s.payments.push({ id: 'same', date: day, fromId: 'a', toId: 'a', amount: 10 }),
    (s) => s.payments.push({ id: 'negative', date: day, fromId: 'a', toId: 'b', amount: -5 }),
    (s) => s.receipts[0].items.push(item('too-much', 1_000_000_000, ['b'])),
  ]) {
    const s = structuredClone(initial);
    mutate(s);
    assert.throws(() => validateState(s));
  }
  assert.doesNotThrow(() => validateState(initial));
});

test('opaque member IDs do not collide with object properties', () => {
  const memberIds = ['__proto__', 'constructor'];
  const s = {
    ...state([receipt([item('rice', 10, memberIds)], { payerId: memberIds[0] })]),
    selfId: memberIds[0],
    members: memberIds.map((id) => ({ id, name: id })),
  };
  assert.equal(balances(s).__proto__, 5);
  assert.equal(balances(s).constructor, -5);
});
