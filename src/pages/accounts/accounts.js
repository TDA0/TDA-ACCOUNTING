import { showNewRows } from '../../components/new-rows.js';
import { foldAway } from '../../components/motion.js';
import { icon } from '../../icons/icons.js';
import { ACCOUNTS_KEY, ACCOUNT_TYPES, accountTypeIcon, accountTypeLabel, state } from '../../state.js';
import { $, fmtByCurrency } from '../../utils/format.js';
import { escapeHtml, formatAmountValue, rawAmountNumber } from '../../utils/amount-input.js';
import { toast } from '../../components/toast.js';
import { addRecord, onPress } from '../../services/add-record.js';
import { saveAccounts } from '../../services/records.js';
import { startingBalanceFor } from '../../domain/link-entries.js';
import { renderLinkCard, setupLinkEntries } from './link-entries.js';
import { populateAccountsSelect } from '../entry/entry-form.js';
import { renderFooterStats } from '../../layout/footer.js';
import { computeAccountBalance } from '../../domain/balances.js';
import { addWaitingPayments, populateRecAccountSelect } from '../recurring/recurring-form.js';

// ---------- account manager ----------
// id of the account row currently showing its Edit/Delete/✖ actions —
// mirrors the same tap-to-reveal pattern used for entries and categories.
let expandedAcct = null;

export function renderAccountList(){
  renderLinkCard();
  const wrap = $('acct-list');
  if(!wrap) return;
  if(state.accounts.length === 0){
    wrap.innerHTML = '<div class="empty">No accounts yet — add one below.</div>';
    return;
  }
  wrap.innerHTML = state.accounts.map(a => {
    const isOpen = expandedAcct === a.id;
    const bal = computeAccountBalance(a);
    const balCls = bal < 0 ? 'negative' : (bal > 0 ? 'positive' : '');
    return `
    <div class="acct-item" data-id="${escapeHtml(a.id)}">
      <div class="acct-icon" aria-hidden="true">${accountTypeIcon(a.type)}</div>
      <div class="acct-body">
        <div class="acct-info">
          <div class="acct-name" data-saved>${escapeHtml(a.name)}</div>
          <div class="acct-meta">
            <span class="acct-type-badge">${accountTypeLabel(a.type)}</span>
            <span>${escapeHtml(a.currency)}</span>
          </div>
        </div>
        <div class="acct-balance ${balCls}">${fmtByCurrency(bal, a.currency)}</div>
      </div>
      <div class="acct-actions">
        ${isOpen ? `
          <button class="btn quiet small acct-edit">Edit</button>
          <button class="btn danger-quiet small acct-del">Delete</button>
          <button aria-label="Close" class="btn icon quiet acct-close" title="Close">${icon('close')}</button>
        ` : `
          <button aria-label="Edit or delete" class="btn icon quiet acct-toggle" title="Edit or delete">${icon('edit')}</button>
        `}
      </div>
    </div>
  `;}).join('');
  showNewRows(wrap, state.accounts.map(a => a.id));

  wrap.querySelectorAll('.acct-item').forEach(row=>{
    const id = row.dataset.id;
    const acct = state.accounts.find(a=>a.id===id);
    const toggleBtn = row.querySelector('.acct-toggle');
    if(toggleBtn) toggleBtn.addEventListener('click', ()=>{ expandedAcct = id; renderAccountList(); });
    const closeBtn = row.querySelector('.acct-close');
    if(closeBtn) closeBtn.addEventListener('click', ()=>{ expandedAcct = null; renderAccountList(); });
    const editBtn = row.querySelector('.acct-edit');
    if(editBtn) editBtn.addEventListener('click', ()=> startAcctEdit(row, acct));
    const delBtn = row.querySelector('.acct-del');
    if(delBtn) delBtn.addEventListener('click', (ev)=>{
      const btn = ev.currentTarget;
      if(btn.dataset.confirm !== '1'){
        btn.dataset.confirm = '1';
        btn.textContent = 'Confirm?';
        btn.classList.add('confirming');
        setTimeout(()=>{ if(btn){ btn.dataset.confirm='0'; btn.textContent = 'Delete'; btn.classList.remove('confirming'); } }, 2500);
      } else {
        expandedAcct = null;
        deleteAccount(id, row);
      }
    });
  });
}

function startAcctEdit(row, acct){
  const typeOptions = ACCOUNT_TYPES.map(t => `<option value="${t.value}" ${t.value===acct.type?'selected':''}>${t.label}</option>`).join('');
  row.innerHTML = `
    <div class="acct-icon" aria-hidden="true">${accountTypeIcon(acct.type)}</div>
    <div class="acct-edit-form">
      <label class="field"><span>Name</span><input type="text" value="${escapeHtml(acct.name)}" class="acct-edit-name" placeholder="Account name"></label>
      <label class="field"><span>Type</span><select class="acct-edit-type">${typeOptions}</select></label>
      <label class="field"><span>Starting balance</span><input type="text" inputmode="text" autocomplete="off" value="${formatAmountValue(String(acct.startingBalance), true)}" class="acct-edit-balance" placeholder="Starting balance"></label>
      <label class="field"><span>Balance now</span><input type="text" inputmode="text" autocomplete="off" class="acct-edit-now" placeholder="0.00"></label>
      <span class="acct-edit-currency">${escapeHtml(acct.currency)} (fixed)</span>
    </div>
    <div class="acct-actions">
      <button class="btn small primary acct-save">Save</button>
      <button class="btn small quiet acct-cancel">Cancel</button>
    </div>
  `;
  // Two ways to say the same thing: what the account started with, or what is
  // in it now. Typing one fills in the other; the starting balance is saved.
  const start = row.querySelector('.acct-edit-balance'), now = row.querySelector('.acct-edit-now');
  const amount = (n) => formatAmountValue(String(Math.round(n * 100) / 100), true);
  const showNow = ()=>{ now.value = amount(computeAccountBalance({...acct, startingBalance: rawAmountNumber(start.value) || 0})); };
  showNow();
  start.addEventListener('input', ()=>{ start.value = formatAmountValue(start.value, true); showNow(); });
  now.addEventListener('input', ()=>{
    now.value = formatAmountValue(now.value, true);
    start.value = amount(startingBalanceFor(acct, rawAmountNumber(now.value) || 0));
  });
  row.querySelector('.acct-cancel').addEventListener('click', ()=>{ expandedAcct = null; renderAccountList(); });
  row.querySelector('.acct-save').addEventListener('click', ()=>{
    const name = row.querySelector('.acct-edit-name').value.trim();
    const type = row.querySelector('.acct-edit-type').value;
    const startingBalance = rawAmountNumber(row.querySelector('.acct-edit-balance').value);
    updateAccount(acct.id, { name, type, startingBalance: isNaN(startingBalance) ? 0 : startingBalance });
  });
}

async function updateAccount(id, updates){
  const idx = state.accounts.findIndex(a=>a.id===id);
  if(idx === -1) return;
  if(!updates.name){ toast('Account name cannot be empty', true); renderAccountList(); return; }
  state.accounts[idx] = {...state.accounts[idx], ...updates};
  const ok = await saveAccounts('Account updated');
  expandedAcct = null;
  if(ok){
    await addWaitingPayments();
    renderAccountList();
    renderFooterStats();
    populateAccountsSelect($('f-account') ? $('f-account').value : null);
    if($('rec-account')) populateRecAccountSelect($('rec-account').value);
  }
}

// Deleting an account never touches or removes the entries that point at
// it — same non-destructive rule the category manager follows. Those
// entries simply keep their own date/amount/currency/type, and ask for an
// account the next time they're opened for editing. The last account in a
// currency stays, or money in that currency could no longer be recorded.
async function deleteAccount(id, row){
  const { currency } = state.accounts.find(a => a.id === id);
  if(!state.accounts.some(a => a.id !== id && a.currency === currency)){
    toast(`This is your only ${currency} account. Add another one before deleting it.`, true);
    renderAccountList();
    return;
  }
  state.accounts = state.accounts.filter(a => a.id !== id);
  const ok = await saveAccounts('Account deleted');
  if(ok){
    await foldAway(row);
    renderAccountList();
    renderFooterStats();
    populateAccountsSelect($('f-account') ? $('f-account').value : null);
    if($('rec-account')) populateRecAccountSelect($('rec-account').value);
    await addWaitingPayments();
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
    if(!name){ toast('Enter an account name', true); return; }
    const ok = await addRecord('account', ACCOUNTS_KEY, v => v.list, { name, type, currency, startingBalance }, ()=> saveAccounts('Account added'));
    if(ok){
      $('acct-new-name').value = '';
      $('acct-new-balance').value = '';
      renderAccountList();
      renderFooterStats();
      populateAccountsSelect($('f-account') ? $('f-account').value : null);
      if($('rec-account')) populateRecAccountSelect($('rec-account').value);
      await addWaitingPayments();
    }
  });
  $('acct-new-name').addEventListener('keydown', (ev)=>{ if(ev.key==='Enter') $('acct-add-btn').click(); });
}
