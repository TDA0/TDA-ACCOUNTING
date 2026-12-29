// The six boxes a code is typed in. They only show what one real field above them
// holds, so filling in by the phone, pasting and screen readers work as in any field.
import { digitsIn } from '../utils/digits.js';
import { nudge } from './motion.js';

const LENGTH = 6;

const boxesOf = (input) => input.closest('.code-boxes');

function draw(input){
  const { value, selectionStart: from, selectionEnd: to } = input;
  const typing = document.activeElement === input && !input.disabled;
  boxesOf(input).querySelectorAll('i').forEach((box, i) => {
    box.textContent = value[i] ?? '';
    box.classList.toggle('is-next', typing && from === to && i === Math.min(from, LENGTH - 1));
    box.classList.toggle('is-marked', typing && i >= from && i < to);
  });
}

/* onFull is called with the code as soon as its last digit is in. */
export function setupCodeBoxes(input, onFull){
  const boxes = document.createElement('span');
  boxes.className = 'code-boxes__row';
  boxes.setAttribute('aria-hidden', 'true');
  boxes.translate = false;
  boxes.append(...Array.from({ length: LENGTH }, () => document.createElement('i')));
  boxesOf(input).append(boxes);

  input.addEventListener('input', ()=>{
    const digits = digitsIn(input.value).slice(0, LENGTH);
    if(digits !== input.value) input.value = digits;
    delete boxesOf(input).dataset.state;
    draw(input);
    if(digits.length === LENGTH) onFull?.(digits);
  });
  // The digits below are not where the field has its own, so a press goes on after the last one.
  input.addEventListener('click', ()=>{ if(input.selectionStart === input.selectionEnd) input.setSelectionRange(LENGTH, LENGTH); });
  for(const change of ['focus', 'blur', 'select', 'keyup', 'click']) input.addEventListener(change, ()=> draw(input));
  document.addEventListener('selectionchange', ()=>{ if(document.activeElement === input) draw(input); });
  draw(input);
}

export function clearCode(input){
  input.value = '';
  delete boxesOf(input).dataset.state;
  draw(input);
}
/* A refused code is taken out, so the next one can be typed at once. */
export function refuseCode(input){
  clearCode(input);
  boxesOf(input).dataset.state = 'wrong';
  nudge(boxesOf(input));
  input.focus();
}
/* The boxes turn green one after the other. Resolves when they have. */
export async function acceptCode(input){
  boxesOf(input).dataset.state = 'right';
  const turning = boxesOf(input).getAnimations({ subtree: true }).map(a => a.finished.catch(() => {}));
  if(!turning.length || document.hidden) return;
  // The timer covers a tab that goes to the background, where animations stop.
  await Promise.race([Promise.all(turning), new Promise(done => { setTimeout(done, 700); })]);
}
