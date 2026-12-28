// A button that shows and hides a part of its page, such as the form for a new account:
//   <button class="btn quiet disclosure" data-show="Show" data-hide="Hide" aria-controls="its-id" …>
//   <div class="folds" id="its-id" hidden>
// folds.js and movement.css open and close the part.
import { $ } from '../utils/format.js';
import { drawCharts, scrollStyle } from './motion.js';

const BUTTONS = 'button[data-show][data-hide]';
const partOf = (button) => $(button.getAttribute('aria-controls'));

function setShown(button, shown) {
  partOf(button).hidden = !shown;
  button.setAttribute('aria-expanded', String(shown));
  button.textContent = shown ? button.dataset.hide : button.dataset.show;
}

/* The parts stay closed until they are asked for, each time their page is opened. */
export function closeParts(page) {
  page.querySelectorAll(BUTTONS).forEach((button) => setShown(button, false));
}

/* Opens or closes the part a field is in: before the field gets the focus, or when an edit is done. */
export function showPartWith(field, shown) {
  const part = field.closest('.page-part');
  const button = part && document.querySelector(`${BUTTONS}[aria-controls="${part.id}"]`);
  if (button) setShown(button, shown);
}

export function setupShowHide() {
  document.querySelectorAll(BUTTONS).forEach((button) => button.addEventListener('click', () => {
    const part = partOf(button);
    const shown = part.hidden;
    setShown(button, shown);
    if (!shown) return;
    drawCharts(part);
    part.scrollIntoView({ behavior: scrollStyle(), block: 'nearest' });
  }));
}
