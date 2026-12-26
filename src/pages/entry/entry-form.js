import { state } from '../../state.js';
import { $, todayISO } from '../../utils/format.js';
import { entryRate, saveExchangeRateSetting } from '../../domain/exchange-rate.js';
import { formatAmountValue, rawAmountNumber } from '../../utils/amount-input.js';
import { toast } from '../../components/toast.js';
import { saveEntries } from '../../services/records.js';
import { renderReceiptField } from './receipts.js';

// ---------- add / edit entry form ----------
export function populateCategories(selectedCat){
  const sel = $('f-category');
  sel.innerHTML = '';
  if(state.currentType === 'salary' || state.currentType === 'transfer'){
    $('f-category-wrap').style.display = 'none';
    return;
  }
  $('f-category-wrap').style.display = '';
  const list = state.currentType === 'expense' ? state.EXPENSE_CATS : state.INCOME_CATS;
  list.forEach(c=>{
    const opt = document.createElement('option');
    opt.value = c; opt.textContent = c;
    sel.appendChild(opt);
  });
  if(selectedCat && list.includes(selectedCat)) sel.value = selectedCat;
}

// ---------- add-form: account picker ----------
// Selecting an account locks the currency field to that account's currency
// so an entry can never end up pointing at an account in a different
// currency than the amount it's stored in — that's what keeps
// computeAccountBalance() simple and always correct.
export function populateAccountsSelect(selectedId){
  const sel = $('f-account');
  if(!sel) return;
  sel.innerHTML = '<option value="">No account</option>';
  state.accounts.forEach(a=>{
    const opt = document.createElement('option');
    opt.value = a.id;
    opt.textContent = `${a.name} (${a.currency})`;
    sel.appendChild(opt);
  });
  sel.value = (selectedId && state.accounts.some(a=>a.id===selectedId)) ? selectedId : '';
  applyAccountCurrencyLock();
}
function applyAccountCurrencyLock(){
  const sel = $('f-account');
  const curSel = $('f-currency');
  if(!sel || !curSel) return;
  const acct = state.accounts.find(a=>a.id===sel.value);
  if(acct){
    curSel.value = acct.currency;
    curSel.disabled = true;
  } else {
    curSel.disabled = false;
  }
}

// ---------- add-form: transfer support ----------
// A transfer is its own entry type: it moves money from one personal
// account to another. It never touches EXPENSE_CATS/INCOME_CATS and is
// never counted as income or expense anywhere (computeStats only tallies
// 'expense'/'income'/'salary'), so it can't distort those statistics —
// it only ever affects the two accounts' balances (see
// computeAccountBalance) and shows up in the ledger for visibility.
function populateToAccountSelect(selectedId){
  const sel = $('f-to-account');
  if(!sel) return;
  sel.innerHTML = '<option value="">No account</option>';
  state.accounts.forEach(a=>{
    const opt = document.createElement('option');
    opt.value = a.id;
    opt.textContent = `${a.name} (${a.currency})`;
    sel.appendChild(opt);
  });
  sel.value = (selectedId && state.accounts.some(a=>a.id===selectedId)) ? selectedId : '';
  applyToAccountCurrencyLock();
}
// Mirrors applyAccountCurrencyLock, but for the "To" side of a transfer.
// Choosing a to-account locks the "To currency" select to that account's
// currency; leaving it on "No account" frees the currency select back up
// so an exchange can be logged by currency alone, with no account at all.
function applyToAccountCurrencyLock(){
  const sel = $('f-to-account');
  const curSel = $('f-to-currency');
  if(!sel || !curSel) return;
  const acct = state.accounts.find(a=>a.id===sel.value);
  if(acct){
    curSel.value = acct.currency;
    curSel.disabled = true;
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
function updateTransferAmountFields(){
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
function applyTransferUI(){
  const isTransfer = state.currentType === 'transfer';
  $('f-to-currency-row').style.display = isTransfer ? '' : 'none';
  $('f-to-account-row').style.display = isTransfer ? '' : 'none';
  $('f-exchange-hint-row').style.display = isTransfer ? '' : 'none';
  $('f-account-label-text').textContent = isTransfer ? 'From account (optional)' : 'Account (optional)';
  if($('f-currency-label-text')) $('f-currency-label-text').textContent = isTransfer ? 'From currency' : 'Currency';
  if(isTransfer){
    populateToAccountSelect($('f-to-account').value);
    // Default "To currency" to whatever isn't picked as "From currency",
    // so a fresh transfer always opens as a ready-to-go currency exchange
    // rather than two identical currencies.
    if(!$('f-to-account').value && $('f-to-currency').value === $('f-currency').value){
      $('f-to-currency').value = $('f-currency').value === 'USD' ? 'LBP' : 'USD';
    }
    updateTransferAmountFields();
  }
}

export function setType(type){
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
  $('add-form-title').textContent = '📝 New Entry';
  $('btn-add').textContent = '➕ Add Entry';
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
  populateAccountsSelect(keep('account') ? lastAccount : null);
  if(!keep('currency') && !$('f-account').value) $('f-currency').value = 'USD';

  // Transfer's "to account" / "to currency" / "received amount" fields
  // have no keep checkbox of their own — always start a fresh transfer
  // clean.
  $('f-to-account').value = '';
  $('f-to-amount').value = '';
  applyToAccountCurrencyLock();

  if(!keep('type')){
    setType('expense'); // also repopulates the category list fresh
  } else {
    populateCategories(keep('category') ? lastCategory : null);
    applyTransferUI();
  }
  $('f-amount').focus();
}

export function loadEntryIntoForm(entry){
  state.editingId = entry.id;
  $('add-form-title').textContent = '✏️ Edit Entry';
  $('btn-add').textContent = '💾 Update Entry';
  $('btn-cancel-edit').style.display = 'inline-block';
  $('f-date').value = entry.date;
  populateAccountsSelect(entry.accountId || null);
  $('f-currency').value = entry.currency;
  applyAccountCurrencyLock();
  $('f-amount').value = formatAmountValue(String(entry.amount));
  $('f-rate').value = formatAmountValue(String(entryRate(entry)));
  $('f-note').value = entry.note || '';
  state.currentReceipt = entry.receipt ? {...entry.receipt} : null;
  renderReceiptField();
  setType(entry.type);
  if(entry.type === 'transfer'){
    populateToAccountSelect(entry.toAccountId || null);
    if(!entry.toAccountId && entry.toCurrency) $('f-to-currency').value = entry.toCurrency;
    applyToAccountCurrencyLock();
    updateTransferAmountFields();
    if(entry.toCurrency && entry.toCurrency !== entry.currency && entry.toAmount != null){
      $('f-to-amount').value = formatAmountValue(String(entry.toAmount));
    }
  } else {
    populateCategories(entry.category);
  }
  document.querySelectorAll('.tab-btn').forEach(b=>b.classList.toggle('active', b.dataset.tab==='add'));
  document.querySelectorAll('.panel').forEach(p=>p.classList.toggle('active', p.id==='panel-add'));
  window.scrollTo({top:0, behavior:'smooth'});
}

// A transfer is saved as its own branch: it needs two accounts instead
// of one, is never assigned a spending/income category, and always
// carries type:'transfer' so computeStats and computeAccountBalance
// treat it correctly (see notes near populateToAccountSelect above and
// computeAccountBalance below).
// A transfer/exchange no longer requires accounts at all: currency is the
// primary way to describe it (effectiveFromCurrency/effectiveToCurrency
// above), and linking it to an account on either side is an optional
// second step only needed when you also want that account's balance to
// move. So this only ever rejects two cases: the same account picked on
// both sides, or neither a real account-to-account move nor an actual
// currency change (which would just be a no-op entry).
async function saveTransfer(){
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
    state.entries.push({
      id: Date.now().toString(36) + Math.random().toString(36).slice(2,7),
      ...payload
    });
    const ok = await saveEntries('Transfer saved');
    if(ok) resetForm(false);
  }
}

export function setupEntryForm() {
  if($('f-account')) $('f-account').addEventListener('change', applyAccountCurrencyLock);
  if($('f-account')) $('f-account').addEventListener('change', ()=>{ if(state.currentType === 'transfer') updateTransferAmountFields(); });
  if($('f-to-account')) $('f-to-account').addEventListener('change', ()=>{ applyToAccountCurrencyLock(); if(state.currentType === 'transfer') updateTransferAmountFields(); });
  if($('f-currency')) $('f-currency').addEventListener('change', ()=>{ if(state.currentType === 'transfer') updateTransferAmountFields(); });
  if($('f-to-currency')) $('f-to-currency').addEventListener('change', ()=>{ if(state.currentType === 'transfer') updateTransferAmountFields(); });
  if($('f-amount')) $('f-amount').addEventListener('input', ()=>{ if(state.currentType === 'transfer') updateExchangeRateReadout(); });
  if($('f-to-amount')) $('f-to-amount').addEventListener('input', ()=>{ if(state.currentType === 'transfer') updateExchangeRateReadout(); });

  document.querySelectorAll('.type-toggle button').forEach(btn=>{
    btn.addEventListener('click', ()=> setType(btn.dataset.type));
  });

  $('btn-cancel-edit').addEventListener('click', ()=> resetForm(true));
  $('btn-clear-form').addEventListener('click', ()=>{
    resetForm(true);
    toast('Form cleared');
  });

  $('f-amount').addEventListener('keydown', (ev)=>{ if(ev.key === 'Enter'){ ev.preventDefault(); $('btn-add').click(); } });

  $('btn-add').addEventListener('click', async ()=>{
    if(state.currentType === 'transfer'){
      await saveTransfer();
      return;
    }
    const date = $('f-date').value || todayISO();
    const currency = $('f-currency').value;
    const amount = rawAmountNumber($('f-amount').value);
    const category = state.currentType === 'salary' ? 'Salary' : ($('f-category').value || 'Other');
    const note = $('f-note').value.trim();
    const accountId = $('f-account') && $('f-account').value ? $('f-account').value : null;
    // The rate typed into the form is frozen onto this specific entry —
    // it's what makes historical transactions immune to today's rate
    // changing later. A missing/invalid value falls back to whatever the
    // current default rate is, so an entry is never saved without one.
    let rate = rawAmountNumber($('f-rate').value);
    if(!rate || rate <= 0) rate = state.currentExchangeRate;

    if(!amount || amount <= 0){
      toast('Enter an amount greater than 0', true);
      return;
    }

    if(state.editingId){
      const idx = state.entries.findIndex(e => e.id === state.editingId);
      if(idx !== -1){
        state.entries[idx] = {...state.entries[idx], date, type:state.currentType, currency, amount, category, note, accountId, rate, receipt: state.currentReceipt};
      }
      const ok = await saveEntries('Entry updated');
      // An edit only changes this entry's own rate, never the default for
      // new ones: correcting a 2019 entry must not bring back a 2019 rate.
      if(ok) resetForm(true);
    } else {
      state.entries.push({
        id: Date.now().toString(36) + Math.random().toString(36).slice(2,7),
        date, type: state.currentType, currency, amount, category, note, accountId, rate, receipt: state.currentReceipt
      });
      const ok = await saveEntries('Entry saved');
      if(ok){
        state.currentExchangeRate = rate;
        saveExchangeRateSetting();
        resetForm(false);
      }
    }
  });
}
