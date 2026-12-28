import { showNewRows } from '../../components/new-rows.js';
import { notEnoughMoney } from '../../domain/enough-money.js';
import { foldAway } from '../../components/motion.js';
import { askConfirm } from '../../components/confirm.js';
import { icon } from '../../icons/icons.js';
import { toast } from '../../components/toast.js';
import { ENTRIES_KEY, state } from '../../state.js';
import { newId } from '../../services/add-record.js';
import { lastSynced } from '../../services/storage.js';
import { $, fmtByCurrency, fmtLBP, fmtUSD, todayISO } from '../../utils/format.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { saveBills, saveEntries } from '../../services/records.js';
import { renderReminders } from '../overview/reminders.js';
import { renderList } from '../entries/entries.js';
import { renderOverview } from '../overview/overview.js';
import { billDueLabel, billPeriodKey, billPeriodLabel, billsActiveAsOf, billsStartingLater, dailyBillReportStats, periodName, periodsPaidAhead, monthKeyFor } from '../../domain/bill-periods.js';
import { loadBillIntoForm, resetBillForm } from './bill-form.js';
import { addWaitingPayments } from '../recurring/recurring-form.js';
import { openPayBill } from './pay-bill.js';
import { renderOverviewBills } from '../overview/bills-card.js';

// ---------- bills ----------
// The account a bill is paid from, or null if it has none or the account
// has since been deleted.
function billAccount(b){
  return state.accounts.find(a => a.id === b.accountId && a.currency === b.currency) || null;
}
const startLabel = (b) => new Date(b.createdAt.slice(0,10) + 'T00:00:00').toLocaleDateString('en-US', {month:'short', day:'numeric', year:'numeric'});
// The periods paid before their time, each with its own way back.
function paidAheadList(b){
  const keys = periodsPaidAhead(b);
  if(!keys.length) return '';
  return `<ul class="bill-ahead">${keys.map(key => `
    <li><span>Paid ahead for ${escapeHtml(periodName(key))}</span>
      <button class="btn small quiet bill-ahead-undo" data-id="${escapeHtml(b.id)}" data-period="${escapeHtml(key)}">Mark unpaid</button></li>`).join('')}</ul>`;
}
// How a paid bill was paid, when that differs from the bill's own amount:
// in the other currency, in both, or not exactly the full amount.
function paidWith(b, periodKey){
  const parts = state.entries.filter(e => e.billId === b.id && e.billPeriod === periodKey);
  if(!parts.length || (parts.length === 1 && parts[0].currency === b.currency && parts[0].amount === b.amount)) return '';
  return parts.map(e => fmtByCurrency(e.amount, e.currency)).join(' + ');
}
// Shared by the live Bills tab (editable, with action buttons) and the
// printable report (a plain status table) — one row shape, two renderings,
// so paid/unpaid can never disagree between what you see day-to-day and
// what shows up on a report. periodKey is whichever period (day/month/
// year) is being asked about — the caller decides that based on context
// (today's period for the live tab, the reported month/year for reports).
function billStatusRow(b, periodKey, editable){
  const paid = !!(b.paidPeriods && b.paidPeriods[periodKey]);
  const amtHtml = b.currency === 'USD' ? fmtUSD(b.amount) : fmtLBP(b.amount);
  const dueHtml = billDueLabel(b);
  const acct = billAccount(b);
  const waiting = !!b.createdAt && b.createdAt.slice(0,10) > todayISO();
  const how = paid ? paidWith(b, periodKey) : '';
  if(!editable){
    return `
      <tr>
        <td translate="no">${escapeHtml(b.name)}</td>
        <td data-saved>${escapeHtml(b.category || '—')}</td>
        <td>${dueHtml}</td>
        <td class="num">${amtHtml}</td>
        <td class="center"><span class="rpt-tag ${paid ? 'paid' : 'unpaid'}">${paid ? 'Paid' : 'Unpaid'}</span></td>
      </tr>
    `;
  }
  return `
    <div class="ledger-row" data-billid="${escapeHtml(b.id)}">
      <div class="lr-top">
        <div class="lr-cat">
          <div class="t" translate="no">${escapeHtml(b.name)}</div>
          ${b.category ? `<div class="n" data-saved>${escapeHtml(b.category)}</div>` : ''}
          ${acct ? `<div class="n bill-row-account">Paid from ${escapeHtml(acct.name)}</div>` : ''}
          ${how ? `<div class="n bill-row-paid">Paid with ${how}</div>` : ''}
        </div>
        <div class="lr-amt expense">${amtHtml}</div>
      </div>
      <div class="lr-sub">
        ${waiting ? `<span class="lr-tag">Starts ${startLabel(b)}</span>`
    : `<span class="lr-tag ${paid ? 'income' : 'expense'}">${paid ? 'paid' : 'unpaid'} (${billPeriodLabel(b)})</span>`}
        <div class="lr-date">${dueHtml}</div>
      </div>
      <div class="lr-actions">
        ${waiting ? '' : `<button class="btn small ${paid?'quiet':'primary'} bill-toggle-btn" data-id="${escapeHtml(b.id)}">${paid ? 'Mark unpaid' : 'Mark paid'}</button>`}
        ${waiting || paid ? `<button class="btn small quiet bill-ahead-btn" data-id="${escapeHtml(b.id)}">Pay ahead</button>` : ''}
        <button aria-label="Edit" class="btn icon quiet bill-edit-btn" data-id="${escapeHtml(b.id)}" title="Edit">${icon('edit')}</button>
        <button aria-label="Delete" class="btn icon quiet bill-del-btn" data-id="${escapeHtml(b.id)}" title="Delete">${icon('delete')}</button>
      </div>
      ${paidAheadList(b)}
    </div>
  `;
}
// Report-table row for one bill in a given reported month. Daily bills
// don't collapse into a single paid/unpaid for a whole month, so they get
// an "X/Y days paid" status instead of delegating to billStatusRow.
export function billReportRow(b, y, mZeroIndexed){
  if(b.frequency !== 'daily'){
    const key = b.frequency === 'yearly' ? String(y) : monthKeyFor(y, mZeroIndexed);
    return billStatusRow(b, key, false);
  }
  const amtHtml = b.currency === 'USD' ? fmtUSD(b.amount) : fmtLBP(b.amount);
  const stats = dailyBillReportStats(b, y, mZeroIndexed);
  const statusHtml = stats.totalDays === 0 ? '—' : `${stats.paidDays}/${stats.totalDays} days`;
  return `
    <tr>
      <td translate="no">${escapeHtml(b.name)}</td>
      <td data-saved>${escapeHtml(b.category || '—')}</td>
      <td>${billDueLabel(b)}</td>
      <td class="num">${amtHtml}/day</td>
      <td class="center">${statusHtml}</td>
    </tr>
  `;
}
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
function renderBillSummary(list){
  const totals = {USD:{paid:0,unpaid:0}, LBP:{paid:0,unpaid:0}};
  list.forEach(b=>{
    const cur = b.currency === 'LBP' ? 'LBP' : 'USD';
    const key = billPeriodKey(b);
    const bucket = (b.paidPeriods && b.paidPeriods[key]) ? 'paid' : 'unpaid';
    totals[cur][bucket] += Number(b.amount) || 0;
  });
  $('bill-month-summary').innerHTML = `
    <div class="highlight-grid">
      <div class="highlight-box"><div class="lbl">Paid (USD)</div><div class="val">${fmtUSD(totals.USD.paid)}</div></div>
      <div class="highlight-box"><div class="lbl">Unpaid (USD)</div><div class="val">${fmtUSD(totals.USD.unpaid)}</div></div>
      <div class="highlight-box"><div class="lbl">Paid (LBP)</div><div class="val">${fmtLBP(totals.LBP.paid)}</div></div>
      <div class="highlight-box"><div class="lbl">Unpaid (LBP)</div><div class="val">${fmtLBP(totals.LBP.unpaid)}</div></div>
    </div>
  `;
}
export function renderBills(){
  const wrap = $('bill-list');
  if(!wrap) return;
  const today = todayISO();
  if($('bill-month-label')) $('bill-month-label').textContent = 'as of ' + new Date().toLocaleDateString('en-US', {month:'long', day:'numeric', year:'numeric'});
  const list = billsActiveAsOf(today), later = billsStartingLater(today);
  if(list.length + later.length === 0){
    wrap.innerHTML = '<div class="empty">No bills yet. Add one above — daily, monthly, or yearly: rent, utilities, subscriptions, anything that repeats.</div>';
    $('bill-month-summary').innerHTML = '';
    return;
  }
  const rows = (bills) => bills.map(b => billStatusRow(b, billPeriodKey(b), true)).join('');
  wrap.innerHTML = rows(list) + (later.length ? `<h3 class="ledger-month">Starting later</h3>${rows(later)}` : '');
  showNewRows(wrap, state.bills.map(b => b.id));
  wrap.querySelectorAll('.bill-toggle-btn').forEach(btn=>{
    btn.addEventListener('click', ()=> toggleBillPaid(btn.dataset.id));
  });
  wrap.querySelectorAll('.bill-ahead-btn').forEach(btn=>{
    btn.addEventListener('click', ()=> openPayBill(state.bills.find(b => b.id === btn.dataset.id)));
  });
  wrap.querySelectorAll('.bill-ahead-undo').forEach(btn=>{
    btn.addEventListener('click', ()=> onceAtATime(btn.dataset.id, ()=> changeBillPaid(btn.dataset.id, btn.dataset.period, null)));
  });
  wrap.querySelectorAll('.bill-edit-btn').forEach(btn=>{
    btn.addEventListener('click', ()=> loadBillIntoForm(btn.dataset.id));
  });
  wrap.querySelectorAll('.bill-del-btn').forEach(btn=>{
    btn.addEventListener('click', async ()=>{
      if(!(await askConfirm('Delete this bill?', 'Past transactions stay as they are.', 'Delete'))) return;
      state.bills = state.bills.filter(x=>x.id!==btn.dataset.id);
      const ok = await saveBills('Bill deleted');
      if(ok){ if(state.editingBillId === btn.dataset.id) resetBillForm(); await foldAway(btn.closest('.ledger-row')); renderBills(); renderOverviewBills(); renderReminders(); }
    });
  });
  if(list.length) renderBillSummary(list); else $('bill-month-summary').innerHTML = '';
}

