// On a phone, dialogs are sheets at the bottom of the screen: pulling one down closes it.
import { closeButtonOf } from './dialogs.js';

const START = 8; // px before a touch counts as a pull
const FAR = 110; // px pulled that closes the sheet
const FAST = 0.6; // px per ms that closes it sooner

/* Something under the finger that scrolls or is typed in keeps the touch for itself. */
function usesTouch(target, box) {
  if (target.closest('input, select, textarea, iframe')) return true;
  for (let el = target; el; el = el.parentElement) {
    if (el.scrollTop > 0) return true;
    if (el === box) return false;
  }
  return true;
}

export function setupSheetDrag() {
  let pull = null;

  document.addEventListener('touchstart', (event) => {
    pull = null;
    const box = event.target.closest?.('.modal-overlay.open .modal-box');
    if (!box || event.touches.length > 1 || innerWidth >= 600) return;
    if (!closeButtonOf(box.parentElement) || usesTouch(event.target, box)) return;
    const { clientX: x, clientY: y } = event.touches[0];
    pull = { box, x, y, at: event.timeStamp, by: 0, moving: false };
  }, { passive: true });

  document.addEventListener('touchmove', (event) => {
    if (!pull) return;
    const down = event.touches[0].clientY - pull.y;
    if (!pull.moving) {
      if (down < -START || Math.abs(event.touches[0].clientX - pull.x) > Math.max(START, down)) { pull = null; return; }
      if (down < START) return;
      pull.moving = true;
      pull.box.style.transition = 'none';
    }
    if (event.cancelable) event.preventDefault();
    pull.by = Math.max(0, down - START);
    pull.box.style.translate = `0 ${pull.by}px`;
  }, { passive: false });

  const release = (event) => {
    if (!pull) return;
    const { box, by, at, moving } = pull;
    pull = null;
    if (!moving) return;
    // The styles take over from where the finger left the sheet.
    box.style.transition = '';
    box.getBoundingClientRect();
    box.style.translate = '';
    const speed = by / Math.max(1, event.timeStamp - at);
    if (event.type === 'touchend' && (by > FAR || by > 30 && speed > FAST)) closeButtonOf(box.parentElement)?.click();
  };
  document.addEventListener('touchend', release);
  document.addEventListener('touchcancel', release);
}
