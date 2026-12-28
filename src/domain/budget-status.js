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
