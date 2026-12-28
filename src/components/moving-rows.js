// Rows that take a new place when their list is drawn again glide there, so the eye can follow them.
import { play } from './motion.js';

const rowsOf = (list) => [...list.querySelectorAll(':scope > [data-id]')];

/* draw() draws the list again. Each row that was there before starts from its old place. */
export function keepPlaces(list, draw) {
  const before = new Map(list.getClientRects().length ? rowsOf(list).map((row) => [row.dataset.id, row.getBoundingClientRect()]) : []);
  draw();
  if (!before.size) return;
  const moves = rowsOf(list).map((row) => {
    const old = before.get(row.dataset.id), now = row.getBoundingClientRect();
    return old && { row, x: old.left - now.left, y: old.top - now.top };
  });
  for (const move of moves) {
    if (!move || Math.abs(move.x) + Math.abs(move.y) < 1) continue;
    play(move.row, [{ translate: `${move.x}px ${move.y}px` }, { translate: '0 0' }], { duration: 420 });
  }
}
