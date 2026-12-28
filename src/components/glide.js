// Rows that change places in their list glide there, so the eye can follow them.
import { play } from './motion.js';

const EASE_FAR = 'cubic-bezier(0.32, 0.72, 0, 1)';
const rowsIn = (list) => [...list.querySelectorAll('[data-glide]')];
const topOf = (el) => el.getBoundingClientRect().top;
const sameRows = (before, rows) => {
  const ids = rows.map((row) => row.dataset.glide);
  return ids.length === before.size && ids.every((id) => before.has(id));
};

/* Draws the list again. `delay` holds the rows where they were, while a window closes over them.
   When a row was added or removed the list only appears: new-rows.js and foldAway show those. */
export function glide(list, redraw, delay = 0) {
  if (!list.getClientRects().length) { redraw(); return; }
  // Measured where they are now, also halfway through an earlier glide.
  const before = new Map(rowsIn(list).map((row) => [row.dataset.glide, topOf(row)]));
  redraw();
  const rows = rowsIn(list);
  if (!sameRows(before, rows)) return;
  // All are measured before the first one moves.
  const moves = rows.map((row) => [row, before.get(row.dataset.glide) - topOf(row)]);
  const far = Math.max(...moves.map(([, y]) => Math.abs(y)));
  for (const [row, y] of moves) {
    if (Math.abs(y) < 1) continue;
    // The one that goes furthest passes over the others.
    const zIndex = Math.abs(y) === far ? 2 : 1;
    play(row, [{ translate: `0 ${y}px`, zIndex }, { translate: '0 0', zIndex }], { duration: 560, delay, easing: EASE_FAR });
  }
}
