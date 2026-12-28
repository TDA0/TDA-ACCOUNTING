// One bill as a row: in the list on the Bills page, and in the printed report.
import { icon } from '../../icons/icons.js';
import { state } from '../../state.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { fmtByCurrency } from '../../utils/format.js';
import { billDueLabel, billPeriodKey, billPeriodLabel, dailyBillReportStats, monthKeyFor, periodName, periodsPaidAhead } from '../../domain/bill-periods.js';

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

/* "Due in 2 days", "Overdue by 6 days", "Paid (this month)" … */
export function standingLabel({ bill, status, days }){
  if(status === 'waiting') return `Starts ${startLabel(bill)}`;
  if(status === 'paid') return `paid (${billPeriodLabel(bill)})`;
  if(days === null) return `unpaid (${billPeriodLabel(bill)})`;
  if(days < 0) return days === -1 ? 'Overdue by 1 day' : `Overdue by ${-days} days`;
  return days === 0 ? 'Due today' : days === 1 ? 'Due tomorrow' : `Due in ${days} days`;
}
// A page from a calendar with the day it is due, or a check mark once it is paid.
function dayTile({ bill, status, due }){
  if(status === 'paid') return icon('check');
  if(!due || status === 'waiting' || bill.frequency === 'daily') return icon(bill.frequency === 'daily' ? 'recurring' : 'bills');
  const day = new Date(due + 'T00:00:00');
  return `<small>${day.toLocaleDateString('en-US', {weekday:'short'})}</small><b>${day.getDate()}</b>`;
}

/* `item` is { bill, status, due, days } from billSchedule. */
export function billRow(item){
  const { bill: b, status } = item;
  const id = escapeHtml(b.id);
  const paid = status === 'paid', waiting = status === 'waiting';
  const account = billAccount(b);
  const how = paid ? paidWith(b, billPeriodKey(b)) : '';
  return `
    <article class="bill-row is-${status}" data-billid="${id}" data-glide="${id}">
      <span aria-hidden="true" class="bill-row__day">${dayTile(item)}</span>
      <div class="bill-row__head">
        <h4 translate="no">${escapeHtml(b.name)}</h4>
        <span class="bill-row__amount">${fmtByCurrency(b.amount, b.currency)}</span>
      </div>
      <div class="bill-row__facts">
        <span class="lr-tag bill-row__status">${standingLabel(item)}</span>
        <span>${billDueLabel(b)}</span>
        ${b.category ? `<span data-saved>${escapeHtml(b.category)}</span>` : ''}
        ${account ? `<span class="bill-row-account">Paid from ${escapeHtml(account.name)}</span>` : ''}
        ${how ? `<span class="bill-row-paid">Paid with ${how}</span>` : ''}
      </div>
      <div class="bill-row__pay">
        ${waiting ? '' : `<button class="btn small ${paid?'quiet':'primary'} bill-toggle-btn" data-id="${id}">${paid ? 'Mark unpaid' : 'Mark paid'}</button>`}
        ${waiting || paid ? `<button class="btn small quiet bill-ahead-btn" data-id="${id}">Pay ahead</button>` : ''}
      </div>
      <div class="bill-row__more">
        <button aria-label="Edit" class="btn icon bill-edit-btn" data-id="${id}" title="Edit">${icon('edit')}</button>
        <button aria-label="Delete" class="btn icon bill-del-btn" data-id="${id}" title="Delete">${icon('delete')}</button>
      </div>
      ${paidAheadList(b)}
    </article>
  `;
}

// Report-table row for one bill in a given reported month. Daily bills
// don't collapse into a single paid/unpaid for a whole month, so they get
// an "X/Y days paid" status instead.
export function billReportRow(b, y, mZeroIndexed){
  let amount = fmtByCurrency(b.amount, b.currency), status;
  if(b.frequency === 'daily'){
    const stats = dailyBillReportStats(b, y, mZeroIndexed);
    amount += '/day';
    status = stats.totalDays === 0 ? '—' : `${stats.paidDays}/${stats.totalDays} days`;
  } else {
    const paid = !!b.paidPeriods?.[b.frequency === 'yearly' ? String(y) : monthKeyFor(y, mZeroIndexed)];
    status = `<span class="rpt-tag ${paid ? 'paid' : 'unpaid'}">${paid ? 'Paid' : 'Unpaid'}</span>`;
  }
  return `
    <tr>
      <td translate="no">${escapeHtml(b.name)}</td>
      <td data-saved>${escapeHtml(b.category || '—')}</td>
      <td>${billDueLabel(b)}</td>
      <td class="num">${amount}</td>
      <td class="center">${status}</td>
    </tr>
  `;
}
