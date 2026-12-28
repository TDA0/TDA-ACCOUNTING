// The window that marks a bill paid: in USD, in LBP, or part in each.
import { showChosenBalance, watchChosenBalance } from '../../components/account-balance.js';
import { CHOOSE_ACCOUNT } from '../../components/choose-account.js';
import { closeModal, openModal } from '../../components/dialogs.js';
import { toast } from '../../components/toast.js';
import { amountLeft, paymentDifference } from '../../domain/bill-payment.js';
import { billDueDateForPeriod, payablePeriods, periodName } from '../../domain/bill-periods.js';
import { defaultAccountId } from '../../domain/link-entries.js';
import { onPress } from '../../services/add-record.js';
import { state } from '../../state.js';
import { escapeHtml, formatAmountValue, rawAmountNumber } from '../../utils/amount-input.js';
import { $, fmtByCurrency, todayISO } from '../../utils/format.js';
import { focusBill, payBill } from './bills.js';

const AMOUNT = { USD: 'pay-usd', LBP: 'pay-lbp' };
const ACCOUNT = { USD: 'pay-usd-account', LBP: 'pay-lbp-account' };
let bill = null;
let periods = []; // the periods offered, as { key, date }
let chosen = [];  // the currencies being paid in
let typed = {};   // amounts entered by hand; the other one follows what is left

const numberIn = (id) => rawAmountNumber($(id).value) || 0;
const rateNeeded = () => chosen.some(c => c !== bill.currency);
const rate = () => rateNeeded() ? numberIn('pay-rate') : state.currentExchangeRate;
const partsOf = (currencies) => currencies.map(currency => ({
  currency, amount: numberIn(AMOUNT[currency]), accountId: $(ACCOUNT[currency]).value || null,
})).filter(p => p.amount > 0);

function fillAmounts(){
  if(rate() > 0) chosen.filter(c => !typed[c]).forEach(currency => {
    const others = chosen.filter(c => c !== currency);
    // With both, nothing is suggested until one amount is known.
    const known = !others.length || others.some(c => typed[c]);
    const left = known ? amountLeft(bill, partsOf(others), currency, rate()) : 0;
    $(AMOUNT[currency]).value = left ? formatAmountValue(String(left)) : '';
  });
  showStatus();
}
function showStatus(){
  const parts = partsOf(chosen);
  const known = parts.length > 0 && rate() > 0;
  const difference = known ? paymentDifference(bill, parts, rate()) : 0;
  const covered = known ? Math.min(1, Math.max(0, 1 + difference / bill.amount)) : 0;
  $('pay-cover').style.width = `${covered * 100}%`;
  $('pay-cover').parentElement.classList.toggle('is-covered', known && difference >= 0);
  const amount = fmtByCurrency(Math.abs(difference), bill.currency);
  $('pay-bill-status').textContent = !known ? 'Enter one amount and the rest is worked out in the other currency.'
    : !difference ? 'This covers the whole bill.'
    : difference < 0 ? `This is ${amount} less than the bill.` : `This is ${amount} more than the bill.`;
}

function choose(currencies){
  // An amount entered by hand stays when the other currency joins in.
  if(currencies.length === 1) typed = {};
  chosen = currencies;
  document.querySelectorAll('#pay-bill-currencies button').forEach(b => {
    const on = b.dataset.pay === currencies.join(' ');
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on);
  });
  document.querySelectorAll('[data-pay-in]').forEach(row => { row.hidden = !currencies.includes(row.dataset.payIn); });
  $('pay-rate-field').hidden = !rateNeeded();
  fillAmounts();
}

function fillAccounts(currency){
  const list = state.accounts.filter(a => a.currency === currency);
  $(ACCOUNT[currency]).innerHTML = CHOOSE_ACCOUNT
    + list.map(a => `<option value="${escapeHtml(a.id)}" data-saved>${escapeHtml(a.name)}</option>`).join('');
  $(ACCOUNT[currency]).value = list.some(a => a.id === bill.accountId) ? bill.accountId : defaultAccountId(currency);
  showChosenBalance(ACCOUNT[currency]);
}

// The due date, or today when paying before it: the money has left by then.
const paymentDate = (due) => due && due < todayISO() ? due : todayISO();

/* `period` is the one to start with; without it, the first that is not paid yet. */
export function openPayBill(b, period){
  bill = { id: b.id, currency: b.currency === 'LBP' ? 'LBP' : 'USD', amount: Number(b.amount) || 0, accountId: b.accountId };
  periods = payablePeriods(b).filter(p => !(b.paidPeriods && b.paidPeriods[p.key]))
    .map(p => ({ key: p.key, date: paymentDate(billDueDateForPeriod(b, p.date)) }));
  if(!periods.length){ toast('Everything that can be paid ahead is already paid'); return; }
  $('pay-period').innerHTML = periods.map(p => `<option value="${p.key}">${periodName(p.key)}</option>`).join('');
  if(periods.some(p => p.key === period)) $('pay-period').value = period;
  typed = {};
  $('pay-bill-name').textContent = b.name;
  $('pay-bill-amount').textContent = fmtByCurrency(bill.amount, bill.currency);
  $('pay-rate').value = formatAmountValue(String(state.currentExchangeRate));
  ['USD', 'LBP'].forEach(fillAccounts);
  choose([bill.currency]);
  openModal('modal-pay-bill');
}

export function setupPayBill() {
  Object.values(ACCOUNT).forEach(watchChosenBalance);
  document.querySelectorAll('#pay-bill-currencies button').forEach(b => {
    b.addEventListener('click', ()=> choose(b.dataset.pay.split(' ')));
  });
  Object.entries(AMOUNT).forEach(([currency, id]) => {
    $(id).addEventListener('input', ()=>{ typed[currency] = true; fillAmounts(); });
  });
  $('pay-rate').addEventListener('input', fillAmounts);
  ['pay-usd', 'pay-lbp', 'pay-rate'].forEach(id => {
    $(id).addEventListener('keydown', (ev)=>{ if(ev.key === 'Enter'){ ev.preventDefault(); $('btn-pay-bill').click(); } });
  });
  $('modal-pay-bill-close').addEventListener('click', ()=> closeModal('modal-pay-bill'));
  onPress('btn-pay-bill', async ()=>{
    const parts = partsOf(chosen);
    if(!(rate() > 0)){ toast('Enter a valid rate', true); $('pay-rate').focus(); return; }
    if(!parts.length){ toast('Enter an amount greater than 0', true); $(AMOUNT[chosen[0]]).focus(); return; }
    const unknown = parts.find(p => !p.accountId);
    if(unknown){ toast('Choose an account', true); $(ACCOUNT[unknown.currency]).focus(); return; }
    $('btn-pay-bill').textContent = 'Saving…';
    const { key, date } = periods.find(p => p.key === $('pay-period').value);
    const paid = await payBill(bill.id, { period: key, date, parts, rate: rate() });
    $('btn-pay-bill').textContent = 'Mark paid';
    if(!paid) return; // it stays open with what was typed
    closeModal('modal-pay-bill');
    // The button that opened it was drawn anew with the list.
    if((document.activeElement === document.body || $('modal-pay-bill').contains(document.activeElement)) && $('panel-bills').classList.contains('active')) focusBill(bill.id);
  });
}
