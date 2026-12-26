import { askConfirm } from '../../components/confirm.js';
import { jumpToForm, showPage } from '../../layout/navigation.js';
import { icon } from '../../icons/icons.js';
import { state } from '../../state.js';
import { ACCOUNTS_KEY, BILLS_KEY, BILL_FREQ_ORDER, ENTRIES_KEY, MONTH_NAMES } from '../../state.js';
import { failedLoads, lastSynced, markLoadFailed, saveFailed, store } from '../../services/storage.js';
import { $, fmtLBP, fmtUSD, todayISO, setButtonText } from '../../utils/format.js';
import { escapeHtml, formatAmountValue, rawAmountNumber } from '../../utils/amount-input.js';
import { busySaving, toast } from '../../components/toast.js';
import { addRecord, forgetUnsaved, onPress } from '../../services/add-record.js';
import { applyBills, loadAccounts, saveAccounts, saveEntries } from '../../services/records.js';
import { renderOverviewBills } from '../budgets/budgets.js';
import { renderReminders } from '../overview/reminders.js';
import { renderList } from '../entries/entries.js';
import { computeStats } from '../../domain/statistics.js';
import { renderOverview } from '../overview/overview.js';

// ---------- bills ----------
export async function loadBills(){
  try{
    const res = await store.get(BILLS_KEY);
    applyBills(res && res.value ? JSON.parse(res.value) : []);
  }catch(e){ markLoadFailed(BILLS_KEY); }
}
export async function saveBills(successMsg){
  busySaving();
  try{
    const res = await store.set(BILLS_KEY, JSON.stringify(state.bills));
    if(!res){ toast('Could not save', true); return false; }
    if(successMsg) toast(successMsg); else { $('save-indicator').textContent='All changes saved'; $('save-dot').classList.remove('busy'); }
    return true;
  }catch(e){
    saveFailed(e, 'Could not save');
    return false;
  }
}
export function monthKeyFor(y, mZeroIndexed){ return `${y}-${String(mZeroIndexed+1).padStart(2,'0')}`; }
// The period key a bill is currently tracked under — 'YYYY-MM-DD' for a
// daily bill, 'YYYY-MM' for monthly, 'YYYY' for yearly — so each bill's
// paid/unpaid status automatically flips back to unpaid the moment its
// own period rolls over, with no reset logic needed anywhere.
export function billPeriodKey(b, date){
  date = date || new Date();
  const y = date.getFullYear();
  const mm = String(date.getMonth()+1).padStart(2,'0');
  const dd = String(date.getDate()).padStart(2,'0');
  if(b.frequency === 'daily') return `${y}-${mm}-${dd}`;
  if(b.frequency === 'yearly') return String(y);
  return `${y}-${mm}`;
}
export function billPeriodLabel(b){
  if(b.frequency === 'daily') return 'today';
  if(b.frequency === 'yearly') return 'this year';
  return 'this month';
}
// Human-readable due description, frequency included, used both in the
// live Bills tab and in printed reports.
export function billDueLabel(b){
  if(b.frequency === 'daily') return 'Daily · due every day';
  if(b.frequency === 'yearly'){
    return (b.dueMonth && b.dueDay) ? `Yearly · due ${MONTH_NAMES[b.dueMonth-1]} ${escapeHtml(b.dueDay)}` : 'Yearly · no due date set';
  }
  return b.dueDay ? `Monthly · due day ${escapeHtml(b.dueDay)}` : 'Monthly · no due day set';
}
// The actual calendar date (YYYY-MM-DD) this bill's *current* period is
// due on, used to drive reminders. Clamps the configured due day to
// however many days the relevant month actually has (e.g. a "due day 31"
// bill is due on the 30th in a 30-day month).
export function billDueDateForPeriod(b, now){
  now = now || new Date();
  const y = now.getFullYear();
  if(b.frequency === 'daily') return todayISO();
  if(b.frequency === 'yearly'){
    if(!b.dueMonth || !b.dueDay) return null;
    const dim = new Date(y, b.dueMonth, 0).getDate();
    return `${y}-${String(b.dueMonth).padStart(2,'0')}-${String(Math.min(b.dueDay, dim)).padStart(2,'0')}`;
  }
  if(!b.dueDay) return null;
  const m = now.getMonth()+1;
  const dim = new Date(y, m, 0).getDate();
  return `${y}-${String(m).padStart(2,'0')}-${String(Math.min(b.dueDay, dim)).padStart(2,'0')}`;
}
// Bills that exist as of a given date, ordered daily → monthly → yearly
// then by due day, so the list reads soonest/most-frequent first.
export function billsActiveAsOf(dateStr){
  return state.bills
    .filter(b => !b.createdAt || b.createdAt <= dateStr)
    .sort((a,b)=>{
      const fa = BILL_FREQ_ORDER[a.frequency || 'monthly'], fb = BILL_FREQ_ORDER[b.frequency || 'monthly'];
      if(fa !== fb) return fa - fb;
      return (a.dueDay || 32) - (b.dueDay || 32);
    });
}
// How many days of the given report month a daily bill has been marked
// paid, out of how many days of that month have actually elapsed (all of
// it for a past month, none of it for a future month, so-far for the
// current month). Daily bills don't have a single paid/unpaid state for
// a whole month, so reports show this instead.
export function dailyBillReportStats(b, y, mZeroIndexed){
  const daysInMonth = new Date(y, mZeroIndexed+1, 0).getDate();
  const now = new Date();
  const isFutureMonth = (y > now.getFullYear()) || (y === now.getFullYear() && mZeroIndexed > now.getMonth());
  const isCurrentMonth = (y === now.getFullYear() && mZeroIndexed === now.getMonth());
  const totalDays = isFutureMonth ? 0 : (isCurrentMonth ? now.getDate() : daysInMonth);
  let paidDays = 0;
  for(let d=1; d<=totalDays; d++){
    const key = `${y}-${String(mZeroIndexed+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    if(b.paidPeriods && b.paidPeriods[key]) paidDays++;
  }
  return {paidDays, totalDays};
}
export function populateBillCategories(){
  const sel = $('bill-category');
  if(!sel) return;
  const prev = sel.value;
  sel.innerHTML = '<option value="">No category</option>' +
    state.EXPENSE_CATS.map(c=>`<option value="${escapeHtml(c)}" data-saved>${escapeHtml(c)}</option>`).join('');
  if(state.EXPENSE_CATS.includes(prev)) sel.value = prev;
}
// Only accounts in the bill's own currency are offered: a payment is
// subtracted from the account as-is, never converted.
export function populateBillAccountSelect(selectedId){
  const sel = $('bill-account');
  if(!sel) return;
  const list = state.accounts.filter(a => a.currency === $('bill-currency').value);
  sel.innerHTML = '<option value="">No account</option>' +
    list.map(a=>`<option value="${escapeHtml(a.id)}" data-saved>${escapeHtml(a.name)} (${escapeHtml(a.currency)})</option>`).join('');
  sel.value = list.some(a=>a.id===selectedId) ? selectedId : '';
}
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
  populateBillCategories();
  if($('bill-category')) $('bill-category').value = '';
  populateBillAccountSelect(null);
  updateBillFormFieldsVisibility();
}
function loadBillIntoForm(id){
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
  populateBillCategories();
  $('bill-category').value = b.category || '';
  populateBillAccountSelect(b.accountId);
  updateBillFormFieldsVisibility();
  showPage('bills');
  jumpToForm('bill-form-title', 'bill-name');
}

// One-time, idempotent migration: if this data has never gone through the
// accounts migration and there are pre-existing entries with no account
// assigned, create a safe default "Cash" account per currency actually
// used by those entries and attach them to it. Runs once per data store
// (flag persists in the accounts record) so deleting the default account
// later never re-triggers it.
export async function migrateLegacyEntriesToAccounts(){
  if(state.accountsLegacyMigrated) return;
  const unassigned = state.entries.filter(e => !e.accountId);
  if(state.accounts.length === 0 && unassigned.length > 0){
    const currenciesUsed = Array.from(new Set(unassigned.map(e => e.currency === 'LBP' ? 'LBP' : 'USD')));
    const created = {};
    const accountsBefore = state.accounts.slice();
    currenciesUsed.forEach(cur => {
      const acct = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2,7),
        name: 'Cash (' + cur + ')',
        type: 'cash',
        currency: cur,
        startingBalance: 0
      };
      state.accounts.push(acct);
      created[cur] = acct.id;
    });
    unassigned.forEach(e => { e.accountId = created[e.currency === 'LBP' ? 'LBP' : 'USD']; });
    if(!(await saveEntries())){
      // Undo, so the accounts are never saved without their entries. The
      // migration runs again on the next visit.
      const createdIds = Object.values(created);
      state.entries.forEach(e => { if(createdIds.includes(e.accountId)) e.accountId = null; });
      state.accounts = accountsBefore;
      const synced = lastSynced.get(ACCOUNTS_KEY);
      await loadAccounts(); // another device may just have done this migration
      if(!lastSynced.has(ACCOUNTS_KEY)){ lastSynced.set(ACCOUNTS_KEY, synced); failedLoads.delete(ACCOUNTS_KEY); }
      return;
    }
  }
  state.accountsLegacyMigrated = true;
  await saveAccounts();
}

// currentBalance is always derived from startingBalance + every entry
// pointing at this account — never stored — so it can't drift out of sync
// no matter how entries are created, edited, or deleted.
export function computeAccountBalance(acct){
  let bal = Number(acct.startingBalance) || 0;
  state.entries.forEach(e => {
    if(e.type === 'transfer'){
      // Transfers touch two accounts at once: decrease the source by the
      // sent amount, increase the destination by the received amount
      // (same number unless the accounts are in different currencies).
      // They never fall through to the expense/income branch below, so
      // they can't also get counted as spending or earning.
      if(e.accountId === acct.id) bal -= e.amount;
      if(e.toAccountId === acct.id) bal += (e.toAmount != null ? e.toAmount : e.amount);
      return;
    }
    if(e.accountId !== acct.id) return;
    bal += (e.type === 'expense') ? -e.amount : e.amount;
  });
  return bal;
}
// Opening balances of all current accounts, per currency.
export function openingBalances(){
  const o = {usd:0, lbp:0};
  state.accounts.forEach(a => { o[a.currency === 'LBP' ? 'lbp' : 'usd'] += Number(a.startingBalance) || 0; });
  return o;
}
// The money actually available, per currency: every account's opening
// balance plus the given entries. Used by every "balance" figure (Overview,
// footer, Profile, reports) so they agree with the Accounts tab.
export function totalBalance(list){
  const s = computeStats(list), o = openingBalances();
  return {usd: s.balanceUSD + o.usd, lbp: s.balanceLBP + o.lbp};
}
// The part of that total no account shows: entries with no account, or
// whose account was deleted. Total balance = accounts + this.
export function unlinkedBalance(){
  const ids = new Set(state.accounts.map(a => a.id));
  const u = {usd:0, lbp:0};
  const add = (acctId, currency, n) => { if(!ids.has(acctId)) u[currency === 'USD' ? 'usd' : 'lbp'] += n; };
  state.entries.forEach(e => {
    if(e.type === 'transfer'){
      add(e.accountId, e.currency, -e.amount);
      add(e.toAccountId, e.toCurrency || e.currency, e.toAmount != null ? e.toAmount : e.amount);
    } else {
      add(e.accountId, e.currency, e.type === 'expense' ? -e.amount : e.amount);
    }
  });
  return u;
}
export function fmtByCurrency(n, currency){ return currency === 'LBP' ? fmtLBP(n) : fmtUSD(n); }

export function setupBills() {
  if($('bill-frequency')) $('bill-frequency').addEventListener('change', updateBillFormFieldsVisibility);
  if($('bill-currency')) $('bill-currency').addEventListener('change', ()=> populateBillAccountSelect($('bill-account').value));
  if($('btn-bill-cancel-edit')) $('btn-bill-cancel-edit').addEventListener('click', resetBillForm);
  onPress('btn-bill-add', async ()=>{
    const name = $('bill-name').value.trim();
    if(!name){ toast('Enter a bill name', true); return; }
    const amount = rawAmountNumber($('bill-amount').value);
    if(!amount || amount <= 0){ toast('Enter an amount greater than 0', true); return; }
    const frequency = $('bill-frequency') ? $('bill-frequency').value : 'monthly';
    let dueDay = parseInt($('bill-due-day').value, 10);
    if(!dueDay || dueDay < 1 || dueDay > 31) dueDay = null;
    let dueMonth = $('bill-due-month') ? parseInt($('bill-due-month').value, 10) : null;
    if(!dueMonth || dueMonth < 1 || dueMonth > 12) dueMonth = null;
    if(frequency === 'daily'){ dueDay = null; dueMonth = null; }
    if(frequency === 'monthly'){ dueMonth = null; }
    if(frequency === 'yearly' && (!dueDay || !dueMonth)){ toast('Set a month and day for a yearly bill', true); return; }
    const currency = $('bill-currency').value;
    const category = $('bill-category').value || '';
    const accountId = $('bill-account').value || null;

    if(state.editingBillId){
      const b = state.bills.find(x=>x.id===state.editingBillId);
      if(b){ b.name = name; b.frequency = frequency; b.dueDay = dueDay; b.dueMonth = dueMonth; b.currency = currency; b.amount = amount; b.category = category; b.accountId = accountId; }
      const ok = await saveBills('Bill updated');
      if(ok){ resetBillForm(); renderBills(); renderOverviewBills(); renderReminders(); }
    } else {
      const ok = await addRecord('bill', BILLS_KEY, v => v, {
        name, frequency, dueDay, dueMonth, currency, amount, category, accountId,
        createdAt: todayISO(), paidPeriods: {}
      }, ()=> saveBills('Bill added'));
      if(ok){ resetBillForm(); renderBills(); renderOverviewBills(); renderReminders(); }
    }
  });
}
