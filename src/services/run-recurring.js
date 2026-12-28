// Adds the entries of recurring transactions that have come due.
import { saveEntries, saveRecurring } from './records.js';
import { revertToStored } from './storage.js';
import { notEnoughMoney } from '../domain/enough-money.js';
import { onlyAccountId } from '../domain/link-entries.js';
import { RECURRING_KEY, state } from '../state.js';
import { todayISO } from '../utils/format.js';

// Advances a YYYY-MM-DD date string forward by exactly one occurrence of
// the given frequency. Monthly/yearly clamp to the last valid day of the
// target month, so e.g. a Jan 31 monthly rule lands on Feb 28/29 rather
// than overflowing into March, and keeps returning to day 31 whenever
// the month has one.
// anchorDay = the day-of-month the rule was originally set to (from its start
// date). Without it, a rule starting on the 31st would clamp to the 28th in
// February and then stay on the 28th forever (Jan 31 → Feb 28 → Mar 28 …).
function addRecurringInterval(dateStr, frequency, anchorDay){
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

const startDay = (rule) => rule.startDate ? Number(rule.startDate.slice(8,10)) : null;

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

// Generates ledger entries for every active recurring rule whose next
// occurrence has arrived (nextDate <= today). This is the only place
// recurring rules ever touch the ledger, and it only ever appends new
// entries — it never edits or removes an entry that already exists,
// generated or manual. Each generated entry is stamped with recurringId
// + occurrenceDate, and that pair is checked before every insert, so a
// rule can never generate the same occurrence twice even if this runs
// more than once (e.g. reopening the app later the same day, or a
// slow/duplicate save). A rule whose end date has passed is switched
// off automatically rather than left silently stuck.
export async function processRecurringTransactions(){
  if(!state.recurring.length) return;
  const today = todayISO();
  let entriesChanged = false;
  let rulesChanged = false;

  // Money coming in first, so a salary and the rent it pays can fall due together.
  const inOrder = [...state.recurring.filter(r => r.type !== 'expense'), ...state.recurring.filter(r => r.type === 'expense')];
  inOrder.forEach(rule=>{
    if(!rule.active || !rule.nextDate) return;
    const accountId = recurringAccountId(rule);
    if(!accountId) return; // what is due stays due until an account is chosen
    let guard = 0; // safety valve against any pathological infinite loop
    while(rule.nextDate <= today && guard < 2000){
      guard++;
      if(recurringEnded(rule)){
        rule.active = false;
        rulesChanged = true;
        break;
      }
      const already = state.entries.some(e => e.recurringId === rule.id && e.occurrenceDate === rule.nextDate);
      if(!already){
        // What the account can't pay yet stays due, and so does the rest of this rule.
        if(notEnoughMoney({ type: rule.type, amount: rule.amount, accountId })) break;
        state.entries.push({
          id: Date.now().toString(36) + Math.random().toString(36).slice(2,7),
          date: rule.nextDate,
          type: rule.type,
          currency: rule.currency,
          amount: rule.amount,
          category: rule.category,
          note: rule.name || '',
          accountId,
          recurringId: rule.id,
          occurrenceDate: rule.nextDate,
          // Frozen at generation time, same as a manual entry — a rate
          // change afterward never touches this occurrence.
          rate: state.currentExchangeRate
        });
        entriesChanged = true;
      }
      rule.nextDate = addRecurringInterval(rule.nextDate, rule.frequency, startDay(rule));
      rulesChanged = true;
    }
  });

  // The rules only move on once the entries they created are saved.
  if(entriesChanged && !(await saveEntries('Recurring transactions added'))){ revertToStored(RECURRING_KEY); return; }
  if(rulesChanged) await saveRecurring();
}

// The account a rule's new entries use: its own, else the only one in its
// currency. '' when that leaves a choice, so nothing is ever added without an
// account. An older rule may point at a deleted account, or at one in the other
// currency: taking 100 USD off an LBP account as 100 LBP would corrupt it.
export function recurringAccountId(rule){
  const own = state.accounts.some(a => a.id === rule.accountId && a.currency === rule.currency);
  return own ? rule.accountId : onlyAccountId(rule.currency);
}

// A rule with nothing left to add: its next date is past its end date.
export const recurringEnded = (rule) => !!rule.endDate && !!rule.nextDate && rule.nextDate > rule.endDate;

// Why an occurrence that is due has not been added: 'account', 'money', or ''.
export function recurringWaitsFor(rule){
  if(!rule.active || !rule.nextDate || rule.nextDate > todayISO() || recurringEnded(rule)) return '';
  const accountId = recurringAccountId(rule);
  if(!accountId) return 'account';
  return notEnoughMoney({ type: rule.type, amount: rule.amount, accountId }) ? 'money' : '';
}
