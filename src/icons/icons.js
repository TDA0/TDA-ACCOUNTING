/* One line-icon set, drawn on a 24px grid, that replaces the emoji.
   Icons are decorative: the button or label beside them carries the name. */
export const ICONS = {
  add: 'M12 5v14M5 12h14',
  entries: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  recurring: 'M4 11a8 8 0 0 1 14-4.500L20 9M20 4v5h-5M20 13a8 8 0 0 1-14 4.500L4 15M4 20v-5h5',
  categories: 'M4 4h8l8 8-8 8-8-8zM8.500 8.500h.01',
  accounts: 'M3 10l9-6 9 6zM5 10v8M10 10v8M14 10v8M19 10v8M3 20h18',
  budgets: 'M12 3a9 9 0 1 0 9 9M12 7.500a4.500 4.500 0 1 0 4.500 4.500M12 12l8-8M17 4v3h3',
  bills: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9.500 8h5M9.500 12h5',
  calendar: 'M4 6h16v14H4zM4 10.500h16M8 3.500V7M16 3.500V7',
  overview: 'M4 4h7v9H4zM15 4h5v5h-5zM15 13h5v7h-5zM4 17h7v3H4z',
  stats: 'M4 20h16M7 16v-5M12 16V5M17 16V9',
  report: 'M7 8V3h10v5M7 17H4V8h16v9h-3M7 14h10v7H7z',
  profile: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 20.500c1-4 4-5.500 7.500-5.500s6.500 1.500 7.500 5.500',
  admin: 'M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6zM9 12l2 2 4-4',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM9 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  download: 'M12 4v11M7.500 10.500L12 15l4.500-4.500M4 20h16',
  menu: 'M4 7h16M4 12h16M4 17h16',
  bell: 'M6 16V10.500a6 6 0 0 1 12 0V16l2 2H4zM10 21h4',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l4.500 4.500',
  filter: 'M4 6h16M7 12h10M10 18h4',
  out: 'M7 7l10 10M17 9v8H9',
  in: 'M17 17L7 7M7 15V7h8',
  move: 'M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4',
  check: 'M5 12.500l4.500 4.500L19 7',
  warning: 'M12 4l9 16H3zM12 10v4.500M12 17.500h.01',
  attach: 'M19 11.500l-7.500 7.500a4.600 4.600 0 0 1-6.500-6.500L13 4.500a3 3 0 0 1 4.300 4.300L9.500 16.500',
  previous: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  work: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16',
  gym: 'M8 12h8M5 8v8M8 6.500v11M16 6.500v11M19 8v8',
  dayOff: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600L7 7M17 17l1.400 1.400M5.600 18.400L7 17M17 7l1.400-1.400',
};

const DIRECTIONAL = new Set(['previous', 'next', 'entries']);

export function icon(name) {
  const path = ICONS[name];
  if (!path) throw new Error(`Unknown icon: ${name}`);
  const flip = DIRECTIONAL.has(name) ? ' icon--directional' : '';
  return `<svg class="icon${flip}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${path}"/></svg>`;
}
