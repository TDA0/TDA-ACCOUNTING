// The dates of a recurring transaction, as YYYY-MM-DD text.

// Advances a YYYY-MM-DD date string forward by exactly one occurrence of
// the given frequency. Monthly/yearly clamp to the last valid day of the
// target month, so e.g. a Jan 31 monthly rule lands on Feb 28/29 rather
// than overflowing into March, and keeps returning to day 31 whenever
// the month has one.
// anchorDay = the day-of-month the rule was originally set to (from its start
// date). Without it, a rule starting on the 31st would clamp to the 28th in
// February and then stay on the 28th forever (Jan 31 → Feb 28 → Mar 28 …).
export function addRecurringInterval(dateStr, frequency, anchorDay){
  const [y,m,d] = dateStr.split('-').map(Number);
  const wantDay = anchorDay && anchorDay > 0 ? anchorDay : d;
  const dt = new Date(Date.UTC(y, m-1, d));
  if(frequency === 'daily'){
    dt.setUTCDate(dt.getUTCDate()+1);
  } else if(frequency === 'weekly'){
    dt.setUTCDate(dt.getUTCDate()+7);
  } else if(frequency === 'yearly'){
    const targetYear = dt.getUTCFullYear()+1;
    const lastDay = new Date(Date.UTC(targetYear, dt.getUTCMonth()+1, 0)).getUTCDate();
    dt.setUTCFullYear(targetYear, dt.getUTCMonth(), Math.min(wantDay, lastDay));
  } else { // monthly
    const totalMonths = dt.getUTCFullYear()*12 + dt.getUTCMonth() + 1;
    const targetYear = Math.floor(totalMonths/12);
    const targetMonth = totalMonths % 12;
    const lastDay = new Date(Date.UTC(targetYear, targetMonth+1, 0)).getUTCDate();
    dt.setUTCFullYear(targetYear, targetMonth, Math.min(wantDay, lastDay));
  }
  return dt.toISOString().slice(0,10);
}

export const startDay = (rule) => rule.startDate ? Number(rule.startDate.slice(8,10)) : null;

// The first date of the rule's own schedule, counted from its start date, that
// is not before `from`.
export function firstOccurrence(rule, from){
  let date = rule.startDate || from;
  while(date < from) date = addRecurringInterval(date, rule.frequency, startDay(rule));
  return date;
}

// The next date of a rule whose start date was changed. A start still to come is
// the next date itself. Otherwise the payment that was next keeps its week, month
// or year and only its day moves, so none is skipped and none is made twice.
export function movedOccurrence(rule, next, today){
  if(!next || rule.startDate > today) return firstOccurrence(rule, today);
  if(rule.frequency === 'monthly') return firstOccurrence(rule, next.slice(0, 7) + '-01');
  if(rule.frequency === 'yearly') return firstOccurrence(rule, next.slice(0, 4) + '-01-01');
  if(rule.frequency === 'daily') return firstOccurrence(rule, next);
  const from = new Date(next + 'T00:00:00Z');
  from.setUTCDate(from.getUTCDate() - 3);
  return firstOccurrence(rule, from.toISOString().slice(0, 10));
}

// A rule with nothing left to add: its next date is past its end date.
export const recurringEnded = (rule) => !!rule.endDate && !!rule.nextDate && rule.nextDate > rule.endDate;

const isDate = (text) => /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text));

/* The dates still to come of a rule, in order: those before `until`, at most `limit`. */
export function datesToCome(rule, until, limit = Infinity){
  const dates = [];
  if(!isDate(rule.nextDate)) return dates;
  for(let date = rule.nextDate; date < until && dates.length < limit; date = addRecurringInterval(date, rule.frequency, startDay(rule))){
    if(rule.endDate && date > rule.endDate) break;
    dates.push(date);
  }
  return dates;
}

export const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5);
export function addDays(date, count){
  const moved = new Date(date + 'T00:00:00Z');
  moved.setUTCDate(moved.getUTCDate() + count);
  return moved.toISOString().slice(0, 10);
}

const DAY = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const SHORT_DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const DAY_OF_YEAR = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
/* "Fri, Jan 1", "Jan 1" without its weekday, or "Aug 20, 2027" when it is far off or the year is asked for. Anything else stays as it is. */
export function dayName(date, { today, year = false, weekday = true } = {}){
  if(!isDate(date)) return String(date ?? '');
  const far = today && Math.abs(daysBetween(today, date)) > 180;
  return (year || far ? DAY_OF_YEAR : weekday ? DAY : SHORT_DAY).format(new Date(date + 'T00:00:00Z'));
}
export function daysAway(today, date){
  const days = daysBetween(today, date);
  if(!Number.isFinite(days)) return '';
  return days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days > 1 ? `in ${days} days` : 'Due now';
}
