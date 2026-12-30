// The form that changes an account, inside its card.
import { toast } from '../../components/toast.js';
import { computeAccountBalance } from '../../domain/balances.js';
import { startingBalanceFor } from '../../domain/link-entries.js';
import { ACCOUNT_TYPES } from '../../state.js';
import { escapeHtml, formatAmountValue, rawAmountNumber } from '../../utils/amount-input.js';
import { updateAccount } from './accounts.js';

export function accountFormHtml(account) {
  const types = ACCOUNT_TYPES.map((t) => `<option value="${t.value}" ${t.value === account.type ? 'selected' : ''}>${t.label}</option>`).join('');
  return `
    <div class="acct-edit-form">
      <label class="field"><span>Name</span><input type="text" value="${escapeHtml(account.name)}" class="acct-edit-name" maxlength="60" placeholder="Account name"></label>
      <label class="field"><span>Type</span><select class="acct-edit-type">${types}</select></label>
      <label class="field"><span>Starting balance</span><input type="text" inputmode="text" autocomplete="off" value="${formatAmountValue(String(account.startingBalance), true)}" class="acct-edit-balance" placeholder="Starting balance"></label>
      <label class="field"><span>Balance now</span><input type="text" inputmode="text" autocomplete="off" class="acct-edit-now" placeholder="0.00"></label>
      <span class="acct-edit-currency">${escapeHtml(account.currency)} (fixed)</span>
    </div>
    <div class="acct-actions">
      <button class="btn small primary acct-save" type="button">Save</button>
      <button class="btn small quiet acct-cancel" type="button">Cancel</button>
    </div>`;
}

export function wireAccountForm(box, account, saved) {
  // Two ways to say the same thing: what the account started with, or what is
  // in it now. Typing one fills in the other; the starting balance is saved.
  const [name, start, now] = ['name', 'balance', 'now'].map((field) => box.querySelector('.acct-edit-' + field));
  const amount = (n) => formatAmountValue(String(Math.round(n * 100) / 100), true);
  const showNow = () => { now.value = amount(computeAccountBalance({ ...account, startingBalance: rawAmountNumber(start.value) || 0 })); };
  showNow();
  start.addEventListener('input', () => { start.value = formatAmountValue(start.value, true); showNow(); });
  now.addEventListener('input', () => {
    now.value = formatAmountValue(now.value, true);
    start.value = amount(startingBalanceFor(account, rawAmountNumber(now.value) || 0));
  });
  const save = box.querySelector('.acct-save');
  save.addEventListener('click', async () => {
    if (!name.value.trim()) { toast('Account name cannot be empty', true); name.focus(); return; }
    save.disabled = true; // a second press would save it twice
    const ok = await updateAccount(account.id, {
      name: name.value.trim(), type: box.querySelector('.acct-edit-type').value, startingBalance: rawAmountNumber(start.value) || 0,
    }, saved);
    if (!ok) save.disabled = false; // the form stays, so nothing has to be typed again
  });
  box.querySelectorAll('input').forEach((field) => field.addEventListener('keydown', (event) => { if (event.key === 'Enter') save.click(); }));
}
