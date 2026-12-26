// What was spent this month against a budget.
import { filterEntries } from './statistics.js';

// Spend for the *current calendar month*, real transactions only —
// pulled straight from `entries` (the same array the whole app is
// backed by, loaded from Supabase/local storage). Only type==='expense'
// counts; income, salary, and — critically — transfers between the
// user's own accounts (type==='transfer') never reduce a budget.
export function currentMonthExpenseTotals(category){
  const now = new Date();
  const list = filterEntries({year: now.getFullYear(), month: now.getMonth()});
  let usd = 0, lbp = 0;
  list.forEach(e=>{
    if(e.type !== 'expense') return;
    if(category && e.category !== category) return;
    if(e.currency === 'USD') usd += e.amount; else lbp += e.amount;
  });
  return {usd, lbp};
}

export function computeBudgetStatus(budgetAmt, spentAmt){
  if(!budgetAmt || budgetAmt <= 0) return null;
  const remaining = budgetAmt - spentAmt;
  return {
    budgetAmt, spentAmt, remaining,
    pct: Math.round((spentAmt / budgetAmt) * 100),
    over: spentAmt > budgetAmt
  };
}
