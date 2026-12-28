// The transfer and currency exchange part of the entry form.
import { showChosenBalance, watchChosenBalance } from '../../components/account-balance.js';
import { CHOOSE_ACCOUNT } from '../../components/choose-account.js';
import { toast } from '../../components/toast.js';
import { resetForm } from './entry-form.js';
import { editedIndex } from '../../services/add-record.js';
import { addTransfer, updateTransfer } from '../../services/save-transfer.js';
import { withItsFee } from '../../domain/transfer-fee.js';
import { state } from '../../state.js';
import { notEnoughMoney } from '../../domain/enough-money.js';
import { addWaitingPayments } from '../recurring/recurring-form.js';
import { defaultAccountId } from '../../domain/link-entries.js';
import { exchangeRateText, transferFields } from '../../domain/transfer.js';
import { rawAmountNumber } from '../../utils/amount-input.js';
import { $, todayISO } from '../../utils/format.js';

// A transfer is its own entry type: it moves money from one personal
// account to another. It never touches EXPENSE_CATS/INCOME_CATS and is
// never counted as income or expense anywhere (computeStats only tallies
// 'expense'/'income'/'salary'), so it can't distort those statistics —
// it only ever affects the two accounts' balances (see
// computeAccountBalance) and shows up in the ledger for visibility.
// As on the "From" side, the account follows the currency until one is chosen
// by hand. chooseToAccount(null) goes back to that; '' means none chosen yet.
let autoAccount = true;
export function chooseToAccount(id){ autoAccount = id === null; populateToAccountSelect(id); }
function populateToAccountSelect(selectedId){
  const sel = $('f-to-account');
  if(!sel) return;
  if(autoAccount) selectedId = defaultAccountId($('f-to-currency').value);
  sel.innerHTML = CHOOSE_ACCOUNT;
  state.accounts.forEach(a=>{
    const opt = document.createElement('option');
    opt.value = a.id;
    opt.textContent = `${a.name} (${a.currency})`;
    opt.dataset.saved = '';
    sel.appendChild(opt);
  });
  sel.value = (selectedId && state.accounts.some(a=>a.id===selectedId)) ? selectedId : '';
  applyToAccountCurrencyLock();
  showChosenBalance('f-to-account');
}

/* For when the accounts may have changed: what is chosen and typed stays. */
export function refreshToAccounts(){
  if(state.currentType !== 'transfer') return;
  populateToAccountSelect($('f-to-account').value);
  updateTransferAmountFields();
}

// Mirrors applyAccountCurrencyLock, but for the "To" side of a transfer.
// Choosing a to-account locks the "To currency" select to that account's
// currency; until one is chosen the currency select stays free.
export function applyToAccountCurrencyLock(){
  const sel = $('f-to-account');
  const curSel = $('f-to-currency');
  if(!sel || !curSel) return;
  const acct = state.accounts.find(a=>a.id===sel.value);
  if(acct){
    curSel.value = acct.currency;
    curSel.disabled = !autoAccount;
  } else {
    curSel.disabled = false;
  }
}

// The "received amount" field only appears when the two accounts don't
// share a currency — same-currency transfers just move one amount.
// Shows the effective rate implied by what was actually sent vs. received,
// e.g. "≈ 89,750 LBP per $1" — computed fresh from the two typed amounts,
// never stored separately, so it can't drift from what's really entered.
// The currency on each side of a transfer/exchange comes from the linked
// account when one is chosen (locked, see applyAccountCurrencyLock /
// applyToAccountCurrencyLock above), and until then from the
// "From currency" / "To currency" selects.
function effectiveFromCurrency(){
  const fromAcct = state.accounts.find(a=>a.id===($('f-account')?$('f-account').value:''));
  return fromAcct ? fromAcct.currency : ($('f-currency') ? $('f-currency').value : 'USD');
}

function effectiveToCurrency(){
  const toAcct = state.accounts.find(a=>a.id===($('f-to-account')?$('f-to-account').value:''));
  return toAcct ? toAcct.currency : ($('f-to-currency') ? $('f-to-currency').value : 'LBP');
}

function updateExchangeRateReadout(){
  const hintRow = $('f-exchange-hint-row');
  const hintEl = $('f-exchange-hint');
  if(!hintRow || !hintEl) return;
  const fromCur = effectiveFromCurrency();
  const toCur = effectiveToCurrency();
  hintRow.style.display = '';
  if(fromCur === toCur){
    hintEl.textContent = 'Pick two different currencies above to record an exchange — or, for a same-currency transfer, pick two different accounts below.';
    return;
  }
  const sent = rawAmountNumber($('f-amount') ? $('f-amount').value : '');
  const received = rawAmountNumber($('f-to-amount') ? $('f-to-amount').value : '');
  hintEl.textContent = exchangeRateText(fromCur, sent, received)
    || 'Enter the amount you sent and the amount you actually received to see your effective exchange rate.';
}

export function updateTransferAmountFields(){
  const fromCur = effectiveFromCurrency();
  const toCur = effectiveToCurrency();
  if(fromCur !== toCur){
    $('f-to-amount-wrap').style.display = '';
  } else {
    $('f-to-amount-wrap').style.display = 'none';
    $('f-to-amount').value = '';
  }
  updateExchangeRateReadout();
}

export function applyTransferUI(){
  const isTransfer = state.currentType === 'transfer';
  $('f-to-currency-row').style.display = isTransfer ? '' : 'none';
  $('f-to-account-row').style.display = isTransfer ? '' : 'none';
  $('f-exchange-hint-row').style.display = isTransfer ? '' : 'none';
  $('f-fee-row').style.display = isTransfer ? '' : 'none';
  $('f-account-label-text').textContent = isTransfer ? 'From account' : 'Account';
  if($('f-currency-label-text')) $('f-currency-label-text').textContent = isTransfer ? 'From currency' : 'Currency';
  if(isTransfer){
    // Default "To currency" to whatever isn't picked as "From currency",
    // so a fresh transfer always opens as a ready-to-go currency exchange
    // rather than two identical currencies.
    if((autoAccount || !$('f-to-account').value) && $('f-to-currency').value === $('f-currency').value){
      $('f-to-currency').value = $('f-currency').value === 'USD' ? 'LBP' : 'USD';
    }
    populateToAccountSelect($('f-to-account').value);
    updateTransferAmountFields();
  }
}

// A transfer is saved as its own branch: it can have two accounts instead of
// one, is never assigned a spending/income category, and always carries
// type:'transfer' so computeStats and computeAccountBalance treat it correctly.
export async function saveTransfer(){
  const accountIn = (id) => state.accounts.find(a=>a.id===$(id).value);
  const { problem, fields } = transferFields(
    { account: accountIn('f-account'), amount: rawAmountNumber($('f-amount').value) },
    { account: accountIn('f-to-account'), amount: rawAmountNumber($('f-to-amount').value) });
  if(problem){
    toast(problem, true);
    return;
  }
  const payload = { date: $('f-date').value || todayISO(), ...fields, note: $('f-note').value.trim(), receipt: state.currentReceipt };

  const idx = editedIndex(state.entries, state.editingId);
  const fee = rawAmountNumber($('f-fee').value) || 0;
  const typedRate = rawAmountNumber($('f-rate').value), rate = typedRate > 0 ? typedRate : state.currentExchangeRate;
  const short = notEnoughMoney(fields, idx === -1 ? [] : withItsFee(state.entries[idx]), fee);
  if(short){ toast(short, true); return; }
  if(idx !== -1){
    const ok = await updateTransfer({...state.entries[idx], ...payload}, fee, rate);
    if(ok){ resetForm(true); await addWaitingPayments(); }
  } else {
    const ok = await addTransfer('entry', payload, fee, rate);
    if(ok){ resetForm(false); await addWaitingPayments(); }
  }
}

export function setupTransferFields() {
  watchChosenBalance('f-to-account');
  if($('f-account')) $('f-account').addEventListener('change', ()=>{ if(state.currentType === 'transfer') applyTransferUI(); });
  if($('f-to-account')) $('f-to-account').addEventListener('change', ()=>{ autoAccount = false; applyToAccountCurrencyLock(); if(state.currentType === 'transfer') updateTransferAmountFields(); });
  if($('f-currency')) $('f-currency').addEventListener('change', ()=>{ if(state.currentType === 'transfer') applyTransferUI(); });
  if($('f-to-currency')) $('f-to-currency').addEventListener('change', ()=>{ if(autoAccount) populateToAccountSelect(); if(state.currentType === 'transfer') updateTransferAmountFields(); });
  if($('f-amount')) $('f-amount').addEventListener('input', ()=>{ if(state.currentType === 'transfer') updateExchangeRateReadout(); });
  if($('f-to-amount')) $('f-to-amount').addEventListener('input', ()=>{ if(state.currentType === 'transfer') updateExchangeRateReadout(); });
}
