// The transfer and currency exchange part of the entry form.
import { toast } from '../../components/toast.js';
import { resetForm } from './entry-form.js';
import { addRecord } from '../../services/add-record.js';
import { saveEntries } from '../../services/records.js';
import { ENTRIES_KEY, state } from '../../state.js';
import { defaultAccountId } from '../../domain/link-entries.js';
import { rawAmountNumber } from '../../utils/amount-input.js';
import { $, todayISO } from '../../utils/format.js';

// A transfer is its own entry type: it moves money from one personal
// account to another. It never touches EXPENSE_CATS/INCOME_CATS and is
// never counted as income or expense anywhere (computeStats only tallies
// 'expense'/'income'/'salary'), so it can't distort those statistics —
// it only ever affects the two accounts' balances (see
// computeAccountBalance) and shows up in the ledger for visibility.
// As on the "From" side, the account follows the currency until one is chosen
// by hand. chooseToAccount(null) goes back to that; '' means no account.
let autoAccount = true;
export function chooseToAccount(id){ autoAccount = id === null; populateToAccountSelect(id); }
function populateToAccountSelect(selectedId){
  const sel = $('f-to-account');
  if(!sel) return;
  if(autoAccount) selectedId = defaultAccountId($('f-to-currency').value);
  sel.innerHTML = '<option value="">No account</option>';
  state.accounts.forEach(a=>{
    const opt = document.createElement('option');
    opt.value = a.id;
    opt.textContent = `${a.name} (${a.currency})`;
    opt.dataset.saved = '';
    sel.appendChild(opt);
  });
  sel.value = (selectedId && state.accounts.some(a=>a.id===selectedId)) ? selectedId : '';
  applyToAccountCurrencyLock();
}

// Mirrors applyAccountCurrencyLock, but for the "To" side of a transfer.
// Choosing a to-account locks the "To currency" select to that account's
// currency; leaving it on "No account" frees the currency select back up
// so an exchange can be logged by currency alone, with no account at all.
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
// applyToAccountCurrencyLock above), and otherwise straight from the
// "From currency" / "To currency" selects — accounts are optional, so an
// exchange can always be described by currency alone.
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
  if(sent > 0 && received > 0){
    const usdAmt = fromCur === 'USD' ? sent : received;
    const lbpAmt = fromCur === 'USD' ? received : sent;
    const rate = lbpAmt / usdAmt;
    hintEl.textContent = '≈ ' + Math.round(rate).toLocaleString('en-US') + ' LBP per $1 on this exchange';
  } else {
    hintEl.textContent = 'Enter the amount you sent and the amount you actually received to see your effective exchange rate. Linking accounts below is optional.';
  }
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
  $('f-account-label-text').textContent = isTransfer ? 'From account (optional)' : 'Account (optional)';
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

// A transfer is saved as its own branch: it needs two accounts instead
// of one, is never assigned a spending/income category, and always
// carries type:'transfer' so computeStats and computeAccountBalance
// treat it correctly (see notes near populateToAccountSelect above and
// computeAccountBalance in domain/balances.js).
// A transfer/exchange no longer requires accounts at all: currency is the
// primary way to describe it (effectiveFromCurrency/effectiveToCurrency
// above), and linking it to an account on either side is an optional
// second step only needed when you also want that account's balance to
// move. So this only ever rejects two cases: the same account picked on
// both sides, or neither a real account-to-account move nor an actual
// currency change (which would just be a no-op entry).
export async function saveTransfer(){
  const date = $('f-date').value || todayISO();
  const fromId = $('f-account') && $('f-account').value ? $('f-account').value : '';
  const toId = $('f-to-account') && $('f-to-account').value ? $('f-to-account').value : '';
  const fromAcct = state.accounts.find(a=>a.id===fromId);
  const toAcct = state.accounts.find(a=>a.id===toId);
  const note = $('f-note').value.trim();

  if(fromId && toId && fromId === toId){
    toast('Pick two different accounts', true);
    return;
  }
  const currency = fromAcct ? fromAcct.currency : $('f-currency').value;
  const toCurrency = toAcct ? toAcct.currency : $('f-to-currency').value;
  const isAccountTransfer = !!(fromId && toId);
  const isCurrencyExchange = currency !== toCurrency;
  if(!isAccountTransfer && !isCurrencyExchange){
    toast('Pick two different currencies to exchange, or two different accounts to transfer between', true);
    return;
  }
  const amount = rawAmountNumber($('f-amount').value);
  if(!amount || amount <= 0){
    toast('Enter an amount greater than 0', true);
    return;
  }
  let toAmount = amount;
  if(isCurrencyExchange){
    toAmount = rawAmountNumber($('f-to-amount').value);
    if(!toAmount || toAmount <= 0){
      toast('Enter the received amount in the destination currency', true);
      return;
    }
  }

  const payload = {
    date, type:'transfer',
    accountId: fromId || null, toAccountId: toId || null,
    currency, amount,
    toCurrency, toAmount,
    category: 'Transfer', note, receipt: state.currentReceipt
  };

  if(state.editingId){
    const idx = state.entries.findIndex(e => e.id === state.editingId);
    if(idx !== -1) state.entries[idx] = {...state.entries[idx], ...payload};
    const ok = await saveEntries('Transfer updated');
    if(ok) resetForm(true);
  } else {
    const ok = await addRecord('entry', ENTRIES_KEY, v => v, payload, ()=> saveEntries('Transfer saved'));
    if(ok) resetForm(false);
  }
}

export function setupTransferFields() {
  if($('f-account')) $('f-account').addEventListener('change', ()=>{ if(state.currentType === 'transfer') updateTransferAmountFields(); });
  if($('f-to-account')) $('f-to-account').addEventListener('change', ()=>{ autoAccount = false; applyToAccountCurrencyLock(); if(state.currentType === 'transfer') updateTransferAmountFields(); });
  if($('f-currency')) $('f-currency').addEventListener('change', ()=>{ if(state.currentType === 'transfer') applyTransferUI(); });
  if($('f-to-currency')) $('f-to-currency').addEventListener('change', ()=>{ if(autoAccount) populateToAccountSelect(); if(state.currentType === 'transfer') updateTransferAmountFields(); });
  if($('f-amount')) $('f-amount').addEventListener('input', ()=>{ if(state.currentType === 'transfer') updateExchangeRateReadout(); });
  if($('f-to-amount')) $('f-to-amount').addEventListener('input', ()=>{ if(state.currentType === 'transfer') updateExchangeRateReadout(); });
}
