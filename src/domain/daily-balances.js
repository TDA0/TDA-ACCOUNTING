// The total balance at the end of each of the last days, for the line on Overview.
import { state } from '../state.js';
import { isoLocal } from '../utils/format.js';
import { totalBalance } from './balances.js';

/* What each entry changes in the total of all accounts: { usd, lbp }. An entry without
   an account changes nothing, as in totalBalance. */
function changeOf(entry, currencyOf) {
  const change = { usd: 0, lbp: 0 };
  const add = (accountId, amount) => { if (currencyOf.has(accountId)) change[currencyOf.get(accountId)] += amount; };
  if (entry.type === 'transfer') {
    add(entry.accountId, -entry.amount);
    add(entry.toAccountId, entry.toAmount ?? entry.amount);
  } else add(entry.accountId, entry.type === 'expense' ? -entry.amount : entry.amount);
  return change;
}

/* Goes back from the balance as it is now, so the last day is always the balance the
   page shows. That balance counts entries dated later too, so they belong to the last day. */
export function dailyBalances(today, count) {
  const currencyOf = new Map(state.accounts.map((a) => [a.id, a.currency === 'LBP' ? 'lbp' : 'usd']));
  const days = Array.from({ length: count }, (_, i) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - (count - 1 - i)));
  const place = new Map(days.map((day, i) => [isoLocal(day), i]));
  const last = isoLocal(today);
  const changes = days.map(() => ({ usd: 0, lbp: 0 }));
  for (const entry of state.entries) {
    const at = entry.date > last ? count - 1 : place.get(entry.date);
    if (at === undefined) continue;
    const change = changeOf(entry, currencyOf);
    changes[at].usd += change.usd;
    changes[at].lbp += change.lbp;
  }
  let { usd, lbp } = totalBalance(state.entries);
  const balances = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    balances[i] = { day: days[i], usd, lbp };
    usd -= changes[i].usd;
    lbp -= changes[i].lbp;
  }
  return balances;
}
