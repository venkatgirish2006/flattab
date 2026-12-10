export function localDate(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

export function demoHousehold(today = new Date()) {
  const dateAgo = (days) => {
    const date = new Date(today);
    date.setDate(date.getDate() - days);
    return localDate(date);
  };
  const members = [
    { id: 'aarav', name: 'Aarav Shah' },
    { id: 'meera', name: 'Meera Nair' },
    { id: 'kabir', name: 'Kabir Rao' },
    { id: 'isha', name: 'Isha Patel' },
  ];
  const all = members.map((member) => member.id);
  const item = (id, name, amount, memberIds = all) => ({ id, name, amount, memberIds });
  const receipt = (id, title, category, days, payerId, items, discount = 0, refunds = []) => ({
    id,
    title,
    category,
    date: dateAgo(days),
    payerId,
    items,
    discount,
    refunds,
  });
  return {
    version: 1,
    household: 'Cedar House',
    selfId: 'aarav',
    members,
    payments: [],
    receipts: [
      receipt(
        'freshmart',
        'FreshMart groceries',
        'Groceries',
        0,
        'aarav',
        [
          item('staples', 'Rice, dal and weekly staples', 154000),
          item('coffee', 'Filter coffee', 42000, ['aarav', 'meera']),
          item('fruit', 'Seasonal fruit', 38000, ['kabir', 'meera', 'isha']),
        ],
        12000,
      ),
      receipt('internet', 'Monthly broadband', 'Utilities', 1, 'meera', [
        item('wifi', 'Home Wi-Fi', 119900),
      ]),
      receipt('dinner', 'Dinner at The Green Bowl', 'Dining', 2, 'kabir', [
        item('main', 'Dinner for four', 168000),
        item('dessert', 'Dessert', 28000, ['kabir', 'isha']),
      ]),
      receipt(
        'supplies',
        'Kitchen supplies',
        'Home',
        3,
        'aarav',
        [item('pan', 'Frying pan', 129900), item('jars', 'Storage jars', 36000)],
        0,
        [{ id: 'jar-return', itemId: 'jars', amount: 12000, date: dateAgo(1) }],
      ),
      receipt('market', 'Sunday vegetable market', 'Groceries', 5, 'isha', [
        item('veg', 'Fresh vegetables', 68550),
      ]),
      receipt('electricity', 'Electricity bill', 'Utilities', 7, 'aarav', [
        item('power', 'Electricity', 184000),
      ]),
    ],
  };
}
