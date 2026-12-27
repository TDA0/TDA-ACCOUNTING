// Account balances and the total balance.
import { state } from '../state.js';

// currentBalance is always derived from startingBalance + every entry
// pointing at this account — never stored — so it can't drift out of sync
// no matter how entries are created, edited, or deleted.
export function computeAccountBalance(acct, list = state.entries){
  let bal = Number(acct.startingBalance) || 0;
  list.forEach(e => {
    if(e.type === 'transfer'){
      // Transfers touch two accounts at once: decrease the source by the
      // sent amount, increase the destination by the received amount
      // (same number unless the accounts are in different currencies).
      // They never fall through to the expense/income branch below, so
      // they can't also get counted as spending or earning.
      if(e.accountId === acct.id) bal -= e.amount;
      if(e.toAccountId === acct.id) bal += (e.toAmount != null ? e.toAmount : e.amount);
      return;
    }
    if(e.accountId !== acct.id) return;
    bal += (e.type === 'expense') ? -e.amount : e.amount;
  });
  return bal;
}

// Opening balances of all current accounts, per currency.
export function openingBalances(){
  const o = {usd:0, lbp:0};
  state.accounts.forEach(a => { o[a.currency === 'LBP' ? 'lbp' : 'usd'] += Number(a.startingBalance) || 0; });
  return o;
}

// The balance, per currency: the total of all accounts, counting the given
// entries. Used by every "balance" figure (Overview, footer, Profile,
// reports) so they agree with the Accounts tab.
export function totalBalance(list){
  const total = {usd:0, lbp:0};
  state.accounts.forEach(a => { total[a.currency === 'LBP' ? 'lbp' : 'usd'] += computeAccountBalance(a, list); });
  return total;
}

// What the balance leaves out: entries with no account, or whose account was
// deleted.
export function unlinkedBalance(list){
  const ids = new Set(state.accounts.map(a => a.id));
  const u = {usd:0, lbp:0};
  const add = (acctId, currency, n) => { if(!ids.has(acctId)) u[currency === 'USD' ? 'usd' : 'lbp'] += n; };
  list.forEach(e => {
    if(e.type === 'transfer'){
      add(e.accountId, e.currency, -e.amount);
      add(e.toAccountId, e.toCurrency || e.currency, e.toAmount != null ? e.toAmount : e.amount);
    } else {
      add(e.accountId, e.currency, e.type === 'expense' ? -e.amount : e.amount);
    }
  });
  return u;
}

// Global account-name lookup usable from any stats/report helper,
// regardless of which local scope defined its own acctName() shorthand.
export function accountNameOf(id){
  if(!id) return 'No account';
  const a = state.accounts.find(x=>x.id===id);
  return a ? a.name : 'Deleted account';
}
