// Where a page is on the screen when it is zoomed: { scale, x, y }, with x and y the
// place of its top left corner. Only sums, nothing is drawn here.

const MARGIN = 8;       // px around a page that is shown whole
const CLOSEST = 16;     // times the size of the whole page

/* The whole page, in the middle. */
export function fitWhole(paper, stage) {
  const scale = Math.max(0.01, Math.min((stage.w - 2 * MARGIN) / paper.w, (stage.h - 2 * MARGIN) / paper.h));
  return { scale, x: (stage.w - paper.w * scale) / 2, y: (stage.h - paper.h * scale) / 2 };
}
export const moved = (view, by) => ({ ...view, x: view.x + by.x, y: view.y + by.y });
/* Bigger or smaller, with what is under the given spot staying under it. */
export function zoomed(view, factor, spot) {
  return { scale: view.scale * factor, x: spot.x - (spot.x - view.x) * factor, y: spot.y - (spot.y - view.y) * factor };
}
/* Never too small or too close (measured from the spot), and never pushed off the screen.
   While two fingers are on it (loose) it stays under them, and may be a little smaller. */
export function held(view, paper, stage, { spot = { x: stage.w / 2, y: stage.h / 2 }, loose = false } = {}) {
  const whole = fitWhole(paper, stage);
  const scale = Math.min(Math.max(view.scale, whole.scale * (loose ? 0.8 : 1)), whole.scale * CLOSEST);
  const kept = scale === view.scale ? view : zoomed(view, scale / view.scale, spot);
  if (loose) return kept;
  const along = (at, size, room) => (size <= room ? (room - size) / 2 : Math.min(MARGIN, Math.max(room - size - MARGIN, at)));
  return { scale, x: along(kept.x, paper.w * scale, stage.w), y: along(kept.y, paper.h * scale, stage.h) };
}
