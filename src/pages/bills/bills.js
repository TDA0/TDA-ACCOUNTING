// The Bills page: its list, and marking bills paid and unpaid.
import { askConfirm } from '../../components/confirm.js';
import { glide } from '../../components/glide.js';
import { foldAway, play } from '../../components/motion.js';
import { showNewRows } from '../../components/new-rows.js';
import { toast } from '../../components/toast.js';
import { billPeriodKey } from '../../domain/bill-periods.js';
import { billSchedule } from '../../domain/bill-schedule.js';
import { notEnoughMoney } from '../../domain/enough-money.js';
import { jumpToForm } from '../../layout/navigation.js';
import { newId } from '../../services/add-record.js';
import { saveBills, saveEntries } from '../../services/records.js';
import { lastSynced } from '../../services/storage.js';
import { ENTRIES_KEY, state } from '../../state.js';
import { $ } from '../../utils/format.js';
import { renderList } from '../entries/entries.js';
import { renderOverviewBills } from '../overview/bills-card.js';
import { emptyCardHtml } from '../overview/card-empty.js';
import { renderOverview } from '../overview/overview.js';
import { renderReminders } from '../overview/reminders.js';
import { addWaitingPayments } from '../recurring/recurring-form.js';
import { loadBillIntoForm, resetBillForm } from './bill-form.js';
import { billRow } from './bill-row.js';
import { renderBillsSummary } from './bills-summary.js';
import { renderDueCalendar, setupDueCalendar } from './due-calendar.js';
import { openPayBill } from './pay-bill.js';

// ---------- paying ----------
// Marking a bill paid drops matching expense entries into the ledger, one
// per currency it was paid in, stamped with billId + billPeriod, the same way a recurring rule stamps
// recurringId + occurrenceDate — so paying a bill actually moves the
// needle on the balance/reports instead of just flipping a status flag.
// Toggling back to unpaid removes those same entries again: unlike a
// recurring rule's entries (which are never touched once generated),
// this is a direct, immediate undo of the action that just created it.
// Guarded against duplicates so double-clicking or re-rendering never
// charges the same bill+period twice.
// The payment comes out of the accounts chosen in the payment window;
// changing the bill's account later never moves payments already recorded.
// The payment is saved before the bill. If it can't be saved, the bill
// goes back to how it was, so it never shows as paid without its payment.
const billsBeingSaved = new Set();
async function onceAtATime(id, change){
  if(billsBeingSaved.has(id)) return false; // a second click while the first is still saving
  billsBeingSaved.add(id);
  try{ return await change(); } finally { billsBeingSaved.delete(id); }
}
export async function toggleBillPaid(id){
  const b = state.bills.find(x=>x.id===id);
  if(!b || billsBeingSaved.has(id)) return;
  const key = billPeriodKey(b);
  if(b.paidPeriods && b.paidPeriods[key]) await onceAtATime(id, ()=> changeBillPaid(id, key, null));
  else openPayBill(b);
}
// `payment` is { period, date, parts: [{ currency, amount, accountId }], rate }.
// True once the bill is paid, also when another device paid it meanwhile.
export async function payBill(id, payment){
  const b = state.bills.find(x=>x.id===id);
  if(!b){ toast('This bill was deleted on another device', true); return true; }
  if(b.paidPeriods && b.paidPeriods[payment.period]){ toast('This bill is already paid'); return true; }
  const replaced = state.entries.filter(e => e.billId === id && e.billPeriod === payment.period);
  const problem = payment.parts.map(part => notEnoughMoney({ ...part, type: 'expense' }, replaced)).find(Boolean);
  if(problem){ toast(problem, true); return false; }
  return onceAtATime(id, ()=> changeBillPaid(id, payment.period, payment));
}
async function changeBillPaid(id, key, payment){
  const b = state.bills.find(x=>x.id===id);
  if(!b.paidPeriods) b.paidPeriods = {};
  const nowPaid = !!payment;
  b.paidPeriods[key] = nowPaid;
  const isPayment = (e) => e.billId === id && e.billPeriod === key;
  const paymentsBefore = state.entries.filter(isPayment);
  let entriesOk = true;

  if(nowPaid || paymentsBefore.length){
    // An earlier try may have stored its payment but not the bill: this one replaces it.
    state.entries = state.entries.filter(e => !isPayment(e));
    if(nowPaid) payment.parts.forEach(({ currency, amount, accountId }) => state.entries.push({
      id: newId(),
      date: payment.date,
      type: 'expense',
      currency,
      amount,
      category: b.category || 'Other',
      note: b.name,
      accountId,
      billId: id,
      billPeriod: key,
      rate: payment.rate
    }));
    entriesOk = await saveEntries();
  }
  if(!entriesOk){
    // A save can also report a problem with some other entry after this
    // payment did go through, so go by what is actually stored.
    const synced = lastSynced.get(ENTRIES_KEY);
    const stored = synced && Array.isArray(synced.value) ? synced.value : [];
    const isNew = (e) => isPayment(e) && !paymentsBefore.some(p => p.id === e.id);
    if(stored.some(nowPaid ? isNew : isPayment) !== nowPaid){
      state.entries = state.entries.filter(e => !isPayment(e)).concat(paymentsBefore);
      const current = state.bills.find(x=>x.id===id); // may have been reloaded meanwhile
      if(current) current.paidPeriods = {...current.paidPeriods, [key]: !nowPaid};
      renderBills();
      renderList();
      renderOverview();
      return false;
    }
  }

  const ok = await saveBills(nowPaid ? 'Bill paid — added to transactions' : 'Marked unpaid — entry removed');
  if(ok){
    renderBills();
    renderOverviewBills();
    renderReminders();
    renderList();
    renderOverview();
    if(!nowPaid) await addWaitingPayments();
  }
  return ok;
}
// A payment deleted on Entries: once nothing of it is left, the bill is unpaid again.
export async function billPaymentDeleted({ billId, billPeriod }){
  const b = billId && state.bills.find(x => x.id === billId);
  if(!b?.paidPeriods?.[billPeriod] || billsBeingSaved.has(billId)) return;
  if(state.entries.some(e => e.billId === billId && e.billPeriod === billPeriod)) return;
  await onceAtATime(billId, ()=>{
    b.paidPeriods[billPeriod] = false;
    return saveBills('Entry deleted. Its bill is unpaid again');
  });
  renderBills();
  renderOverviewBills();
  renderReminders();
}

// ---------- the page ----------
const GROUPS = [
  ['overdue', 'Overdue'],
  ['soon', 'Next 7 days'],
  ['open', 'Still to pay'],
  ['paid', 'Paid'],
  ['waiting', 'Starting later'],
];
const listHtml = (items) => GROUPS.map(([status, title]) => {
  const group = items.filter(item => item.status === status);
  return !group.length ? '' : `
    <section class="bill-group cascade">
      <h3 class="bill-group__title is-${status}">${title} <span class="bill-group__count">${group.length}</span></h3>
      ${group.map(billRow).join('')}
    </section>`;
}).join('');

// The check mark of a bill that was just paid jumps in, once its row can be seen.
function celebratePaid(row, delay){
  const day = row.querySelector('.bill-row__day');
  play(day, [{ scale: 0.4, opacity: 0 }, { scale: 1.18, opacity: 1, offset: 0.6 }, { scale: 1 }], { duration: 520, delay });
  play(day, [{ boxShadow: '0 0 0 0 var(--chart-in)' }, { boxShadow: '0 0 0 14px transparent' }], { duration: 800, delay: delay + 200 });
}

export function renderBills(){
  const wrap = $('bill-list');
  if(!wrap) return;
  const items = billSchedule();
  renderBillsSummary(items.filter(item => item.status !== 'waiting'));
  renderDueCalendar();
  if(!items.length){
    wrap.innerHTML = emptyCardHtml({ icon: 'bills', title: 'No bills yet', text: 'Add rent, internet or any bill, and see here when it is due.', button: 'Add a bill' });
    wrap.querySelector('.btn').addEventListener('click', ()=> jumpToForm('bill-form-title', 'bill-name'));
    return;
  }
  const unpaidBefore = new Set([...wrap.querySelectorAll('.bill-row:not(.is-paid)')].map(row => row.dataset.billid));
  const focused = wrap.contains(document.activeElement) ? document.activeElement : null;
  const delay = document.querySelector('.modal-overlay.open') ? 220 : 0;
  glide(wrap, ()=>{ wrap.innerHTML = listHtml(items); }, { delay });
  showNewRows(wrap, state.bills.map(b => b.id));
  wrap.querySelectorAll('.bill-row.is-paid').forEach(row => { if(unpaidBefore.has(row.dataset.billid)) celebratePaid(row, delay); });
  // The keyboard stays on the bill that was changed.
  if(focused?.dataset.id) focusBill(focused.dataset.id, focused.classList[focused.classList.length - 1]);
}
/* Puts the keyboard on a button of a bill, after the list was drawn again. */
export function focusBill(id, button = 'bill-toggle-btn'){
  const row = $('bill-list').querySelector(`[data-billid="${CSS.escape(id)}"]`);
  (row?.querySelector('.' + button) ?? row?.querySelector('.btn'))?.focus({preventScroll:true});
}

async function deleteBill(id, row){
  if(!(await askConfirm('Delete this bill?', 'Past transactions stay as they are.', 'Delete'))) return;
  state.bills = state.bills.filter(b => b.id !== id);
  if(!(await saveBills('Bill deleted'))) return;
  if(state.editingBillId === id) resetBillForm();
  await foldAway(row);
  renderBills();
  renderOverviewBills();
  renderReminders();
}
const ACTIONS = {
  'bill-toggle-btn': ({ id })=> toggleBillPaid(id),
  'bill-ahead-btn': ({ id })=> openPayBill(state.bills.find(b => b.id === id)),
  'bill-ahead-undo': ({ id, period })=> onceAtATime(id, ()=> changeBillPaid(id, period, null)),
  'bill-edit-btn': ({ id })=> loadBillIntoForm(id),
  'bill-del-btn': ({ id }, button)=> deleteBill(id, button.closest('.bill-row')),
};
export function setupBills(){
  $('bill-list').addEventListener('click', ({ target })=>{
    const button = target.closest('button[data-id]');
    const action = button && Object.keys(ACTIONS).find(name => button.classList.contains(name));
    if(action) ACTIONS[action](button.dataset, button);
  });
  setupDueCalendar();
}
