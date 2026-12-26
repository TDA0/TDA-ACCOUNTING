// The eye button that shows or hides a password field.
import { icon } from '../icons/icons.js';
import { $ } from '../utils/format.js';

export function wirePasswordToggle(btnId, inputId){
  const btn = $(btnId), input = $(inputId);
  if(!btn || !input) return;
  btn.addEventListener('click', ()=>{
    const showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    btn.innerHTML = icon(showing ? 'eye' : 'eyeOff');
    btn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
  });
}
