// Rows that take a new place in their list, such as one that was paused: they slide
// there from where they were, so the eye can follow them.
import { play } from './motion.js';

const placesOf = (list, rows) => new Map([...list.querySelectorAll(rows)]
  .filter((row) => row.getClientRects().length)
  .map((row) => [row.dataset.id, row.getBoundingClientRect().top]));

/* Calls draw, which fills the list again. Only a list that holds the same rows as before
   moves: one that was added or deleted has a movement of its own. */
export function slideRows(list, rows, draw) {
  const before = placesOf(list, rows);
  draw();
  const after = [...list.querySelectorAll(rows)];
  if (after.length !== before.size || !after.every((row) => before.has(row.dataset.id))) return;
  const places = placesOf(list, rows);
  for (const row of after) {
    const way = before.get(row.dataset.id) - places.get(row.dataset.id);
    if (way) play(row, [{ translate: `0 ${way}px` }, { translate: '0 0' }], { duration: 420 });
  }
}
