// The PIN on Settings: whether it is on, after how long the app locks, and the way to change it.
import { toast } from '../../components/toast.js';
import { isPinKey, savedPin, setMinutes } from '../../services/pin.js';
import { state } from '../../state.js';
import { $ } from '../../utils/format.js';
import { viewAsTarget } from '../admin/view-as-banner.js';
import { lockNow } from '../auth/lock-screen.js';
import { closePinWindow, openPinWindow } from './pin-window.js';

const HINTS = {
  0: 'It locks as soon as you leave the app or switch to another one.',
  1: 'It locks one minute after you leave the app.',
  5: 'It locks five minutes after you leave the app.',
  15: 'It locks 15 minutes after you leave the app.',
  60: 'It locks one hour after you leave the app.',
};

export function renderPinCard(){
  const pin = savedPin();
  // An admin viewing this account must not leave a PIN of their own on it.
  $('set-part-pin').hidden = document.querySelector('[data-part="set-part-pin"]').hidden = !!state.currentUser && viewAsTarget() === state.currentUser.id;
  $('btn-lock').hidden = !pin;
  $('pin-toggle').checked = !!pin;
  $('pin-card-off').hidden = !!pin;
  $('pin-card-on').hidden = !pin;
  $('pin-card-sub').textContent = pin ? 'On. The app asks for it each time it is opened here.' : 'Keep others out when they hold your phone or use your computer.';
  $('pin-card-note').textContent = state.currentUser
    ? 'The PIN works on this device only and never leaves it. If you forget it, sign in again with your password.'
    : 'The PIN works on this device only and never leaves it. Without an account nobody can reset it, so keep a note of it.';
  if(!pin) return;
  for(const button of $('pin-after').children){
    const chosen = Number(button.dataset.minutes) === pin.minutes;
    button.classList.toggle('on', chosen);
    button.setAttribute('aria-pressed', String(chosen));
  }
  $('pin-after-hint').textContent = HINTS[pin.minutes] ?? '';
}

export function setupPinCard(){
  // Turned on or off in another tab: a PIN set there must not be replaced here without being asked for.
  window.addEventListener('storage', (event)=>{
    if(!isPinKey(event.key) || !event.oldValue === !event.newValue) return;
    closePinWindow();
    renderPinCard();
  });
  $('pin-toggle').addEventListener('change', (event)=>{
    const turnOn = event.target.checked;
    event.target.checked = !turnOn; // it moves once the PIN is set or was given
    openPinWindow(turnOn ? 'choose' : 'off');
  });
  $('pin-choose').addEventListener('click', ()=> openPinWindow('choose'));
  $('pin-random').addEventListener('click', ()=> openPinWindow('random'));
  $('pin-change').addEventListener('click', ()=> openPinWindow('change'));
  $('pin-lock-now').addEventListener('click', lockNow);
  $('pin-after').addEventListener('click', (event)=>{
    const button = event.target.closest('button');
    if(!button) return;
    try{ setMinutes(Number(button.dataset.minutes)); }
    catch{ toast('This browser could not save the PIN.', true); }
    renderPinCard();
  });
}
