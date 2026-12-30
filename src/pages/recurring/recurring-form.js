// The form that adds or edits a recurring transaction.
import { showChosenBalance, watchChosenBalance } from '../../components/account-balance.js';
import { fillCategories } from '../../components/category-options.js';
import { CHOOSE_ACCOUNT } from '../../components/choose-account.js';
import { showPartWith } from '../../components/show-hide.js';
import { askConfirm } from '../../components/confirm.js';
import { toast } from '../../components/toast.js';
import { renderFooterStats } from '../../layout/footer.js';
import { jumpToForm, showPage } from '../../layout/navigation.js';
import { renderList } from '../entries/entries.js';
import { renderOverview } from '../overview/overview.js';
import { renderRecurringList, showAllRules } from './recurring.js';
import { showSchedule } from './schedule-preview.js';
import { defaultAccountId, onlyAccountId } from '../../domain/link-entries.js';
import { addDays, datesToCome, firstOccurrence, movedOccurrence } from '../../domain/recurring-dates.js';
import { addRecord, editedIndex, forgetUnsaved, onPress } from '../../services/add-record.js';
import { saveRecurring } from '../../services/records.js';
import { processRecurringTransactions, recurringWaitsFor } from '../../services/run-recurring.js';
import { RECURRING_KEY, state } from '../../state.js';
import { formatAmountValue, rawAmountNumber } from '../../utils/amount-input.js';
import { datesAreFine } from '../../utils/input-limits.js';
import { $, setButtonText, todayISO } from '../../utils/format.js';

// A start date far back, or a mistyped year, adds an entry for every date since.
const MANY_ENTRIES = 60;
async function wantsPastEntries(rule){
  const past = datesToCome({ ...rule, nextDate: rule.startDate }, addDays(todayISO(), 1)).length;
  return past <= MANY_ENTRIES || askConfirm(`Add up to ${past.toLocaleString('en-US')} past entries?`, 'The start date is far back, and an entry is added for every date since then.', 'Add them');
}

function setRecType(type){
  state.currentRecType = type;
  document.querySelectorAll('#rec-type-toggle button').forEach(b=>b.classList.toggle('on', b.dataset.rtype === type));
  populateRecCategorySelect();
}

export function populateRecCategorySelect(selectedCat){
  const sel = $('rec-category');
  if(!sel) return;
  const list = state.currentRecType === 'expense' ? state.EXPENSE_CATS : state.INCOME_CATS;
  const edited = state.recurring.find(r => r.id === state.editingRecurringId && r.type === state.currentRecType);
  fillCategories(sel, list, { chosen: selectedCat, kept: edited?.category });
}

// Only accounts in the rule's own currency are offered: an entry changes
// its account as-is, never converted. A new rule starts with cash; a saved one
// that has no usable account asks, unless there is only one.
export function populateRecAccountSelect(selectedId){
  const sel = $('rec-account');
  if(!sel) return;
  sel.innerHTML = CHOOSE_ACCOUNT;
  const list = state.accounts.filter(a => a.currency === $('rec-currency').value);
  list.forEach(a=>{
    const opt = document.createElement('option');
    opt.value = a.id;
    opt.textContent = `${a.name} (${a.currency})`;
    opt.dataset.saved = '';
    sel.appendChild(opt);
  });
  const startWith = state.editingRecurringId ? onlyAccountId : defaultAccountId;
  sel.value = (selectedId && list.some(a=>a.id===selectedId)) ? selectedId : startWith($('rec-currency').value);
  showChosenBalance('rec-account');
}

/* Editing a rule never rewinds its progress. A new frequency moves the next date to
   the first of the new schedule that is still to come; a new start date moves its day. */
function nextDateOf(existing, updated){
  if(updated.frequency !== existing.frequency) return firstOccurrence(updated, todayISO());
  if(updated.startDate !== existing.startDate || !existing.nextDate) return movedOccurrence(updated, existing.nextDate, todayISO());
  return existing.nextDate;
}
function previewSchedule(){
  const startDate = $('rec-start').value || todayISO();
  const chosen = { startDate, endDate: $('rec-end').value || null, frequency: $('rec-frequency').value };
  const edited = state.recurring.find(r => r.id === state.editingRecurringId);
  showSchedule({ ...chosen, nextDate: edited ? nextDateOf(edited, chosen) : startDate });
}

/* Starts a new one from an idea in the empty list. */
export function startRecurringWith(name, type, category){
  resetRecurringForm();
  setRecType(type);
  $('rec-name').value = name;
  if([...$('rec-category').options].some(option => option.value === category)) $('rec-category').value = category;
}

export function startRecurringEdit(rule){
  state.editingRecurringId = rule.id;
  $('rec-form-title').textContent = 'Edit recurring transaction';
  setButtonText($('btn-rec-add'), 'Update recurring transaction');
  $('btn-rec-cancel-edit').style.display = 'inline-block';
  $('rec-name').value = rule.name || '';
  setRecType(rule.type);
  populateRecCategorySelect(rule.category);
  $('rec-frequency').value = rule.frequency;
  $('rec-currency').value = rule.currency;
  populateRecAccountSelect(rule.accountId || null);
  $('rec-amount').value = formatAmountValue(String(rule.amount));
  $('rec-start').value = rule.startDate;
  $('rec-end').value = rule.endDate || '';
  state.expandedRecurringId = null;
  previewSchedule();
  renderRecurringList();
  showPage('recurring');
  jumpToForm('rec-form-title', 'rec-name');
}

// Adds what is due already, then shows it.
export async function addDueEntries(){
  await processRecurringTransactions();
  renderRecurringList();
  renderList();
  renderOverview();
}

// After the money in an account changed: a payment that was waiting for it can go
// through now, and what the reminders, the recurring list and the footer say may be different.
export async function addWaitingPayments(){
  if(state.recurring.some(rule => rule.active && rule.nextDate <= todayISO() && !recurringWaitsFor(rule))) await addDueEntries();
  else { renderRecurringList(); renderFooterStats(); }
}

export function resetRecurringForm(){
  forgetUnsaved('recurring');
  state.editingRecurringId = null;
  $('rec-form-title').textContent = 'New recurring transaction';
  setButtonText($('btn-rec-add'), 'Add recurring transaction');
  $('btn-rec-cancel-edit').style.display = 'none';
  $('rec-name').value = '';
  $('rec-amount').value = '';
  $('rec-start').value = todayISO();
  $('rec-end').value = '';
  $('rec-frequency').value = 'monthly';
  $('rec-currency').value = 'USD';
  populateRecAccountSelect(null);
  setRecType('expense');
  previewSchedule();
}

function finishEdit(){
  resetRecurringForm();
  showPartWith($('rec-name'), false);
}

export function setupRecurringForm() {
  watchChosenBalance('rec-account');
  document.querySelectorAll('#rec-type-toggle button').forEach(btn=>{
    btn.addEventListener('click', ()=>{ if(btn.dataset.rtype !== state.currentRecType) setRecType(btn.dataset.rtype); });
  });
  $('btn-rec-cancel-edit').addEventListener('click', finishEdit);
  $('rec-currency').addEventListener('change', ()=> populateRecAccountSelect($('rec-account').value));

  for(const id of ['rec-frequency', 'rec-start', 'rec-end']) $(id).addEventListener('input', previewSchedule);
  // The day may have changed since the form was last filled in.
  $('rec-form-toggle').addEventListener('click', previewSchedule);

  onPress('btn-rec-add', async ()=>{
    const name = $('rec-name').value.trim();
    const amount = rawAmountNumber($('rec-amount').value);
    const currency = $('rec-currency').value;
    const category = $('rec-category').value || 'Other';
    const accountId = $('rec-account').value;
    const frequency = $('rec-frequency').value;
    const startDate = $('rec-start').value || todayISO();
    const endDate = $('rec-end').value || null;

    if(!name){ toast('Enter a name or description', true); return; }
    if(!amount || amount <= 0){ toast('Enter an amount greater than 0', true); return; }
    if(!accountId){ toast('Choose an account', true); $('rec-account').focus(); return; }
    if(!datesAreFine('rec-start', 'rec-end')) return;
    if(endDate && endDate < startDate){ toast('End date must be on or after the start date', true); return; }

    const idx = editedIndex(state.recurring, state.editingRecurringId);
    if(idx !== -1){
      // Entries it already made stay as they are: only the rule itself changes.
      const existing = state.recurring[idx];
      const updated = {
        ...existing, name, type: state.currentRecType, amount, currency, category,
        accountId, frequency, startDate, endDate
      };
      updated.nextDate = nextDateOf(existing, updated);
      state.recurring[idx] = updated;
      const ok = await saveRecurring('Recurring transaction updated');
      if(ok){ finishEdit(); await addDueEntries(); }
    } else {
      if(!(await wantsPastEntries({ startDate, endDate, frequency }))) return;
      const ok = await addRecord('recurring', RECURRING_KEY, v => v, {
        name, type: state.currentRecType, amount, currency, category,
        accountId, frequency, startDate, nextDate: startDate, endDate,
        active: true
      }, ()=> saveRecurring('Recurring transaction added'));
      if(ok){
        resetRecurringForm();
        showAllRules();
        await addDueEntries();
      }
    }
  });
  $('rec-name').addEventListener('keydown', (ev)=>{ if(ev.key==='Enter') $('btn-rec-add').click(); });
}
