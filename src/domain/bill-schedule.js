// Where each bill stands: paid, overdue, due soon, or waiting to start.
import { state } from '../state.js';
import { todayISO } from '../utils/format.js';
import { billDueDateForPeriod, billPeriodKey, billsActiveAsOf, billsStartingLater } from './bill-periods.js';

const SOON = 7; // days

const isPaidFor = (b, key) => !!b.paidPeriods?.[key];
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

/* { status, due, days } of a bill now. `due` is null when it has no due date in
   its current period; `days` are the days until then, below zero when it has passed. */
export function billStanding(b, today = todayISO()) {
  const due = billDueDateForPeriod(b);
  const days = due && daysBetween(today, due);
  const status = b.createdAt && b.createdAt.slice(0, 10) > today ? 'waiting'
    : isPaidFor(b, billPeriodKey(b)) ? 'paid'
      : days === null ? 'open'
        : days < 0 ? 'overdue' : days <= SOON ? 'soon' : 'open';
  return { status, due, days };
}

const LAST = '9999';
/* Every bill as { bill, status, due, days }. Those to pay come soonest first. */
export function billSchedule(today = todayISO()) {
  const standing = (bill) => ({ bill, ...billStanding(bill, today) });
  const active = billsActiveAsOf(today).map(standing);
  const unpaid = active.filter((b) => b.status !== 'paid').sort((a, b) => (a.due ?? LAST).localeCompare(b.due ?? LAST));
  return [...unpaid, ...active.filter((b) => b.status === 'paid'), ...billsStartingLater(today).map(standing)];
}

/* Amounts added up apart, because they are never converted: { USD, LBP }. */
export function billTotals(bills) {
  const totals = { USD: 0, LBP: 0 };
  for (const b of bills) totals[b.currency === 'LBP' ? 'LBP' : 'USD'] += Number(b.amount) || 0;
  return totals;
}

/* The bills with a due date in a month: { bill, key, due, days, status }, by day.
   Daily bills are due every day, so they are left out. A period that has ended
   without a payment is "missed": it is over, and no longer counts as left to pay. */
export function billsDueIn(year, month, today = todayISO()) {
  const first = new Date(year, month, 1), now = new Date(today + 'T00:00:00');
  const statusOf = ({ bill, key, due }) => (isPaidFor(bill, key) ? 'paid'
    : key < billPeriodKey(bill, now) ? 'missed' : due < today ? 'overdue' : 'open');
  return state.bills
    .filter((b) => b.frequency !== 'daily' && (b.frequency !== 'yearly' || b.dueMonth === month + 1))
    .map((bill) => ({ bill, key: billPeriodKey(bill, first), due: billDueDateForPeriod(bill, first) }))
    .filter(({ due }) => due)
    .map((item) => ({ ...item, days: daysBetween(today, item.due), status: statusOf(item) }))
    .sort((a, b) => a.due.localeCompare(b.due));
}

/* The first and last year that bills have something to show: from the oldest bill or
   payment, to as far as a yearly bill can be paid ahead. */
export function billYears(today = todayISO()) {
  const now = Number(today.slice(0, 4));
  const known = state.bills.flatMap((b) => [b.createdAt, ...Object.keys(b.paidPeriods || {}).filter((key) => isPaidFor(b, key))])
    .map((date) => parseInt(date, 10)).filter((year) => year > 1999 && year < 2200);
  return { first: Math.min(now, ...known), last: Math.max(now + 2, ...known) };
}
