// The transfer and currency exchange part of the entry form.
import { CHOOSE_ACCOUNT } from '../../components/choose-account.js';
import { listenToButtons } from '../../components/choice-buttons.js';
import { play } from '../../components/motion.js';
import { toast } from '../../components/toast.js';
import { askFor, chooseAccount, startOver } from './entry-form.js';
import { showEntry } from './entry-summary.js';
import { editedIndex } from '../../services/add-record.js';
import { addTransfer, updateTransfer } from '../../services/save-transfer.js';
import { withItsFee } from '../../domain/transfer-fee.js';
import { state } from '../../state.js';
import { notEnoughMoney } from '../../domain/enough-money.js';
import { defaultAccountId } from '../../domain/link-entries.js';
import { exchangeRateText, transferFields } from '../../domain/transfer.js';
import { otherCurrency } from '../../domain/entry-amounts.js';
import { rawAmountNumber } from '../../utils/amount-input.js';
import { readRate } from '../../utils/input-limits.js';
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
  takeToAccountCurrency();
  showEntry();
}

/* For when the accounts may have changed: what is chosen and typed stays. */
export function refreshToAccounts(){
  if(state.currentType !== 'transfer') return;
  populateToAccountSelect($('f-to-account').value);
  updateTransferAmountFields();
}

// The "To" side of a transfer takes the currency of its account too.
function takeToAccountCurrency(){
  const acct = state.accounts.find(a=>a.id===$('f-to-account').value);
  if(acct) $('f-to-currency').value = acct.currency;
}

// The "received amount" field only appears when the two accounts don't
// share a currency — same-currency transfers just move one amount.
// Shows the effective rate implied by what was actually sent vs. received,
// e.g. "≈ 89,750 LBP per $1" — computed fresh from the two typed amounts,
// never stored separately, so it can't drift from what's really entered.
function updateExchangeRateReadout(){
  const hintEl = $('f-exchange-hint');
  const fromCur = $('f-currency').value;
  const toCur = $('f-to-currency').value;
  if(fromCur === toCur){
    hintEl.textContent = 'Pick two different currencies above to record an exchange — or, for a same-currency transfer, pick two different accounts below.';
    return;
  }
  const sent = rawAmountNumber($('f-amount').value);
  const received = rawAmountNumber($('f-to-amount').value);
  hintEl.textContent = exchangeRateText(fromCur, sent, received)
    || 'Enter the amount you sent and the amount you actually received to see your effective exchange rate.';
}

export function updateTransferAmountFields(){
  if($('f-currency').value !== $('f-to-currency').value){
    $('f-to-amount-wrap').style.display = '';
  } else {
    $('f-to-amount-wrap').style.display = 'none';
    $('f-to-amount').value = '';
  }
  updateExchangeRateReadout();
  showEntry();
}

export function applyTransferUI(){
  const isTransfer = state.currentType === 'transfer';
  for(const id of ['f-to-currency-row', 'f-to-account-row', 'f-fee-row']) $(id).style.display = isTransfer ? '' : 'none';
  $('f-amount-label-text').textContent = isTransfer ? 'You send' : 'Amount';
  $('f-account-label-text').textContent = isTransfer ? 'From account' : 'Account';
  if(isTransfer){
    // Default "To currency" to whatever isn't picked as "From currency",
    // so a fresh transfer always opens as a ready-to-go currency exchange
    // rather than two identical currencies.
    if((autoAccount || !$('f-to-account').value) && $('f-to-currency').value === $('f-currency').value){
      $('f-to-currency').value = otherCurrency($('f-currency').value);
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
    const empty = ['f-amount', 'f-to-amount'].find(id => $(id).offsetParent && !(rawAmountNumber($(id).value) > 0));
    if(empty) askFor(empty);
    return;
  }
  const payload = { date: $('f-date').value || todayISO(), ...fields, note: $('f-note').value.trim(), receipt: state.currentReceipt };

  const idx = editedIndex(state.entries, state.editingId);
  const fee = rawAmountNumber($('f-fee').value) || 0;
  const rate = readRate('f-rate', rawAmountNumber($('f-rate').value), state.currentExchangeRate);
  if(rate === null) return;
  const short = notEnoughMoney(fields, idx === -1 ? [] : withItsFee(state.entries[idx]), fee);
  if(short){ toast(short, true); return; }
  if(idx !== -1){
    const ok = await updateTransfer({...state.entries[idx], ...payload}, fee, rate);
    if(ok) await startOver(true);
  } else {
    const ok = await addTransfer('entry', payload, fee, rate);
    if(ok) await startOver(false);
  }
}

// Turns the transfer around: what came in goes out, and the other way.
function swapSides(){
  const [from, to, sent, received] = ['f-account', 'f-to-account', 'f-amount', 'f-to-amount'].map(id => $(id).value);
  const [currency, toCurrency] = [$('f-currency').value, $('f-to-currency').value];
  $('f-currency').value = toCurrency;
  $('f-to-currency').value = currency;
  chooseAccount(to);
  chooseToAccount(from === defaultAccountId(currency) ? null : from);
  if(currency !== toCurrency) [$('f-amount').value, $('f-to-amount').value] = [received, sent];
  updateTransferAmountFields();
}

export function setupTransferFields() {
  ['f-to-currency', 'f-to-account'].forEach(listenToButtons);
  const inTransfer = (action) => ()=>{ if(state.currentType === 'transfer') action(); };
  for(const id of ['f-account', 'f-currency']) $(id).addEventListener('change', inTransfer(applyTransferUI));
  $('f-to-account').addEventListener('change', ()=>{ autoAccount = false; takeToAccountCurrency(); updateTransferAmountFields(); });
  $('f-to-currency').addEventListener('change', ()=>{
    // As on the "From" side, the chosen account stays when it holds this currency already.
    if(state.accounts.find(a=>a.id===$('f-to-account').value)?.currency !== $('f-to-currency').value) chooseToAccount(null);
    updateTransferAmountFields();
  });
  for(const id of ['f-amount', 'f-to-amount']) $(id).addEventListener('input', inTransfer(updateExchangeRateReadout));
  $('btn-swap-sides').addEventListener('click', ()=>{
    swapSides();
    play($('btn-swap-sides').firstElementChild, [{ rotate: '-180deg' }, {}], { duration: 420 });
    for(const id of ['f-amount', 'f-to-amount']) play($(id).parentElement, [{ opacity: 0, translate: `0 ${id === 'f-amount' ? 24 : -24}px` }, {}]);
  });
}
