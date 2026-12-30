// What a form accepts: amounts that can be counted exactly, rates and dates that make sense.
import { toast } from '../components/toast.js';
import { $ } from './format.js';

// Above this a computer no longer counts every cent exactly.
const MOST_DIGITS = 13;
// Prices of one coin, one gram or one litre need more than two decimals; saved money does not.
const FREE_DECIMALS = '#conv-amount, #conv-manual-rate, #crypto-calc-amount, #calc-gold-grams, #calc-fuel-qty, #f-rate, #admin-e-rate, #pay-rate, #default-rate-input';

const partsOf = (value) => {
  const [whole, decimals = ''] = value.replace(/[^\d.\u0660-\u0669\u06F0-\u06F9\u066B]/g, '').replace(/\u066B/g, '.').split(/\.(.*)/s);
  return { digits: whole.replace(/^[0\u0660\u06F0]+/, '').length, decimals: decimals.length };
};
const before = new WeakMap(); // field -> its text before the change that is being made

/* Remembers what a field held, so a change it can't accept is undone as a whole. */
export const rememberAmount = (el) => before.set(el, el.value);

/* Takes back a change that makes an amount too long. A cut-off number would be a wrong one. */
export function keepAmountInReach(el){
  const old = before.get(el) ?? '';
  const now = partsOf(el.value), was = partsOf(old);
  const tooLarge = now.digits > MOST_DIGITS && now.digits > was.digits;
  const tooFine = now.decimals > 2 && now.decimals > was.decimals && !el.matches(FREE_DECIMALS);
  if(!tooLarge && !tooFine) return;
  el.value = old;
  toast(tooLarge ? 'That amount is too large' : 'Use at most 2 decimals', true);
}

export const isRate = (n) => n >= 1 && n <= 1e8;
/* The rate typed in a field, `otherwise` when it is empty, or null after saying it is wrong. */
export function readRate(id, value, otherwise){
  if(!$(id).value.trim()) return otherwise;
  if(isRate(value)) return value;
  toast('Enter a valid rate', true);
  $(id).focus();
  return null;
}

const FIRST_YEAR = 1900, LAST_YEAR = 2100;
export const isYear = (year) => year >= FIRST_YEAR && year <= LAST_YEAR;
/* What is wrong with the date in a field, or ''. A half-typed date reads as blank, which must not pass for "today". */
export function dateProblem(field){
  if(field.validity.badInput) return 'Enter a full date';
  return field.value && !isYear(Number(field.value.split('-')[0])) ? 'Enter a year from 1900 to 2100' : '';
}
/* Whether the dates in these fields can be saved. Says what is wrong with the first that can't. */
export function datesAreFine(...ids){
  const wrong = ids.map($).find(dateProblem);
  if(!wrong) return true;
  toast(dateProblem(wrong), true);
  wrong.focus();
  return false;
}
