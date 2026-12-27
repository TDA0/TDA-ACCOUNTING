// When a bill is due, and which period a payment belongs to.
import { BILL_FREQ_ORDER, MONTH_NAMES, state } from '../state.js';
import { escapeHtml } from '../utils/amount-input.js';
import { todayISO } from '../utils/format.js';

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

// Whether a bill is part of a reported month ('YYYY-MM') or year ('YYYY').
// The current one only holds bills that have already started.
export function billInPeriod(b, period){
  if(!b.createdAt) return true;
  const today = todayISO(), start = b.createdAt.slice(0,10);
  return today.startsWith(period) ? start <= today : start.slice(0, period.length) <= period;
}

// Bills waiting for their start date, soonest first.
export function billsStartingLater(today){
  return state.bills.filter(b => b.createdAt && b.createdAt.slice(0,10) > today)
    .sort((a,b)=> a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0);
}

// Bills that exist as of a given date, ordered daily → monthly → yearly
// then by due day, so the list reads soonest/most-frequent first.
export function billsActiveAsOf(dateStr){
  return state.bills
    .filter(b => !b.createdAt || b.createdAt.slice(0,10) <= dateStr)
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
  let paidDays = 0, daysBefore = 0;
  for(let d=1; d<=totalDays; d++){
    const key = `${y}-${String(mZeroIndexed+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    if(b.createdAt && key < b.createdAt.slice(0,10)){ daysBefore++; continue; } // not a bill yet
    if(b.paidPeriods && b.paidPeriods[key]) paidDays++;
  }
  return {paidDays, totalDays: totalDays - daysBefore};
}
