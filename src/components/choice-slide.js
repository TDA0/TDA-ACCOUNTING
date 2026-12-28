// Groups of buttons where one is chosen: the coloured mark slides from the old choice to the new one.
import { play } from './motion.js';

const GROUPS = '.scope-toggle, .curr-toggle, .type-toggle, .rtype-toggle, .qa-type-toggle, .rep-type-toggle, .chart-presets, .auth-tabs';
const CHOSEN = ':scope > button.on, :scope > button.active';

/* Where the mark of a button is now, also halfway through a slide. It is measured from
   its group, because the window or page around the group may move at the same moment. */
export function markPlace(button, group) {
  const box = button.getBoundingClientRect(), around = group.getBoundingClientRect();
  const mark = getComputedStyle(button, '::before');
  const sliding = mark.translate !== 'none';
  const [x, y = 0] = sliding ? mark.translate.split(' ').map(parseFloat) : [0];
  return {
    left: box.left - around.left + x,
    top: box.top - around.top + y,
    width: sliding ? parseFloat(mark.width) : box.width,
    height: sliding ? parseFloat(mark.height) : box.height,
    whole: box,
  };
}

/* Moves the mark of a group from the old choice to the new one. */
export function slideMark(from, chosen, group) {
  const to = markPlace(chosen, group);
  if (!from.width || !to.width) return;
  // Buttons of one size keep the size of their mark, which may be smaller than the button.
  const same = from.whole.width === to.width && from.whole.height === to.height;
  const size = (box) => (same ? {} : { width: `${box.width}px`, height: `${box.height}px` });
  play(chosen, [
    { translate: `${from.left - to.left}px ${from.top - to.top}px`, ...size(from) },
    { translate: '0 0', ...size(to) },
  ], { pseudoElement: '::before', duration: 280 });
}

export function setupChoiceSlide() {
  let before = null;
  // The first to hear a press, while the old choice can still be measured.
  document.addEventListener('click', (event) => {
    const group = event.target.closest?.(GROUPS);
    const old = group?.querySelector(CHOSEN);
    before = old ? { group, old, from: markPlace(old, group) } : null;
  }, true);
  // The last to hear it, so the mark is on its way before the new choice is painted.
  window.addEventListener('click', () => {
    if (!before) return;
    const { group, old, from } = before;
    before = null;
    const chosen = group.querySelector(CHOSEN);
    if (chosen && chosen !== old) slideMark(from, chosen, group);
  });
}
