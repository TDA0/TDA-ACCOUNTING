// Groups of buttons where one is chosen: the coloured mark slides from the old choice to the new one.
import { play } from './motion.js';

const GROUPS = '.scope-toggle, .curr-toggle, .type-toggle, .rtype-toggle, .qa-type-toggle, .rep-type-toggle, .chart-presets, .auth-tabs';
const CHOSEN = ':scope > button.on, :scope > button.active';

export function setupChoiceSlide() {
  // Runs before the button's own listener, so the old choice can still be measured.
  document.addEventListener('click', (event) => {
    const group = event.target.closest?.(GROUPS);
    const old = group?.querySelector(CHOSEN);
    if (!old) return;
    const from = old.getBoundingClientRect();
    requestAnimationFrame(() => {
      const chosen = group.querySelector(CHOSEN);
      if (!chosen || chosen === old || !from.width) return;
      const to = chosen.getBoundingClientRect();
      if (!to.width) return;
      play(chosen, [
        { translate: `${from.left - to.left}px ${from.top - to.top}px`, width: `${from.width}px`, height: `${from.height}px` },
        { translate: '0 0', width: `${to.width}px`, height: `${to.height}px` },
      ], { pseudoElement: '::before', duration: 280 });
    });
  }, true);
}
