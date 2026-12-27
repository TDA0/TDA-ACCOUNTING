import { computeStats } from './statistics.js';

const groupBy = (list, keyOf) => {
  const groups = new Map();
  for(const e of list){
    const key = keyOf(e);
    if(!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  }
  return [...groups].sort(([a], [b]) => b.localeCompare(a));
};

/* Money in and out of a list of entries. Salary is income. Transfers only move
   money between the user's own accounts, so they are counted apart and never
   added. approxUSD converts each entry at its own stored rate. */
export function moneyTotals(list){
  const s = computeStats(list);
  return {
    expense: { count: s.expenseCount, usd: s.expenseUSD, lbp: s.expenseLBP, approxUSD: s.expenseRelUSD },
    income: { count: s.incomeCount + s.salaryCount, usd: s.incomeUSD + s.salaryUSD, lbp: s.incomeLBP + s.salaryLBP, approxUSD: s.incomeRelUSD + s.salaryRelUSD },
    transfers: s.transferCount,
  };
}

/* The totals of a list: all of it, each year, and each month of that year,
   newest first. Periods that hold only transfers are left out. */
export function totalsByPeriod(list){
  const money = list.filter(e => e.type !== 'transfer');
  return {
    all: moneyTotals(list),
    years: groupBy(money, e => String(e.date).slice(0, 4)).map(([year, inYear]) => ({
      year,
      totals: moneyTotals(inYear),
      months: groupBy(inYear, e => String(e.date).slice(0, 7)).map(([month, inMonth]) => ({ month, totals: moneyTotals(inMonth) })),
    })),
  };
}
