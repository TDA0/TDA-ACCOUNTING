// Meters that move to their new length when the list they stand in is drawn again.
import { play } from './motion.js';

const nameOf = (line) => `${line.closest('[data-id]')?.dataset.id ?? ''}:${line.dataset.currency}`;
const metersIn = (list) => [...list.querySelectorAll('.budget-line')].map((line) => [nameOf(line), line.querySelector('.budget-fill')]);

/* Draws the list again. A meter that was there before goes on from its old length. */
export function drawMeters(list, html) {
  const before = new Map(metersIn(list).map(([name, fill]) => [name, fill.style.width]));
  list.innerHTML = html;
  if (!list.getClientRects().length) return;
  for (const [name, fill] of metersIn(list)) {
    const width = before.get(name);
    if (width !== undefined && width !== fill.style.width) play(fill, [{ width }, {}], { duration: 620 });
  }
}
