// What each account held at the end of each of the last days, and the total of all
// accounts per currency, for the lines on Overview and Accounts.
import { state } from '../state.js';
import { isoLocal } from '../utils/format.js';
import { computeAccountBalance } from './balances.js';

/* What an entry changes, as [account id, amount] pairs. A transfer changes two accounts. */
export function movesOf(entry) {
  if (entry.type !== 'transfer') return [[entry.accountId, entry.type === 'expense' ? -entry.amount : entry.amount]];
  return [[entry.accountId, -entry.amount], [entry.toAccountId, entry.toAmount ?? entry.amount]];
}

const daysUntil = (today, count) => Array.from({ length: count }, (_, i) =>
  new Date(today.getFullYear(), today.getMonth(), today.getDate() - (count - 1 - i)));

/* Account id -> its balance on each day, first day first. Goes back from the balance as it is
   now, so the last day is always the balance the page shows. That balance counts entries
   dated later too, so they belong to the last day. */
export function accountBalances(today, count) {
  const place = new Map(daysUntil(today, count).map((day, i) => [isoLocal(day), i]));
  const last = isoLocal(today);
  const changes = new Map(state.accounts.map((a) => [a.id, new Array(count).fill(0)]));
  for (const entry of state.entries) {
    const at = entry.date > last ? count - 1 : place.get(entry.date);
    if (at === undefined) continue;
    for (const [id, amount] of movesOf(entry)) if (changes.has(id)) changes.get(id)[at] += amount;
  }
  return new Map(state.accounts.map((account) => {
    const balances = [];
    let balance = computeAccountBalance(account);
    for (let i = count - 1; i >= 0; i -= 1) {
      balances[i] = balance;
      balance -= changes.get(account.id)[i];
    }
    return [account.id, balances];
  }));
}

/* The totals of all accounts: { day, usd, lbp } for each day. */
export function dailyBalances(today, count) {
  const byAccount = accountBalances(today, count);
  return daysUntil(today, count).map((day, i) => {
    const total = { day, usd: 0, lbp: 0 };
    for (const account of state.accounts) total[account.currency === 'LBP' ? 'lbp' : 'usd'] += byAccount.get(account.id)[i];
    return total;
  });
}
