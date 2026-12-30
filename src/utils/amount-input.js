import { $ } from './format.js';
import { keepAmountInReach, rememberAmount } from './input-limits.js';

// ---------- comma-formatted amount inputs ----------
// These fields are type="text" (not type="number") specifically so we can
// show thousands separators as the person types, e.g. "1,234,234.00".
// formatAmountValue() is the live mask; rawAmountNumber() strips the
// commas back out whenever we need the actual number to save.
// allowNegative keeps a leading minus sign. Only opening balances use it
// (an overdrawn account or a credit card can start below zero); every
// other amount stays unsigned.
// Arabic keyboards type their own digits and decimal mark.
const withPlainDigits = (raw) => String(raw)
  .replace(/[\u0660-\u0669\u06F0-\u06F9]/g, digit => digit.charCodeAt(0) & 15)
  .replace(/\u066B/g, '.');

export function formatAmountValue(raw, allowNegative){
  if(raw === undefined || raw === null) return '';
  const sign = allowNegative && /^\s*[-\u2212]/.test(String(raw)) ? '-' : '';
  let cleaned = withPlainDigits(raw).replace(/[^0-9.]/g, '');
  const firstDot = cleaned.indexOf('.');
  if(firstDot !== -1){
    cleaned = cleaned.slice(0, firstDot+1) + cleaned.slice(firstDot+1).replace(/\./g, '');
  }
  let [intPart, decPart] = cleaned.split('.');
  intPart = (intPart || '').replace(/^0+(?=\d)/, '');
  const withCommas = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return sign + (decPart !== undefined ? withCommas + '.' + decPart : withCommas);
}
export function rawAmountNumber(formatted){
  const cleaned = (formatted || '').replace(/,/g, '');
  const amount = parseFloat(cleaned);
  return Number.isFinite(amount) ? amount : NaN; // hundreds of digits would be saved as nothing
}
// Where a comma is the decimal mark, the number keypad may offer no point at all,
// so "12,5" has to mean 12.5 there and not 125. An iPhone keypad shows only the
// mark of the phone's region, whatever its language.
const commaIsDecimal = (el) => document.documentElement.lang === 'fr' || (el.inputMode === 'decimal' && /iPhone/.test(navigator.userAgent))
  || new Intl.NumberFormat(navigator.language).format(1.5)[1] === ',';

// The balances have a full keyboard, because only that one has a minus sign.
const AMOUNT_FIELDS = '[type="text"][inputmode="decimal"], #acct-new-balance, .acct-edit-balance, .acct-edit-now';

function commaToPoint(ev){
  const el = ev.target;
  if(!el.matches?.(AMOUNT_FIELDS) || !ev.inputType?.startsWith('insert') || ev.inputType === 'insertFromPaste') return;
  const caret = el.selectionStart;
  if(!caret || el.value[caret - 1] !== ',' || !commaIsDecimal(el)) return;
  el.value = el.value.slice(0, caret - 1) + '.' + el.value.slice(caret);
  el.setSelectionRange(caret, caret);
}

export function attachAmountFormatter(id, allowNegative){
  const el = $(id);
  el.addEventListener('input', ()=>{
    const cursorFromEnd = el.value.length - (el.selectionStart ?? el.value.length);
    el.value = formatAmountValue(el.value, allowNegative);
    const pos = Math.max(0, el.value.length - cursorFromEnd);
    if(el.setSelectionRange) el.setSelectionRange(pos, pos);
  });
}
export const escapeHtml = (s) => String(s||'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Saved data can hold anything, so it goes through one of these before it is
// put into HTML: escapeHtml for text and attributes, safeDataUrl for photos
// and receipts (embedded files only, never a link or script), safeColor for
// colours used in a style attribute.
export const safeDataUrl = (u) => /^data:/i.test(String(u||'')) ? String(u) : '';
export const safeColor = (c) => /^#[0-9a-f]{3,8}$/i.test(String(c||'')) ? String(c) : '#7a7358';

export function setupAmountInput() {
  const inAmount = (action) => (ev) => { if(ev.target.matches?.(AMOUNT_FIELDS)) action(ev.target); };
  document.addEventListener('focusin', inAmount(rememberAmount));
  document.addEventListener('beforeinput', inAmount(rememberAmount), true);
  document.addEventListener('input', commaToPoint, true); // before the field's own mask removes it
  document.addEventListener('input', inAmount(keepAmountInReach), true);
  attachAmountFormatter('f-amount');
  attachAmountFormatter('f-rate');
  attachAmountFormatter('admin-e-amount');
  attachAmountFormatter('admin-e-rate');
  attachAmountFormatter('list-amount-min');
  attachAmountFormatter('list-amount-max');
  attachAmountFormatter('acct-new-balance', true);
  attachAmountFormatter('rec-amount');
  attachAmountFormatter('bill-amount');
  attachAmountFormatter('pay-usd');
  attachAmountFormatter('pay-lbp');
  attachAmountFormatter('pay-rate');
  attachAmountFormatter('qa-amount');
  attachAmountFormatter('qa-to-amount');
  attachAmountFormatter('f-to-amount');
  attachAmountFormatter('qa-fee');
  attachAmountFormatter('f-fee');
  attachAmountFormatter('default-rate-input');
}
