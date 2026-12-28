// A list that is drawn again with other rows: those that stay glide to their new place, the others fade in.
import { calm, play } from './motion.js';

const FAR = 260; // px. A row from further away would fly across the others, so it fades in instead.

/* Where each row on the screen stands. Measured from the list, because what is above it may change too. */
function places(list, rowsOf){
  const top = list.getBoundingClientRect().top;
  const found = new Map();
  for(const row of list.querySelectorAll(rowsOf)){
    const box = row.getBoundingClientRect();
    if(box.top > innerHeight) break; // the rest is below the screen
    if(box.bottom > 0) found.set(row.dataset.id, { row, y: box.top - top });
  }
  return found;
}

/* Call before the list is drawn again, and the function it returns after. */
export function followRows(list, rowsOf){
  if(calm() || !list.getClientRects().length) return () => {};
  const before = places(list, rowsOf);
  return () => {
    let i = 0;
    for(const [id, { row, y }] of places(list, rowsOf)){
      const far = before.has(id) ? before.get(id).y - y : Infinity;
      if(Math.abs(far) < 1) continue;
      if(Math.abs(far) < FAR) play(row, [{ translate: `0 ${far}px` }, {}], { duration: 300 });
      else play(row, [{ opacity: 0, translate: '0 10px' }, {}], { delay: Math.min(i++, 8) * 25 });
    }
  };
}
