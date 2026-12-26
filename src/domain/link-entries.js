// Entries that belong to no account, and what linking them would change.
import { computeAccountBalance } from './balances.js';
import { state } from '../state.js';

// The account a new entry goes to unless another is chosen: the only one in
// that currency. With several there is no telling, so none is picked.
export function defaultAccountId(currency){
  const list = state.accounts.filter(a => a.currency === currency);
  return list.length === 1 ? list[0].id : '';
}

// An entry has one side; a transfer has two, each in its own currency.
function sidesOf(e){
  const main = { field: 'accountId', currency: e.currency, change: e.type === 'income' || e.type === 'salary' ? e.amount : -e.amount };
  if(e.type !== 'transfer') return [main];
  return [main, { field: 'toAccountId', currency: e.toCurrency || e.currency, change: e.toAmount != null ? e.toAmount : e.amount }];
}

// Every side without an account. `deleted` marks one whose account no longer exists.
export function unlinkedSides(){
  const known = new Set(state.accounts.map(a => a.id));
  return state.entries.flatMap(e => sidesOf(e)
    .filter(side => !known.has(e[side.field]))
    .map(side => ({ ...side, id: e.id, deleted: !!e[side.field] })));
}

// What linking would do. `targets` is { USD: accountId, LBP: accountId }; a
// currency without a target stays as it is. Nothing is changed here.
export function planLinks(targets, includeDeleted){
  const links = unlinkedSides()
    .filter(side => targets[side.currency] && (includeDeleted || !side.deleted))
    .map(side => ({ ...side, accountId: targets[side.currency] }));
  const accounts = state.accounts.filter(a => Object.values(targets).includes(a.id)).map(a => {
    const now = computeAccountBalance(a);
    return { account: a, now, after: links.filter(l => l.accountId === a.id).reduce((sum, l) => sum + l.change, now) };
  });
  return { links, accounts };
}

// The entries with the links applied, as new objects: the ones on the page
// stay as they were until this is saved.
export function withLinks(entries, links){
  const byEntry = new Map();
  links.forEach(l => byEntry.set(l.id, { ...byEntry.get(l.id), [l.field]: l.accountId }));
  return entries.map(e => byEntry.has(e.id) ? { ...e, ...byEntry.get(e.id) } : e);
}

// The starting balance that makes an account hold `balance` today.
export function startingBalanceFor(acct, balance){
  const moved = computeAccountBalance(acct) - (Number(acct.startingBalance) || 0);
  return Math.round((balance - moved) * 100) / 100;
}
