// The dots and number keys a PIN is typed with. There is no text field, so the phone's
// keyboard stays closed and the browser does not offer to save the PIN as a password.
import { icon } from '../icons/icons.js';
import { digitsIn } from '../utils/digits.js';
import { calm, nudge, play } from './motion.js';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'back'];
const keyHtml = (key) => !key ? '<span></span>'
  : key === 'back' ? `<button aria-label="Delete the last digit" class="pin-key pin-key--back" data-key="back" type="button">${icon('backspace')}</button>`
    : `<button class="pin-key" data-key="${key}" translate="no" type="button">${key}</button>`;

/* box: an empty element. onFull gets the digits as soon as the last one is in. */
export function createPinPad(box, onFull){
  box.classList.add('pin-pad');
  box.innerHTML = `<div class="pin-dots" dir="ltr" translate="no"></div>
    <p class="visually-hidden" role="status"></p>
    <div class="pin-keys" dir="ltr">${KEYS.map(keyHtml).join('')}</div>`;
  const [dots, spoken, keys] = box.children;
  let digits = '', length = 4, off = false;

  function draw(shown = false){
    [...dots.children].forEach((dot, i) => {
      dot.classList.toggle('is-in', i < digits.length);
      dot.textContent = shown ? digits[i] ?? '' : '';
    });
    dots.classList.toggle('is-shown', shown);
    keys.querySelector('[data-key="back"]').disabled = off || !digits;
  }
  const pad = {
    /* Starts again, for a PIN of this length. */
    reset(newLength = length){
      length = newLength;
      digits = '';
      delete box.dataset.state;
      if(dots.children.length !== length) dots.replaceChildren(...Array.from({ length }, () => document.createElement('i')));
      spoken.textContent = '';
      draw();
    },
    press(key){
      if(off) return;
      delete box.dataset.state;
      if(key === 'back') digits = digits.slice(0, -1);
      else if(digits.length < length) digits += key;
      else return;
      draw();
      // Says how many are in, never which.
      spoken.textContent = `${digits.length} of ${length} digits`;
      if(key !== 'back' && digits.length === length) onFull(digits);
    },
    /* A key of a real keyboard. Returns whether it was one of ours. */
    type(event){
      if(event.ctrlKey || event.metaKey || event.altKey) return false;
      const key = event.key === 'Backspace' ? 'back' : event.key.length === 1 ? digitsIn(event.key) : '';
      if(!key) return false;
      const button = keys.querySelector(`[data-key="${key}"]`);
      if(!off) play(button, [{ background: 'var(--key-pressed)', scale: 0.94 }, {}], { duration: 260 });
      pad.press(key);
      return true;
    },
    /* Shows a PIN that was made for the person. The digits roll into place. */
    show(pin){
      digits = pin;
      delete box.dataset.state;
      draw(true);
      [...dots.children].forEach((dot, i) => play(dot, [{ translate: '0 -14px', opacity: 0, rotate: '-20deg' }, {}], { duration: 380, delay: i * 55 }));
    },
    setOff(value){
      off = value;
      keys.querySelectorAll('button').forEach(b => { b.disabled = off || (b.dataset.key === 'back' && !digits); });
    },
    wrong(){
      pad.reset();
      box.dataset.state = 'wrong';
      nudge(dots);
    },
    /* The dots turn green one after the other. Resolves when they have. */
    async right(){
      box.dataset.state = 'right';
      if(calm() || document.hidden) return;
      await new Promise(done => { setTimeout(done, 380); });
    },
  };
  keys.addEventListener('click', (event) => {
    const key = event.target.closest('button')?.dataset.key;
    if(key) pad.press(key);
  });
  pad.reset();
  return pad;
}

/* m:ss, for the time until the next try. */
export const clockOf = (ms) => {
  const seconds = Math.ceil(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};
