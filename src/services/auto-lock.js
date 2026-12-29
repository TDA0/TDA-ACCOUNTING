// Locks the app by itself: when the person was somewhere else for the time they chose,
// when a page that stays on the screen is left untouched, and when the lock was pressed
// in another tab.
import { lockThisTab } from '../pages/auth/lock-screen.js';
import { isPinKey, lockedElsewhere, savedPin } from './pin.js';

const MINUTE = 60e3;
// Someone reading a report does not touch it, so an open page waits at least this long.
const UNTOUCHED_MINUTES = 5;
const SIGNS_OF_USE = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'scroll', 'touchstart'];

export function startAutoLock(){
  let lastUsed = Date.now();
  let hiddenSince = document.hidden ? lastUsed : null;
  let printing = false;
  lockedElsewhere(); // pressed before this tab was opened
  const check = () => {
    const pin = savedPin();
    if(!pin) return;
    const pressed = lockedElsewhere();
    const away = !printing && hiddenSince !== null && Date.now() - hiddenSince >= pin.minutes * MINUTE;
    if(pressed || away || Date.now() - lastUsed >= Math.max(pin.minutes, UNTOUCHED_MINUTES) * MINUTE) lockThisTab();
  };
  // The check comes first: a touch after an hour must not count as having been here.
  const used = () => { check(); lastUsed = Date.now(); };
  for(const sign of SIGNS_OF_USE) window.addEventListener(sign, used, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if(document.hidden) hiddenSince = Date.now();
    else printing = false;
    check();
    if(!document.hidden){ hiddenSince = null; lastUsed = Date.now(); }
  });
  // A phone's print window hides the page, and a locked page prints empty: it locks on the way back.
  window.addEventListener('beforeprint', () => { printing = true; });
  window.addEventListener('afterprint', () => { printing = false; });
  window.addEventListener('storage', (event) => { if(isPinKey(event.key)) check(); });
  setInterval(check, 10000);
}
