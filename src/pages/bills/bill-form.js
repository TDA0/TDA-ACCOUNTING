// The form that adds or edits a bill.
import { showChosenBalance, watchChosenBalance } from '../../components/account-balance.js';
import { fillCategories } from '../../components/category-options.js';
import { showPartWith } from '../../components/show-hide.js';
import { toast } from '../../components/toast.js';
import { jumpToForm, showPage } from '../../layout/navigation.js';
import { renderBills } from './bills.js';
import { renderOverviewBills } from '../overview/bills-card.js';
import { renderReminders } from '../overview/reminders.js';
import { addRecord, editedIndex, forgetUnsaved, onPress } from '../../services/add-record.js';
import { saveBills } from '../../services/records.js';
import { BILLS_KEY, state } from '../../state.js';
import { escapeHtml, formatAmountValue, rawAmountNumber } from '../../utils/amount-input.js';
import { datesAreFine } from '../../utils/input-limits.js';
import { $, setButtonText, todayISO } from '../../utils/format.js';

export function populateBillCategories(chosen = $('bill-category')?.value){
  const sel = $('bill-category');
  if(!sel) return;
  fillCategories(sel, state.EXPENSE_CATS, { chosen, kept: state.bills.find(b => b.id === state.editingBillId)?.category });
  sel.prepend(new Option('No category', ''));
  if(sel.value !== chosen) sel.value = '';
}

// Only accounts in the bill's own currency are offered: a payment is
// subtracted from the account as-is, never converted.
export function populateBillAccountSelect(selectedId){
  const sel = $('bill-account');
  if(!sel) return;
  const list = state.accounts.filter(a => a.currency === $('bill-currency').value);
  sel.innerHTML = '<option value="">Choose when paying</option>' +
    list.map(a=>`<option value="${escapeHtml(a.id)}" data-saved>${escapeHtml(a.name)} (${escapeHtml(a.currency)})</option>`).join('');
  sel.value = list.some(a=>a.id===selectedId) ? selectedId : '';
  showChosenBalance('bill-account');
}

// Shows/hides the due-day and due-month fields to match the selected
// frequency — a daily bill has no due day at all, only a yearly bill
// needs a month too.
function updateBillFormFieldsVisibility(){
  const freq = $('bill-frequency') ? $('bill-frequency').value : 'monthly';
  const dueDayField = $('bill-due-day-field');
  const dueMonthField = $('bill-due-month-field');
  if(dueDayField) dueDayField.style.display = freq === 'daily' ? 'none' : '';
  if(dueMonthField) dueMonthField.style.display = freq === 'yearly' ? '' : 'none';
  const dueDayLabel = $('bill-due-day-label');
  if(dueDayLabel) dueDayLabel.textContent = freq === 'yearly' ? 'Day of month' : 'Due day of month';
}

export function resetBillForm(){
  forgetUnsaved('bill');
  state.editingBillId = null;
  if($('bill-form-title')) $('bill-form-title').textContent = 'New bill';
  if($('btn-bill-add')) setButtonText($('btn-bill-add'), 'Add bill');
  if($('btn-bill-cancel-edit')) $('btn-bill-cancel-edit').style.display = 'none';
  if($('bill-name')) $('bill-name').value = '';
  if($('bill-frequency')) $('bill-frequency').value = 'monthly';
  if($('bill-due-day')) $('bill-due-day').value = '';
  if($('bill-due-month')) $('bill-due-month').value = '';
  if($('bill-currency')) $('bill-currency').value = 'USD';
  if($('bill-amount')) $('bill-amount').value = '';
  populateBillCategories('');
  if($('bill-start')) $('bill-start').value = todayISO();
  populateBillAccountSelect(null);
  updateBillFormFieldsVisibility();
}

export function loadBillIntoForm(id){
  const b = state.bills.find(x=>x.id===id);
  if(!b) return;
  state.editingBillId = id;
  $('bill-form-title').textContent = 'Edit bill';
  setButtonText($('btn-bill-add'), 'Update bill');
  $('btn-bill-cancel-edit').style.display = 'inline-block';
  $('bill-name').value = b.name;
  if($('bill-frequency')) $('bill-frequency').value = b.frequency || 'monthly';
  $('bill-due-day').value = b.dueDay || '';
  if($('bill-due-month')) $('bill-due-month').value = b.dueMonth || '';
  $('bill-currency').value = b.currency;
  $('bill-amount').value = formatAmountValue(String(b.amount));
  populateBillCategories(b.category || '');
  $('bill-start').value = (b.createdAt || '').slice(0,10);
  populateBillAccountSelect(b.accountId);
  updateBillFormFieldsVisibility();
  showPage('bills');
  jumpToForm('bill-form-title', 'bill-name');
}

function finishEdit(){
  resetBillForm();
  showPartWith($('bill-name'), false);
}

export function setupBillForm() {
  watchChosenBalance('bill-account');
  if($('bill-frequency')) $('bill-frequency').addEventListener('change', updateBillFormFieldsVisibility);
  if($('bill-currency')) $('bill-currency').addEventListener('change', ()=> populateBillAccountSelect($('bill-account').value));
  if($('btn-bill-cancel-edit')) $('btn-bill-cancel-edit').addEventListener('click', finishEdit);
  onPress('btn-bill-add', async ()=>{
    const name = $('bill-name').value.trim();
    if(!name){ toast('Enter a bill name', true); return; }
    const amount = rawAmountNumber($('bill-amount').value);
    if(!amount || amount <= 0){ toast('Enter an amount greater than 0', true); return; }
    const frequency = $('bill-frequency') ? $('bill-frequency').value : 'monthly';
    let dueDay = $('bill-due-day').value ? Number($('bill-due-day').value) : null;
    if(frequency !== 'daily' && ($('bill-due-day').validity.badInput || (dueDay !== null && !(Number.isInteger(dueDay) && dueDay >= 1 && dueDay <= 31)))){
      toast('The due day must be a day from 1 to 31', true);
      return;
    }
    let dueMonth = $('bill-due-month') ? parseInt($('bill-due-month').value, 10) : null;
    if(!dueMonth || dueMonth < 1 || dueMonth > 12) dueMonth = null;
    if(frequency === 'daily'){ dueDay = null; dueMonth = null; }
    if(frequency === 'monthly'){ dueMonth = null; }
    if(frequency === 'yearly' && (!dueDay || !dueMonth)){ toast('Set a month and day for a yearly bill', true); return; }
    const currency = $('bill-currency').value;
    const category = $('bill-category').value || '';
    const accountId = $('bill-account').value || null;

    const b = state.bills[editedIndex(state.bills, state.editingBillId)];
    // Bills from before start dates were kept may stay without one.
    if(!datesAreFine('bill-start')) return;
    const start = $('bill-start').value;
    if(!start && (!b || b.createdAt)){ toast('Enter the start date', true); return; }
    // Starting after a payment would drop that payment from the reports.
    if(b && start && Object.entries(b.paidPeriods || {}).some(([period, paid]) => paid && period < start.slice(0, period.length))
      && start !== (b.createdAt || '').slice(0,10)){
      toast('This bill was already paid before that date. Choose an earlier start date', true);
      return;
    }
    if(b){
      if(start && start !== (b.createdAt || '').slice(0,10)) b.createdAt = start;
      b.name = name; b.frequency = frequency; b.dueDay = dueDay; b.dueMonth = dueMonth; b.currency = currency; b.amount = amount; b.category = category; b.accountId = accountId;
      const ok = await saveBills('Bill updated');
      if(ok){ finishEdit(); renderBills(); renderOverviewBills(); renderReminders(); }
    } else {
      const ok = await addRecord('bill', BILLS_KEY, v => v, {
        name, frequency, dueDay, dueMonth, currency, amount, category, accountId,
        createdAt: start, paidPeriods: {}
      }, ()=> saveBills('Bill added'));
      if(ok){ resetBillForm(); renderBills(); renderOverviewBills(); renderReminders(); }
    }
  });
}
