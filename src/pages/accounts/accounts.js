// The Accounts page: the total, the accounts per currency, and the form for a new one.
import { showNewRows } from '../../components/new-rows.js';
import { foldAway, scrollStyle } from '../../components/motion.js';
import { showPartWith } from '../../components/show-hide.js';
import { ACCOUNTS_KEY, state } from '../../state.js';
import { $, CURRENCIES, fmtByCurrency } from '../../utils/format.js';
import { rawAmountNumber } from '../../utils/amount-input.js';
import { toast } from '../../components/toast.js';
import { addRecord, onPress } from '../../services/add-record.js';
import { saveAccounts } from '../../services/records.js';
import { accountBalances } from '../../domain/daily-balances.js';
import { renderShares } from './account-shares.js';
import { createTile } from './account-tile.js';
import { renderLinkCard, setupLinkEntries } from './link-entries.js';
import { populateAccountsSelect } from '../entry/entry-form.js';
import { renderFooterStats } from '../../layout/footer.js';
import { addWaitingPayments, populateRecAccountSelect } from '../recurring/recurring-form.js';

const DAYS = 30; // how far back the line of an account goes
// Account id -> its card. The cards stay when the page is drawn again, so one that is
// open, or being edited, is left as it is.
const tiles = new Map();

export function renderAccountList(){
  renderLinkCard();
  renderShares();
  for(const [id, tile] of tiles){
    if(state.accounts.some(a => a.id === id)) continue;
    tile.el.remove();
    tiles.delete(id);
  }
  const balances = accountBalances(new Date(), DAYS);
  for(const currency of CURRENCIES){
    const accounts = state.accounts.filter(a => a.currency === currency);
    const list = $('acct-tiles-' + currency);
    $('acct-group-' + currency).hidden = !accounts.length;
    $('acct-sum-' + currency).textContent = fmtByCurrency(accounts.reduce((sum, a) => sum + balances.get(a.id).at(-1), 0), currency);
    accounts.forEach((account, i) => {
      if(!tiles.has(account.id)) tiles.set(account.id, createTile(account.id));
      const tile = tiles.get(account.id);
      if(list.children[i] !== tile.el) list.insertBefore(tile.el, list.children[i] || null);
      tile.update(account, balances.get(account.id));
    });
    showNewRows(list, accounts.map(a => a.id));
  }
  $('acct-none').hidden = state.accounts.length > 0;
}
/* Every visit to the page starts with its accounts closed. */
export function closeAccounts(){
  tiles.forEach(tile => tile.close());
}

// What shows accounts elsewhere: the footer and the lists to choose one from.
function refreshAccountLists(){
  renderAccountList();
  renderFooterStats();
  populateAccountsSelect($('f-account') ? $('f-account').value : null);
  if($('rec-account')) populateRecAccountSelect($('rec-account').value);
}

export async function updateAccount(id, updates, saved){
  const idx = state.accounts.findIndex(a=>a.id===id);
  if(idx === -1) return false;
  state.accounts[idx] = {...state.accounts[idx], ...updates};
  const ok = await saveAccounts('Account updated');
  if(ok){
    saved();
    await addWaitingPayments();
    refreshAccountLists();
  }
  return ok;
}

// Deleting an account never touches or removes the entries that point at
// it — same non-destructive rule the category manager follows. Those
// entries simply keep their own date/amount/currency/type, and ask for an
// account the next time they're opened for editing. The last account in a
// currency stays, or money in that currency could no longer be recorded.
export async function deleteAccount(id, row){
  const { currency } = state.accounts.find(a => a.id === id);
  if(!state.accounts.some(a => a.id !== id && a.currency === currency)){
    toast(`This is your only ${currency} account. Add another one before deleting it.`, true);
    return;
  }
  state.accounts = state.accounts.filter(a => a.id !== id);
  const ok = await saveAccounts('Account deleted');
  if(ok){
    await foldAway(row);
    await addWaitingPayments();
    refreshAccountLists();
  }
}

export function setupAccounts() {
  setupLinkEntries();
  onPress('acct-add-btn', async ()=>{
    const name = $('acct-new-name').value.trim();
    const type = $('acct-new-type').value;
    const currency = $('acct-new-currency').value;
    const startingRaw = rawAmountNumber($('acct-new-balance').value);
    const startingBalance = isNaN(startingRaw) ? 0 : startingRaw;
    if(!name){ toast('Enter an account name', true); $('acct-new-name').focus(); return; }
    const ok = await addRecord('account', ACCOUNTS_KEY, v => v.list, { name, type, currency, startingBalance }, ()=> saveAccounts('Account added'));
    if(ok){
      $('acct-new-name').value = '';
      $('acct-new-balance').value = '';
      showPartWith($('acct-new-name'), false);
      await addWaitingPayments(); // first, so the new card shows what is left after them
      refreshAccountLists();
      // The new account glows for a moment, so it has to be in sight.
      $('acct-tiles-' + currency).lastElementChild.scrollIntoView({ behavior: scrollStyle(), block: 'center' });
    }
  });
  $('acct-new-name').addEventListener('keydown', (ev)=>{ if(ev.key==='Enter') $('acct-add-btn').click(); });
}
