// What went through one account, and how the money of a currency is spread over its accounts.
import { state } from '../state.js';
import { computeAccountBalance } from './balances.js';
import { movesOf } from './daily-balances.js';

/* The entries of an account, newest first, each with what it changed there. */
export function accountEntries(id) {
  return state.entries
    .filter((e) => e.accountId === id || (e.type === 'transfer' && e.toAccountId === id))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
    .map((entry) => ({ entry, change: movesOf(entry).reduce((sum, [to, amount]) => (to === id ? sum + amount : sum), 0) }));
}

/* Money in and out during a month ("2026-12"). Transfers count, because they change the account. */
export function monthOfAccount(moves, month) {
  const total = { in: 0, out: 0 };
  for (const { entry, change } of moves) {
    if (String(entry.date).startsWith(month)) total[change < 0 ? 'out' : 'in'] += Math.abs(change);
  }
  return total;
}

/* Each account's part of the money in a currency. An account below zero has no part of it.
   Past `limit` accounts the smallest become one: { account: null }. */
export function sharesOf(currency, limit = 5) {
  const held = state.accounts.filter((a) => a.currency === currency)
    .map((account) => ({ account, amount: computeAccountBalance(account) }));
  const below = held.filter((h) => h.amount <= -0.005).length;
  const positive = held.filter((h) => h.amount >= 0.005);
  const all = positive.reduce((sum, h) => sum + h.amount, 0);
  const share = (list) => list.reduce((sum, h) => sum + h.amount, 0) / all;
  let shown = positive, rest = [];
  if (positive.length > limit) {
    const largest = new Set([...positive].sort((a, b) => b.amount - a.amount).slice(0, limit - 1));
    shown = positive.filter((h) => largest.has(h));
    rest = positive.filter((h) => !largest.has(h));
  }
  const parts = shown.map((h) => ({ account: h.account, share: share([h]) }));
  if (rest.length) parts.push({ account: null, share: share(rest) });
  return { parts, below };
}
