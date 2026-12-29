// The large amount at the top of New entry and Quick add.
import { $ } from '../utils/format.js';

/* Shows the currency before the amount, and makes the figures smaller when a long amount needs the room. */
export function fitAmount(inputId, currency) {
  const input = $(inputId);
  input.style.setProperty('--chars', Math.max(input.value.length, 7));
  const sign = $(inputId + '-sign');
  const words = currency === 'LBP' ? 'LBP' : '$';
  if (sign.textContent !== words) sign.textContent = words;
}
