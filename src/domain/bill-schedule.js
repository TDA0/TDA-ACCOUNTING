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

/* The bills with a due date in a month: { bill, key, due, status }, by day.
   Daily bills are due every day, so they are left out. */
export function billsDueIn(year, month, today = todayISO()) {
  const first = new Date(year, month, 1);
  return state.bills
    .filter((b) => b.frequency !== 'daily' && (b.frequency !== 'yearly' || b.dueMonth === month + 1))
    .map((bill) => ({ bill, key: billPeriodKey(bill, first), due: billDueDateForPeriod(bill, first) }))
    .filter(({ due }) => due)
    .map((item) => ({ ...item, status: isPaidFor(item.bill, item.key) ? 'paid' : item.due < today ? 'overdue' : 'open' }))
    .sort((a, b) => a.due.localeCompare(b.due));
}
