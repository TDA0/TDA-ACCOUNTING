// Long lists that show their first rows and a "Show all" button for the rest.
import { play } from './motion.js';

const opened = new Set(); // ids of the lists that show everything

/* Call after a list was drawn. rows are its rows in order; those past the limit wait behind the button. */
export function showFirst(list, rows, limit) {
  if (rows.length <= limit + 1) return; // a button for a single row would take its place
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn small quiet show-all';
  button.setAttribute('aria-controls', list.id);
  const show = (all) => {
    rows.forEach((row, i) => { row.hidden = !all && i >= limit; });
    button.setAttribute('aria-expanded', String(all));
    button.textContent = all ? 'Show fewer' : `Show all (${rows.length})`;
  };
  button.addEventListener('click', () => {
    const all = !opened.has(list.id);
    if (all) opened.add(list.id); else opened.delete(list.id);
    show(all);
    if (all) rows.slice(limit).forEach((row, i) => play(row, [{ opacity: 0, translate: '0 -8px' }, {}], { delay: Math.min(i, 8) * 40 }));
    else button.scrollIntoView({ block: 'nearest' });
  });
  show(opened.has(list.id));
  list.append(button);
}
/* Each visit to a page starts with its lists short again. */
export function shortenLists(page) {
  page.querySelectorAll('.show-all').forEach((button) => opened.delete(button.getAttribute('aria-controls')));
}
