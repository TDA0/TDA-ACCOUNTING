// Gives accounts to entries saved before accounts existed.
import { loadAccounts, saveAccounts, saveEntries } from './records.js';
import { failedLoads, lastSynced } from './storage.js';
import { ACCOUNTS_KEY, state } from '../state.js';

// One-time, idempotent migration: if this data has never gone through the
// accounts migration and there are pre-existing entries with no account
// assigned, create a safe default "Cash" account per currency actually
// used by those entries and attach them to it. Runs once per data store
// (flag persists in the accounts record) so deleting the default account
// later never re-triggers it.
export async function migrateLegacyEntriesToAccounts(){
  if(state.accountsLegacyMigrated) return;
  const unassigned = state.entries.filter(e => !e.accountId);
  if(state.accounts.length === 0 && unassigned.length > 0){
    const currenciesUsed = Array.from(new Set(unassigned.map(e => e.currency === 'LBP' ? 'LBP' : 'USD')));
    const created = {};
    const accountsBefore = state.accounts.slice();
    currenciesUsed.forEach(cur => {
      const acct = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2,7),
        name: 'Cash (' + cur + ')',
        type: 'cash',
        currency: cur,
        startingBalance: 0
      };
      state.accounts.push(acct);
      created[cur] = acct.id;
    });
    unassigned.forEach(e => { e.accountId = created[e.currency === 'LBP' ? 'LBP' : 'USD']; });
    if(!(await saveEntries())){
      // Undo, so the accounts are never saved without their entries. The
      // migration runs again on the next visit.
      const createdIds = Object.values(created);
      state.entries.forEach(e => { if(createdIds.includes(e.accountId)) e.accountId = null; });
      state.accounts = accountsBefore;
      const synced = lastSynced.get(ACCOUNTS_KEY);
      await loadAccounts(); // another device may just have done this migration
      if(!lastSynced.has(ACCOUNTS_KEY)){ lastSynced.set(ACCOUNTS_KEY, synced); failedLoads.delete(ACCOUNTS_KEY); }
      return;
    }
  }
  state.accountsLegacyMigrated = true;
  await saveAccounts();
}
