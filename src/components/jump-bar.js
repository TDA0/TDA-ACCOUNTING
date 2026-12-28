// The bar that jumps between the parts of a long page while it is one column.
// It stays under the top bar, and marks the part that is being read:
//   <nav class="ov-jump chart-presets" id="…"><button data-part="id-of-the-part">…
import { $ } from '../utils/format.js';
import { markPlace, slideMark } from './choice-slide.js';
import { scrollStyle } from './motion.js';

function mark(bar, button) {
  const old = bar.querySelector('.on');
  if (old === button) return;
  const from = old && markPlace(old, bar);
  bar.querySelectorAll('button').forEach((b) => {
    b.classList.toggle('on', b === button);
    if (b === button) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
  });
  if (from) slideMark(from, button, bar);
}

export function setupJumpBar(id) {
  const bar = $(id);
  const buttons = [...bar.querySelectorAll('button')];
  let jumping = 0; // until when a press decides what is marked, not the place on the page
  let asked = false;

  /* The part whose top has passed under the bar. At the very end of the page it is the last one. */
  const followPage = () => {
    if (!bar.getClientRects().length || performance.now() < jumping) return;
    const line = bar.getBoundingClientRect().bottom + 40;
    const reached = buttons.filter((b) => $(b.dataset.part).getBoundingClientRect().top <= line);
    mark(bar, reached.at(-1) ?? buttons[0]);
  };
  window.addEventListener('scroll', () => {
    if (asked) return;
    asked = true;
    requestAnimationFrame(() => { asked = false; followPage(); });
  }, { passive: true });
  window.addEventListener('scrollend', () => { jumping = 0; });
  bar.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    mark(bar, button);
    jumping = performance.now() + 1200;
    $(button.dataset.part).scrollIntoView({ behavior: scrollStyle(), block: 'start' });
  });
}
