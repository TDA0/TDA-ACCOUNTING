// What was spent this month against a budget.
import { state } from '../state.js';
import { otherCurrency, relLBP, relUSD } from './entry-amounts.js';
import { filterEntries } from './statistics.js';

// Spend for the *current calendar month*, real transactions only —
// pulled straight from `entries` (the same array the whole app is
// backed by, loaded from Supabase/local storage). Only type==='expense'
// counts; income, salary, and — critically — transfers between the
// user's own accounts (type==='transfer') never reduce a budget.
function currentMonthExpenses(category){
  const now = new Date();
  return filterEntries({year: now.getFullYear(), month: now.getMonth()})
    .filter(e => e.type === 'expense' && (!category || e.category === category));
}
const total = (list, amountOf) => list.reduce((sum, e) => sum + amountOf(e), 0);
// Converting leaves tiny fractions, which must not push a budget that is exactly used up over its limit.
const toCents = (n) => Math.round(n * 100) / 100;

function computeBudgetStatus(budgetAmt, spentAmt){
  const remaining = budgetAmt - spentAmt;
  return {
    budgetAmt, spentAmt, remaining,
    pct: Math.round((spentAmt / budgetAmt) * 100),
    over: spentAmt > budgetAmt
  };
}

/* How each limit of a budget stands this month: [{ currency, budgetAmt, spentAmt, …, other }].
   With one limit, what was paid in USD and in LBP both count toward it, each payment at the
   rate saved with it; `other` is the part paid in the other currency, before and after converting.
   With a limit in both currencies, each counts only what was paid in its own. */
export function budgetStatuses(usdLimit, lbpLimit, category){
  const limits = [['USD', usdLimit], ['LBP', lbpLimit]].filter(([, limit]) => limit > 0);
  if(!limits.length) return [];
  const spent = currentMonthExpenses(category);
  return limits.map(([currency, limit]) => {
    const own = total(spent.filter(e => e.currency === currency), e => e.amount);
    const others = limits.length === 1 ? spent.filter(e => e.currency !== currency) : [];
    const counted = total(others, currency === 'USD' ? relUSD : relLBP);
    return {
      currency,
      ...computeBudgetStatus(limit, toCents(own + counted)),
      other: others.length ? { currency: otherCurrency(currency), amount: total(others, e => e.amount), counted } : null
    };
  });
}
export const overallBudgetStatuses = () => budgetStatuses(state.budgets.overallUSD, state.budgets.overallLBP, null);
export const categoryBudgetStatuses = (budget) => budgetStatuses(budget.usd, budget.lbp, budget.category);

/* How far the month is: today's day, the days it has, and the share of it that has begun. */
export function monthProgress(now = new Date()){
  const day = now.getDate(), days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return { day, days, share: day / days };
}
/* What can still be spent each day, today included, until the month ends. Rounded down,
   so spending it every day never passes the limit. 0 on the last day, or when nothing is left. */
export function leftPerDay(status, { day, days } = monthProgress()){
  if(status.remaining <= 0 || day === days) return 0;
  return Math.floor(status.remaining / (days - day + 1) * 100 + 1e-6) / 100;
}
/* 'over', 'close' from 80%, where the reminder starts, or 'within'. */
export const budgetLevel = (status) => (status.over ? 'over' : status.pct >= 80 ? 'close' : 'within');

/* All category budgets together: how many stand at each level, and what is left per currency.
   A budget that is over takes nothing from what is left in the others. */
export function categoryBudgetsSummary(){
  const summary = { over: 0, close: 0, within: 0, left: {} };
  for(const budget of state.budgets.categories){
    const lines = categoryBudgetStatuses(budget);
    if(!lines.length) continue;
    summary[budgetLevel(fullest(lines))] += 1;
    for(const { currency, remaining } of lines) summary.left[currency] = (summary.left[currency] ?? 0) + Math.max(0, remaining);
  }
  return summary;
}
/* The limit that is used up the most. */
export const fullest = (lines) => lines.reduce((most, line) => (line.spentAmt / line.budgetAmt > most.spentAmt / most.budgetAmt ? line : most));
