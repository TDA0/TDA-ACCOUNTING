// An account can't pay out more than it holds.
import { state } from '../state.js';
import { fmtByCurrency } from '../utils/format.js';
import { computeAccountBalance } from './balances.js';

// Why this expense or transfer can't be paid, or '' when it can. `replaced` is
// what it takes the place of: when editing, only what is taken on top of that
// has to be there, so an old entry can still be corrected in an account that is
// already below zero. A credit card is meant to go below zero, so it always pays.
// `fee` is what a transfer costs on top of its amount.
export function notEnoughMoney(entry, replaced = [], fee = 0){
  const account = state.accounts.find(a => a.id === entry.accountId);
  if(!account || account.type === 'credit_card' || !['expense', 'transfer'].includes(entry.type)) return '';
  const held = computeAccountBalance(account);
  const freed = -computeAccountBalance({ ...account, startingBalance: 0 }, replaced);
  const extra = entry.amount + fee - freed;
  if(extra < 0.005 || extra <= held + 0.004) return '';
  return `${fee ? 'Not enough money for the amount and the fee' : 'Not enough money'}. ${account.name} has ${fmtByCurrency(held + freed, account.currency)}. If that is wrong, correct it in Accounts.`;
}

// What an account holds once `added` is saved in the place of `replaced`.
export const balanceAfter = (account, replaced, added) => computeAccountBalance(account)
  - computeAccountBalance({ ...account, startingBalance: 0 }, replaced)
  + computeAccountBalance({ ...account, startingBalance: 0 }, added);
