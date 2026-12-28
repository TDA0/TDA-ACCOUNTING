// The bar that jumps between the parts of the Overview page while it is one column.
// It stays under the top bar, and marks the part that is being read.
import { markPlace, slideMark } from '../../components/choice-slide.js';
import { scrollStyle } from '../../components/motion.js';
import { $ } from '../../utils/format.js';

let jumping = 0; // until when a press decides what is marked, not the place on the page

function mark(button) {
  const bar = $('ov-jump');
  const old = bar.querySelector('.on');
  if (old === button) return;
  const from = old && markPlace(old, bar);
  bar.querySelectorAll('button').forEach((b) => {
    b.classList.toggle('on', b === button);
    if (b === button) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
  });
  if (from) slideMark(from, button, bar);
}

/* The part whose top has passed under the bar. At the very end of the page it is the last one. */
function followPage() {
  const bar = $('ov-jump');
  if (!bar.getClientRects().length || performance.now() < jumping) return;
  const buttons = [...bar.querySelectorAll('button')];
  const line = bar.getBoundingClientRect().bottom + 40;
  const reached = buttons.filter((b) => $(b.dataset.part).getBoundingClientRect().top <= line);
  mark(reached.at(-1) ?? buttons[0]);
}

export function setupJumpBar() {
  let asked = false;
  window.addEventListener('scroll', () => {
    if (asked) return;
    asked = true;
    requestAnimationFrame(() => { asked = false; followPage(); });
  }, { passive: true });
  window.addEventListener('scrollend', () => { jumping = 0; });
  $('ov-jump').addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    mark(button);
    jumping = performance.now() + 1200;
    $(button.dataset.part).scrollIntoView({ behavior: scrollStyle(), block: 'start' });
  });
}
