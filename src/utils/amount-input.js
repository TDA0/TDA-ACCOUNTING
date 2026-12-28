import { $ } from './format.js';

// ---------- comma-formatted amount inputs ----------
// These fields are type="text" (not type="number") specifically so we can
// show thousands separators as the person types, e.g. "1,234,234.00".
// formatAmountValue() is the live mask; rawAmountNumber() strips the
// commas back out whenever we need the actual number to save.
// allowNegative keeps a leading minus sign. Only opening balances use it
// (an overdrawn account or a credit card can start below zero); every
// other amount stays unsigned.
export function formatAmountValue(raw, allowNegative){
  if(raw === undefined || raw === null) return '';
  const sign = allowNegative && /^\s*[-\u2212]/.test(String(raw)) ? '-' : '';
  let cleaned = String(raw).replace(/[^0-9.]/g, '');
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
  return cleaned === '' ? NaN : parseFloat(cleaned);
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
  if($('footer-year')) $('footer-year').textContent = new Date().getFullYear();
}
