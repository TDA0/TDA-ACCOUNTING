// Groups of buttons where one is chosen: the coloured mark slides from the old choice to the new one.
import { play } from './motion.js';

const GROUPS = '.scope-toggle, .curr-toggle, .type-toggle, .rtype-toggle, .qa-type-toggle, .rep-type-toggle, .chart-presets, .auth-tabs';
const CHOSEN = ':scope > button.on, :scope > button.active';

/* Moves the mark of a group from the old choice to the new one. */
export function slideMark(from, chosen) {
  const to = chosen.getBoundingClientRect();
  if (!from.width || !to.width) return;
  // Buttons of one size keep the size of their mark, which may be smaller than the button.
  const size = (box) => (from.width === to.width && from.height === to.height ? {} : { width: `${box.width}px`, height: `${box.height}px` });
  play(chosen, [
    { translate: `${from.left - to.left}px ${from.top - to.top}px`, ...size(from) },
    { translate: '0 0', ...size(to) },
  ], { pseudoElement: '::before', duration: 280 });
}

export function setupChoiceSlide() {
  // Runs before the button's own listener, so the old choice can still be measured.
  document.addEventListener('click', (event) => {
    const group = event.target.closest?.(GROUPS);
    const old = group?.querySelector(CHOSEN);
    if (!old) return;
    const from = old.getBoundingClientRect();
    requestAnimationFrame(() => {
      const chosen = group.querySelector(CHOSEN);
      if (chosen && chosen !== old) slideMark(from, chosen);
    });
  }, true);
}
