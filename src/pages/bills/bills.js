import { askConfirm } from '../../components/confirm.js';
import { icon } from '../../icons/icons.js';
import { ENTRIES_KEY, state } from '../../state.js';
import { lastSynced } from '../../services/storage.js';
import { $, fmtLBP, fmtUSD, todayISO } from '../../utils/format.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { saveBills, saveEntries } from '../../services/records.js';
import { renderReminders } from '../overview/reminders.js';
import { renderList } from '../entries/entries.js';
import { renderOverview } from '../overview/overview.js';
import { billDueDateForPeriod, billDueLabel, billPeriodKey, billPeriodLabel, billsActiveAsOf, dailyBillReportStats, monthKeyFor } from '../../domain/bill-periods.js';
import { loadBillIntoForm } from './bill-form.js';
import { renderOverviewBills } from '../overview/bills-card.js';

// The report and Overview pages still import these from here.
export { openingBalances, totalBalance, unlinkedBalance } from '../../domain/balances.js';
export { billsActiveAsOf, dailyBillReportStats, monthKeyFor } from '../../domain/bill-periods.js';

// ---------- bills ----------
// The account a bill is paid from, or null if it has none or the account
// has since been deleted.
function billAccount(b){
  return state.accounts.find(a => a.id === b.accountId && a.currency === b.currency) || null;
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
        </div>
        <div class="lr-amt expense">${amtHtml}</div>
      </div>
      <div class="lr-sub">
        <span class="lr-tag ${paid ? 'income' : 'expense'}">${paid ? 'paid' : 'unpaid'} (${billPeriodLabel(b)})</span>
        <div class="lr-date">${dueHtml}</div>
      </div>
      <div class="lr-actions">
        <button class="btn small ${paid?'quiet':'primary'} bill-toggle-btn" data-id="${escapeHtml(b.id)}">${paid ? 'Mark unpaid' : 'Mark paid'}</button>
        <button aria-label="Edit" class="btn icon quiet bill-edit-btn" data-id="${escapeHtml(b.id)}" title="Edit">${icon('edit')}</button>
        <button aria-label="Delete" class="btn icon quiet bill-del-btn" data-id="${escapeHtml(b.id)}" title="Delete">${icon('delete')}</button>
      </div>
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
// Marking a bill paid drops a matching expense entry into the ledger —
// stamped with billId + billPeriod, the same way a recurring rule stamps
// recurringId + occurrenceDate — so paying a bill actually moves the
// needle on the balance/reports instead of just flipping a status flag.
// Toggling back to unpaid removes that same entry again: unlike a
// recurring rule's entries (which are never touched once generated),
// this is a direct, immediate undo of the action that just created it.
// Guarded against duplicates so double-clicking or re-rendering never
// generates two entries for the same bill+period.
// The payment comes out of the bill's account as set at that moment;
// changing the bill's account later never moves payments already recorded.
// The payment is saved before the bill. If it can't be saved, the bill
// goes back to how it was, so it never shows as paid without its payment.
const billsBeingSaved = new Set();
export async function toggleBillPaid(id){
  if(billsBeingSaved.has(id)) return; // a second click while the first is still saving
  billsBeingSaved.add(id);
  try{ await changeBillPaid(id); } finally { billsBeingSaved.delete(id); }
}
async function changeBillPaid(id){
  const b = state.bills.find(x=>x.id===id);
  if(!b) return;
  const key = billPeriodKey(b);
  if(!b.paidPeriods) b.paidPeriods = {};
  const nowPaid = !b.paidPeriods[key];
  b.paidPeriods[key] = nowPaid;
  const isPayment = (e) => e.billId === id && e.billPeriod === key;
  const paymentsBefore = state.entries.filter(isPayment);
  let entriesOk = true;

  if(nowPaid){
    const already = state.entries.some(e => e.billId === b.id && e.billPeriod === key);
    if(!already){
      const acct = billAccount(b);
      state.entries.push({
        id: Date.now().toString(36) + Math.random().toString(36).slice(2,7),
        date: billDueDateForPeriod(b) || todayISO(),
        type: 'expense',
        currency: b.currency,
        amount: b.amount,
        category: b.category || 'Other',
        note: b.name,
        accountId: acct ? acct.id : null,
        billId: b.id,
        billPeriod: key,
        rate: state.currentExchangeRate
      });
      entriesOk = await saveEntries();
    }
  } else {
    const before = state.entries.length;
    state.entries = state.entries.filter(e => !(e.billId === b.id && e.billPeriod === key));
    if(state.entries.length !== before) entriesOk = await saveEntries();
  }
  if(!entriesOk){
    // A save can also report a problem with some other entry after this
    // payment did go through, so go by what is actually stored.
    const synced = lastSynced.get(ENTRIES_KEY);
    const stored = synced && Array.isArray(synced.value) ? synced.value : [];
    if(stored.some(isPayment) !== nowPaid){
      state.entries = state.entries.filter(e => !isPayment(e)).concat(paymentsBefore);
      const current = state.bills.find(x=>x.id===id); // may have been reloaded meanwhile
      if(current) current.paidPeriods = {...current.paidPeriods, [key]: !nowPaid};
      renderBills();
      renderList();
      renderOverview();
      return;
    }
  }

  const ok = await saveBills(nowPaid ? 'Bill paid — added to transactions' : 'Marked unpaid — entry removed');
  if(ok){
    renderBills();
    renderOverviewBills();
    renderReminders();
    renderList();
    renderOverview();
  }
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
  const list = billsActiveAsOf(today);
  if(list.length === 0){
    wrap.innerHTML = '<div class="empty">No bills yet. Add one above — daily, monthly, or yearly: rent, utilities, subscriptions, anything that repeats.</div>';
    $('bill-month-summary').innerHTML = '';
    return;
  }
  wrap.innerHTML = list.map(b => billStatusRow(b, billPeriodKey(b), true)).join('');
  wrap.querySelectorAll('.bill-toggle-btn').forEach(btn=>{
    btn.addEventListener('click', ()=> toggleBillPaid(btn.dataset.id));
  });
  wrap.querySelectorAll('.bill-edit-btn').forEach(btn=>{
    btn.addEventListener('click', ()=> loadBillIntoForm(btn.dataset.id));
  });
  wrap.querySelectorAll('.bill-del-btn').forEach(btn=>{
    btn.addEventListener('click', async ()=>{
      if(!(await askConfirm('Delete this bill?', 'Past transactions stay as they are.', 'Delete'))) return;
      state.bills = state.bills.filter(x=>x.id!==btn.dataset.id);
      const ok = await saveBills('Bill deleted');
      if(ok){ renderBills(); renderOverviewBills(); renderReminders(); }
    });
  });
  renderBillSummary(list);
}

