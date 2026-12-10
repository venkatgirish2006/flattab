const icons = {
  overview:
    '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  receipt:
    '<path d="M5 3l2 1.4L9 3l3 1.4L15 3l2 1.4L19 3v18l-2-1.5-2 1.5-3-1.5L9 21l-2-1.5L5 21zM8.5 9h7m-7 4h7"/>',
  scale: '<path d="M12 3v18m-4 0h8M3 7l9-3 9 3M3 7l-2 6h5L3 7Zm18 0-3 6h5l-2-6Z"/>',
  house: '<path d="m3 10 9-7 9 7M5 9v12h5v-7h4v7h5V9"/>',
  switch: '<path d="m8 9 4-4 4 4m-8 6 4 4 4-4"/>',
  settings:
    '<path d="M4 6h8m4 0h4M4 12h2m4 0h10M4 18h10m4 0h2"/><circle cx="14" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="16" cy="18" r="2"/>',
  groceries: '<path d="M3 9h18l-2 11H5L3 9Zm4 0 4-6m6 6-4-6M9 12l1 5m5-5-1 5"/>',
  utilities: '<path d="m13 2-8 12h6l-1 8 9-13h-7z"/>',
  dining: '<path d="M5 3v6a3 3 0 0 0 6 0V3M8 3v18m11 0V3c-2 1-4 5-4 9h4"/>',
  home: '<path d="M4 11h16v9H4zM7 11V7a5 5 0 0 1 10 0v4"/>',
  other: '<path d="M3 5h9l9 9-8 8L3 12z"/><circle cx="8" cy="9" r="1.3"/>',
  coins:
    '<ellipse cx="9" cy="7" rx="6" ry="3"/><path d="M3 7v4c0 1.7 2.7 3 6 3 1.1 0 2.1-.1 3-.4M3 11v4c0 1.7 2.7 3 6 3 1 0 2-.1 3-.4"/><ellipse cx="17" cy="13" rx="4" ry="2.5"/><path d="M13 13v4c0 1.4 1.8 2.5 4 2.5s4-1.1 4-2.5v-4"/>',
  wallet: '<path d="M3 7V5l13-3v5M3 7h18v13H3zM21 12h-6v4h6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 11h18"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9h.01"/>',
  people:
    '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m2 3c2 1 3 2 3 5"/>',
  exchange: '<path d="M3 7h16l-4-4m6 14H5l4 4"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
};
export function icon(name, size = 19) {
  return (
    '<svg width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    (icons[name] || icons.other) +
    '</svg>'
  );
}
export function escape(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
export function dateText(date, options = { day: 'numeric', month: 'short' }) {
  return new Intl.DateTimeFormat('en-GB', options).format(new Date(date + 'T12:00:00'));
}
export function avatar(member, index) {
  const initials = member.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join('')
    .toUpperCase();
  return (
    '<span class="avatar tint-' +
    (index % 6) +
    '" aria-hidden="true">' +
    escape(initials) +
    '</span>'
  );
}
