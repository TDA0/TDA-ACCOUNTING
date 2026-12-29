// Parts of a page or window that are shown and hidden (class "folds"): they open and
// close in place, so what is below them moves instead of jumping.
// Closing is in movement.css, because the part has to stay until it is folded.
import { play, unfold } from './motion.js';

/* Coming in, not only changing its colour or its height. */
const arrives = (box) => box.getAnimations().some((move) => move.effect.getKeyframes().some((frame) => 'opacity' in frame || 'translate' in frame));
/* A window or page that is only just opening brings its parts along. */
function comesWithItsPage(el) {
  for (let box = el.parentElement; box; box = box.parentElement) if (arrives(box)) return true;
  return false;
}
const isClosed = (el) => el.hidden || el.style.display === 'none';

export function setupFolds() {
  const closed = new Map();
  const watcher = new MutationObserver((changes) => {
    for (const el of new Set(changes.map(({ target }) => target))) {
      const opened = closed.get(el) && !isClosed(el);
      closed.set(el, isClosed(el));
      // Opened again while it was closing: the styles turn it around.
      if (!opened || !el.getClientRects().length || el.getAnimations().length || comesWithItsPage(el)) continue;
      // A card is scrolled to as it opens, so it takes its place at once.
      if (el.matches('.card')) play(el, [{ opacity: 0, translate: '0 -8px' }, {}]);
      else unfold(el);
    }
  });
  for (const el of document.querySelectorAll('.folds')) {
    closed.set(el, isClosed(el));
    watcher.observe(el, { attributeFilter: ['hidden', 'style'] });
  }
}
