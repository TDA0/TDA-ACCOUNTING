// Locks the app by itself: when the person was somewhere else for the time they chose,
// and when a page that stays on the screen is left untouched.
import { lockNow } from '../pages/auth/lock-screen.js';
import { savedPin } from './pin.js';

const MINUTE = 60e3;
// Someone reading a report does not touch it, so an open page waits at least this long.
const UNTOUCHED_MINUTES = 5;
const SIGNS_OF_USE = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'scroll', 'touchstart'];

export function startAutoLock(){
  let lastUsed = Date.now();
  let hiddenSince = document.hidden ? lastUsed : null;
  const check = () => {
    const pin = savedPin();
    if(!pin) return;
    const away = hiddenSince !== null && Date.now() - hiddenSince >= pin.minutes * MINUTE;
    if(away || Date.now() - lastUsed >= Math.max(pin.minutes, UNTOUCHED_MINUTES) * MINUTE) lockNow();
  };
  // The check comes first: a touch after an hour must not count as having been here.
  const used = () => { check(); lastUsed = Date.now(); };
  for(const sign of SIGNS_OF_USE) window.addEventListener(sign, used, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if(document.hidden) hiddenSince = Date.now();
    check();
    if(!document.hidden){ hiddenSince = null; lastUsed = Date.now(); }
  });
  setInterval(check, 10000);
}
