// What each category is used for: this month, over all time, and in budgets, bills and recurring payments.
import { state } from '../state.js';
import { computeStats, filterEntries } from './statistics.js';
import { FEE_CATEGORY } from './transfer-fee.js';

const HUES = 8; // the colours in tokens.css; every category after them is grey
export const hueOf = (rank) => (rank < HUES ? `var(--cat-${rank + 1})` : 'var(--cat-other)');

const SALARY = 'Salary';
// The app records these by itself, so they need no place in the list.
const AUTOMATIC = { expense: FEE_CATEGORY, income: SALARY };
const isOfKind = { expense: (e) => e.type === 'expense', income: (e) => e.type === 'income' || e.type === 'salary' };
const nameOf = (e) => e.category || (e.type === 'salary' ? SALARY : '');

const nothing = () => ({ count: 0, USD: 0, LBP: 0, last: '', types: new Set() });

/* Every category of a kind, 'expense' or 'income': the ones in the list first, then names that only
   entries still hold. The most used this month comes first; the others keep the order of the list.
   A category has the same colour here as on Overview: both go by the totals of this month. */
export function categoryUse(kind, now = new Date()) {
  const listed = kind === 'expense' ? state.EXPENSE_CATS : state.INCOME_CATS;
  const month = computeStats(filterEntries({ year: now.getFullYear(), month: now.getMonth() }));
  const byCat = kind === 'expense' ? month.expenseByCat : month.incomeByCat;
  const ranked = Object.keys(byCat).filter((name) => byCat[name].relUSD > 0).sort((a, b) => byCat[b].relUSD - byCat[a].relUSD);
  const total = ranked.reduce((sum, name) => sum + byCat[name].relUSD, 0);

  const ever = new Map(listed.map((name) => [name, nothing()]));
  for (const e of state.entries) {
    const name = nameOf(e);
    if (!isOfKind[kind](e) || !name) continue;
    if (!ever.has(name)) ever.set(name, nothing());
    const use = ever.get(name);
    use.count += 1;
    use[e.currency === 'USD' ? 'USD' : 'LBP'] += Number(e.amount) || 0;
    use.types.add(e.type);
    if (String(e.date) > use.last) use.last = String(e.date);
  }

  const count = (list) => {
    const counts = new Map();
    for (const { category } of list) counts.set(category, (counts.get(category) || 0) + 1);
    return counts;
  };
  const rules = count(state.recurring.filter((r) => r.type === kind));
  const budgets = count(kind === 'expense' ? state.budgets.categories : []);
  const bills = count(kind === 'expense' ? state.bills : []);

  const inList = new Set(listed);
  const rows = [...ever].map(([name, all]) => {
    const rank = ranked.indexOf(name);
    return {
      name, all, rank,
      listed: inList.has(name),
      automatic: name === AUTOMATIC[kind],
      month: rank < 0 ? null : { ...byCat[name], share: (byCat[name].relUSD / total) * 100 },
      color: rank < 0 ? null : hueOf(rank),
      budgets: budgets.get(name) || 0, bills: bills.get(name) || 0, rules: rules.get(name) || 0,
    };
  });
  const place = (row) => (row.rank < 0 ? ranked.length : row.rank);
  return {
    rows: rows.sort((a, b) => place(a) - place(b)),
    month: kind === 'expense'
      ? { USD: month.expenseUSD, LBP: month.expenseLBP, count: month.expenseCount }
      : { USD: month.incomeUSD + month.salaryUSD, LBP: month.incomeLBP + month.salaryLBP, count: month.incomeCount + month.salaryCount },
  };
}
