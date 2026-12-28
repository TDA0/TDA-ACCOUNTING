// The fee of a transfer or exchange. It is an expense of the account the money
// left, kept as an entry of its own, so balances, budgets and reports count it
// like any other. Its id is made from the transfer's, so each has at most one.
import { state } from '../state.js';

export const FEE_CATEGORY = 'Fees';
export const feeIdOf = (transferId) => transferId + '-fee';
export const feeOf = (transfer) => state.entries.find(e => e.id === feeIdOf(transfer.id) && e.type === 'expense');
export const isFee = (entry) => entry.type === 'expense' && String(entry.id).endsWith('-fee');
/* The same entries, with each fee right after the transfer it was paid for. */
export function feesAfterTransfers(list){
  const fees = new Map(list.filter(isFee).map(e => [e.id, e]));
  const paid = new Set(list.filter(e => e.type === 'transfer').map(e => feeIdOf(e.id)));
  return list.filter(e => !fees.has(e.id) || !paid.has(e.id))
    .flatMap(e => e.type === 'transfer' && fees.has(feeIdOf(e.id)) ? [e, fees.get(feeIdOf(e.id))] : [e]);
}
/* An entry and, for a transfer, its fee. */
export const withItsFee = (entry) => [entry, feeOf(entry)].filter(Boolean);

/* The entries with this transfer's fee set to `amount`, at `rate` LBP per dollar. 0 takes it out. */
export function withFee(entries, transfer, amount, rate = state.currentExchangeRate){
  const id = feeIdOf(transfer.id), before = entries.find(e => e.id === id);
  const others = entries.filter(e => e.id !== id);
  if(!(amount > 0)) return others;
  return [...others, {
    category: FEE_CATEGORY, note: '', receipt: null, ...before,
    id, type: 'expense', date: transfer.date, accountId: transfer.accountId, currency: transfer.currency, amount, rate,
  }];
}
/* A fee that is changed into something else no longer belongs to its transfer, which
   would otherwise replace or delete it. It goes on under an id of its own. */
export const ownId = (entry, type, newId) => entry.id.endsWith('-fee') && type !== 'expense' ? newId() : entry.id;

/* The entries without this one, and without its fee if it is a transfer. */
export const withoutEntry = (entries, id) => entries.filter(e => e.id !== id && e.id !== feeIdOf(id));
