import { nudge, scrollStyle } from '../../components/motion.js';
import { listenToButtons } from '../../components/choice-buttons.js';
import { fillCategories } from '../../components/category-options.js';
import { CHOOSE_ACCOUNT } from '../../components/choose-account.js';
import { showPage } from '../../layout/navigation.js';
import { ENTRIES_KEY, state } from '../../state.js';
import { $, setButtonText, todayISO } from '../../utils/format.js';
import { notEnoughMoney } from '../../domain/enough-money.js';
import { addWaitingPayments } from '../recurring/recurring-form.js';
import { feeOf, ownId, withFee, withItsFee } from '../../domain/transfer-fee.js';
import { defaultAccountId } from '../../domain/link-entries.js';
import { entryRate, saveExchangeRateSetting } from '../../domain/exchange-rate.js';
import { formatAmountValue, rawAmountNumber } from '../../utils/amount-input.js';
import { datesAreFine, readRate } from '../../utils/input-limits.js';
import { toast } from '../../components/toast.js';
import { addRecord, editedIndex, forgetUnsaved, newId, onPress } from '../../services/add-record.js';
import { saveEntries } from '../../services/records.js';
import { setupEntrySummary, showEntry, tearOffTicket } from './entry-summary.js';
import { receiptReady, renderReceiptField } from './receipts.js';
import { applyTransferUI, chooseToAccount, saveTransfer, updateTransferAmountFields } from './transfer-fields.js';

// ---------- add / edit entry form ----------
export function populateCategories(selectedCat){
  const sel = $('f-category');
  if(state.currentType === 'salary' || state.currentType === 'transfer'){
    sel.innerHTML = '';
    $('f-category-wrap').style.display = 'none';
    showEntry();
    return;
  }
  $('f-category-wrap').style.display = '';
  const list = state.currentType === 'expense' ? state.EXPENSE_CATS : state.INCOME_CATS;
  const edited = state.entries.find(e => e.id === state.editingId && e.type === state.currentType);
  fillCategories(sel, list, { chosen: selectedCat, kept: edited?.category });
  showEntry();
}

// ---------- add-form: account picker ----------
// The account and the currency always agree, so an entry can never end up
// pointing at an account in a different currency than the amount it's stored
// in — that's what keeps computeAccountBalance() simple and always correct.
// Choosing an account brings its currency along, and choosing a currency brings
// the cash account in it. A new entry starts with that cash account as well.
let autoAccount = true;
export function chooseAccount(id){ autoAccount = false; populateAccountsSelect(id); }
export function populateAccountsSelect(selectedId){
  const sel = $('f-account');
  if(!sel) return;
  if(autoAccount) selectedId = defaultAccountId($('f-currency').value);
  sel.innerHTML = CHOOSE_ACCOUNT;
  state.accounts.forEach(a=>{
    const opt = document.createElement('option');
    opt.value = a.id;
    opt.textContent = `${a.name} (${a.currency})`;
    opt.dataset.saved = '';
    sel.appendChild(opt);
  });
  sel.value = (selectedId && state.accounts.some(a=>a.id===selectedId)) ? selectedId : '';
  takeAccountCurrency();
  showEntry();
}
function takeAccountCurrency(){
  const acct = state.accounts.find(a=>a.id===$('f-account').value);
  if(acct) $('f-currency').value = acct.currency;
}

function setType(type){
  state.currentType = type;
  document.querySelectorAll('.type-toggle button').forEach(b=>b.classList.toggle('on', b.dataset.type === type));
  populateCategories();
  applyTransferUI();
}

// Each field has its own "keep" checkbox in the UI. After a successful
// Add, only the fields whose checkbox is OFF get cleared — this is what
// makes back-to-back entry fast when you're logging a batch of similar
// transactions. Cancel-edit and the explicit Clear button ignore the
// checkboxes and always do a full reset.
export function resetForm(forceFullReset){
  const keep = (key) => !forceFullReset && $('keep-'+key) && $('keep-'+key).checked;
  const lastCategory = $('f-category') ? $('f-category').value : null;
  const lastAccount = $('f-account') ? $('f-account').value : null;

  state.editingId = null;
  forgetUnsaved('entry');
  $('add-form-title').textContent = 'New entry';
  setButtonText($('btn-add'), 'Add entry');
  $('btn-cancel-edit').style.display = 'none';
  // A receipt belongs to one specific transaction, so — like the transfer
  // fields above — it never carries over via a "keep" checkbox; every
  // fresh entry starts with none attached.
  state.currentReceipt = null;
  renderReceiptField();

  if(!keep('amount')) $('f-amount').value = '';
  if(!keep('note')) $('f-note').value = '';
  if(!keep('date')) $('f-date').value = todayISO();
  if(!keep('rate')) $('f-rate').value = formatAmountValue(String(state.currentExchangeRate));
  if(keep('account')){
    chooseAccount(lastAccount);
    if(!keep('currency') && !$('f-account').value) $('f-currency').value = 'USD';
  } else {
    autoAccount = true;
    if(!keep('currency')) $('f-currency').value = 'USD';
    populateAccountsSelect();
  }

  // Transfer's "to account" / "to currency" / "received amount" fields
  // have no keep checkbox of their own — always start a fresh transfer
  // clean.
  $('f-to-amount').value = '';
  $('f-fee').value = '';
  chooseToAccount(null);

  if(!keep('type')){
    setType('expense'); // also repopulates the category list fresh
  } else {
    populateCategories(keep('category') ? lastCategory : null);
    applyTransferUI();
  }
  showEntry();
  $('f-amount').focus();
}

export function loadEntryIntoForm(entry){
  state.editingId = entry.id;
  $('add-form-title').textContent = 'Edit entry';
  setButtonText($('btn-add'), 'Update entry');
  $('btn-cancel-edit').style.display = 'inline-block';
  $('f-date').value = entry.date;
  chooseAccount(entry.accountId || null);
  chooseToAccount('');
  $('f-currency').value = entry.currency;
  takeAccountCurrency();
  $('f-amount').value = formatAmountValue(String(entry.amount));
  // A transfer has no rate of its own: the one in the form is kept with its fee.
  const fee = feeOf(entry);
  const rate = entry.type !== 'transfer' ? entryRate(entry) : fee ? entryRate(fee) : state.currentExchangeRate;
  $('f-rate').value = formatAmountValue(String(rate));
  $('f-note').value = entry.note || '';
  state.currentReceipt = entry.receipt ? {...entry.receipt} : null;
  renderReceiptField();
  setType(entry.type);
  $('f-fee').value = fee ? formatAmountValue(String(fee.amount)) : '';
  if(entry.type === 'transfer'){
    chooseToAccount(entry.toAccountId || '');
    if(!$('f-to-account').value && entry.toCurrency) $('f-to-currency').value = entry.toCurrency;
    updateTransferAmountFields();
    if(entry.toCurrency && entry.toCurrency !== entry.currency && entry.toAmount != null){
      $('f-to-amount').value = formatAmountValue(String(entry.toAmount));
    }
  } else {
    populateCategories(entry.category);
  }
  showEntry();
  showPage('add');
  window.scrollTo({top:0, behavior:scrollStyle()});
}

/* What was typed is saved: an empty form, and the recurring payments it made possible. */
export async function startOver(forceFullReset){
  tearOffTicket();
  resetForm(forceFullReset);
  await addWaitingPayments();
  showEntry();
}
/* Leads to the field that still needs an answer. */
export function askFor(id){
  $(id).focus();
  nudge($(id).parentElement);
}

export function setupEntryForm() {
  ['f-currency', 'f-account', 'f-category'].forEach(listenToButtons);
  $('f-account').addEventListener('change', ()=>{ autoAccount = false; takeAccountCurrency(); });
  $('f-currency').addEventListener('change', ()=>{
    // The account that is chosen stays when it holds this currency already.
    if(state.accounts.find(a=>a.id===$('f-account').value)?.currency === $('f-currency').value) return;
    autoAccount = true;
    populateAccountsSelect();
  });

  document.querySelectorAll('.type-toggle button').forEach(btn=>{
    btn.addEventListener('click', ()=>{ if(btn.dataset.type !== state.currentType) setType(btn.dataset.type); });
  });

  $('btn-cancel-edit').addEventListener('click', ()=> resetForm(true));
  $('btn-clear-form').addEventListener('click', ()=>{
    resetForm(true);
    toast('Form cleared');
  });

  $('f-amount').addEventListener('keydown', (ev)=>{ if(ev.key === 'Enter'){ ev.preventDefault(); $('btn-add').click(); } });

  onPress('btn-add', async ()=>{
    if(!await receiptReady() || !datesAreFine('f-date')) return;
    if(state.currentType === 'transfer'){
      await saveTransfer();
      return;
    }
    const date = $('f-date').value || todayISO();
    const currency = $('f-currency').value;
    const amount = rawAmountNumber($('f-amount').value);
    const category = state.currentType === 'salary' ? 'Salary' : ($('f-category').value || 'Other');
    const note = $('f-note').value.trim();
    const accountId = $('f-account').value;
    // The rate typed into the form is frozen onto this specific entry —
    // it's what makes historical transactions immune to today's rate
    // changing later. An empty field falls back to whatever the
    // current default rate is, so an entry is never saved without one.
    const rate = readRate('f-rate', rawAmountNumber($('f-rate').value), state.currentExchangeRate);
    if(rate === null) return;

    if(!amount || amount <= 0){
      toast('Enter an amount greater than 0', true);
      askFor('f-amount');
      return;
    }
    if(!accountId){
      toast('Choose an account', true);
      nudge($('f-account-choices'));
      return;
    }

    const idx = editedIndex(state.entries, state.editingId);
    const problem = notEnoughMoney({ type: state.currentType, amount, accountId }, idx === -1 ? [] : withItsFee(state.entries[idx]));
    if(problem){ toast(problem, true); nudge($('f-account-after')); return; }
    if(idx !== -1){
      state.entries = withFee(state.entries, state.entries[idx], 0); // only a transfer has a fee
      const at = state.entries.findIndex(e => e.id === state.editingId);
      state.entries[at] = {...state.entries[at], id: ownId(state.entries[at], state.currentType, newId), date, type:state.currentType, currency, amount, category, note, accountId, rate, receipt: state.currentReceipt};
      // Nor does anything else have a second side.
      ['toAccountId', 'toCurrency', 'toAmount'].forEach(field => delete state.entries[at][field]);
      const ok = await saveEntries('Entry updated');
      // An edit only changes this entry's own rate, never the default for
      // new ones: correcting a 2019 entry must not bring back a 2019 rate.
      if(ok) await startOver(true);
    } else {
      const ok = await addRecord('entry', ENTRIES_KEY, v => v, {
        date, type: state.currentType, currency, amount, category, note, accountId, rate, receipt: state.currentReceipt
      }, ()=> saveEntries('Entry saved'));
      if(ok){
        state.currentExchangeRate = rate;
        saveExchangeRateSetting();
        await startOver(false);
      }
    }
  });
  setupEntrySummary();
}
