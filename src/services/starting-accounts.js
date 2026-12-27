// The cash accounts everyone starts with, one in USD and one in LBP.
import { loadAccounts, saveAccounts, saveEntries } from './records.js';
import { failedLoads, lastSynced } from './storage.js';
import { ACCOUNTS_KEY, state } from '../state.js';

const currencyOf = (record) => record.currency === 'LBP' ? 'LBP' : 'USD';
// The id is the same on every device, so two devices starting at once make
// one account, not two.
const startingCash = (currency) => ({
  id: 'cash-' + currency.toLowerCase(), name: 'Cash ' + currency, type: 'cash', currency, startingBalance: 0
});

// Runs once per user, new or existing. Someone who already has a cash account
// in a currency keeps that one. Deleting one later doesn't bring it back.
export async function addStartingAccounts(){
  if(state.accountsLegacyMigrated && state.startingCashAdded) return;
  if(!state.accountsLegacyMigrated && !(await linkEntriesFromBeforeAccounts())) return;
  for(const currency of ['USD', 'LBP']){
    if(!state.accounts.some(a => a.type === 'cash' && a.currency === currency)) state.accounts.push(startingCash(currency));
  }
  state.accountsLegacyMigrated = true;
  state.startingCashAdded = true;
  await saveAccounts();
}

// Entries saved before accounts existed go to the cash account in their
// currency. False if that could not be saved: it runs again on the next visit.
async function linkEntriesFromBeforeAccounts(){
  const unassigned = state.entries.filter(e => !e.accountId);
  if(state.accounts.length || !unassigned.length) return true;
  const created = [...new Set(unassigned.map(currencyOf))].map(startingCash);
  unassigned.forEach(e => { e.accountId = startingCash(currencyOf(e)).id; });
  state.accounts = created;
  if(await saveEntries()) return true;
  // Undo, so the accounts are never saved without their entries.
  unassigned.forEach(e => { e.accountId = null; });
  state.accounts = [];
  const synced = lastSynced.get(ACCOUNTS_KEY);
  await loadAccounts(); // another device may just have done this
  if(!lastSynced.has(ACCOUNTS_KEY)){ lastSynced.set(ACCOUNTS_KEY, synced); failedLoads.delete(ACCOUNTS_KEY); }
  return false;
}

// The starting accounts a backup's own cash accounts take the place of, so that
// restoring into a new account doesn't leave two of each: still exactly as
// they were made, and with nothing pointing at them unless the backup's account
// is the same one. Keeping that one would lose its starting balance and name.
export function replaceableStartingAccounts(incoming){
  const inUse = new Set([...state.entries.flatMap(e => [e.accountId, e.toAccountId]),
    ...state.recurring.map(r => r.accountId), ...state.bills.map(b => b.accountId)]);
  const untouched = (a) => Object.entries(startingCash(currencyOf(a))).every(([k, v]) => a[k] === v);
  return state.accounts.filter(a => {
    const same = incoming.find(b => b && b.id === a.id);
    if(!untouched(a) || (same && untouched(same))) return false;
    if(inUse.has(a.id)) return !!same && same.currency === a.currency;
    return !!same || incoming.some(b => b && b.id && b.type === 'cash' && b.currency === a.currency);
  });
}
