// Turning to the next or previous month by swiping, as on a paper calendar.
import { slideIn } from './motion.js';

const FAR = 48; // px across that turn the page

const forward = () => (document.documentElement.dir === 'rtl' ? -1 : 1);

/* Connects a calendar to its two arrows: pressing one slides the next month in
   from that side, and a swipe on the calendar presses it. */
export function setupTurning(calendar, previous, next) {
  previous.addEventListener('click', () => slideIn(calendar, -forward()));
  next.addEventListener('click', () => slideIn(calendar, forward()));

  let start = null;
  calendar.addEventListener('touchstart', ({ touches }) => {
    start = touches.length === 1 ? { x: touches[0].clientX, y: touches[0].clientY, across: false } : null;
  }, { passive: true });
  calendar.addEventListener('touchmove', ({ touches }) => {
    if (!start) return;
    const x = touches[0].clientX - start.x, y = touches[0].clientY - start.y;
    if (!start.across) {
      if (Math.max(Math.abs(x), Math.abs(y)) < 10) return;
      if (Math.abs(x) < Math.abs(y) * 1.5) { start = null; return; }
      start.across = true;
    }
    calendar.style.translate = `${x * 0.35}px 0`;
  }, { passive: true });
  const release = (event) => {
    if (!start?.across) return;
    const x = event.changedTouches[0].clientX - start.x;
    start = null;
    calendar.style.translate = '';
    if (event.type === 'touchend' && Math.abs(x) > FAR) (x * forward() < 0 ? next : previous).click();
  };
  calendar.addEventListener('touchend', release);
  calendar.addEventListener('touchcancel', release);
}
