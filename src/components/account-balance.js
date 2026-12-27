// The line under an account list that says what the chosen account holds.
import { computeAccountBalance } from '../domain/balances.js';
import { state } from '../state.js';
import { $, fmtByCurrency } from '../utils/format.js';

export function showAccountBalance(lineId, accountId){
  const account = state.accounts.find(a => a.id === accountId);
  $(lineId).textContent = account ? `Balance: ${fmtByCurrency(computeAccountBalance(account), account.currency)}` : '';
}
// For a <select id="x">, whose line is <p id="x-balance">.
export const showChosenBalance = (selectId) => showAccountBalance(selectId + '-balance', $(selectId).value);
export const watchChosenBalance = (selectId) => $(selectId).addEventListener('change', ()=> showChosenBalance(selectId));
