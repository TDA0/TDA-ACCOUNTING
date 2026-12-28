// Rows that change places in their list glide there, so the eye can follow them.
import { play } from './motion.js';

const EASE_FAR = 'cubic-bezier(0.32, 0.72, 0, 1)';
const rowsIn = (list) => [...list.querySelectorAll('[data-glide]')];
const placeOf = (el) => { const { left, top } = el.getBoundingClientRect(); return { left, top }; };
const sameRows = (before, rows) => {
  const ids = rows.map((row) => row.dataset.glide);
  return ids.length === before.size && ids.every((id) => before.has(id));
};

/* Draws the list again. `delay` holds the rows where they were, while a window closes over them.
   When a row was added or removed the list only appears: new-rows.js and foldAway show those.
   With `always` the other rows glide then too, such as tiles that move up into a gap. */
export function glide(list, redraw, { delay = 0, always = false } = {}) {
  if (!list.getClientRects().length) { redraw(); return; }
  // Measured where they are now, also halfway through an earlier glide.
  const before = new Map(rowsIn(list).map((row) => [row.dataset.glide, placeOf(row)]));
  redraw();
  const rows = rowsIn(list);
  if (!always && !sameRows(before, rows)) return;
  // All are measured before the first one moves.
  const moves = rows.filter((row) => before.has(row.dataset.glide)).map((row) => {
    const old = before.get(row.dataset.glide), now = placeOf(row);
    return { row, x: old.left - now.left, y: old.top - now.top };
  });
  const far = Math.max(...moves.map(({ x, y }) => Math.hypot(x, y)));
  for (const { row, x, y } of moves) {
    if (Math.hypot(x, y) < 1) continue;
    // The one that goes furthest passes over the others.
    const zIndex = Math.hypot(x, y) === far ? 2 : 1;
    play(row, [{ translate: `${x}px ${y}px`, zIndex }, { translate: '0 0', zIndex }], { duration: 560, delay, easing: EASE_FAR });
  }
}
