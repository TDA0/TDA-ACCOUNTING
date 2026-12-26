import { isRunning, onPress } from '../../services/add-record.js';
import { finishPendingSaves } from '../../services/storage.js';
import { state } from '../../state.js';
import { $, todayISO } from '../../utils/format.js';
import { escapeHtml, rawAmountNumber } from '../../utils/amount-input.js';
import { toast } from '../../components/toast.js';
import { defaultAccountId } from '../../domain/link-entries.js';
import { closeModal, openModal } from '../../components/dialogs.js';
import { chooseAccount, populateCategories, resetForm, setType } from './entry-form.js';

// ---------- Quick Add (fast-entry FAB + modal) ----------
// A chip-based fast path to a simple expense/income entry — the FAB is
// reachable from every tab. It drives the same hidden Add-Entry form
// and #btn-add save pipeline as the full form (setType/populateCategories/
// chooseAccount) instead of duplicating validation or storage
// logic, so Quick Add can never drift out of sync with a normal entry.
let qaType = 'expense';
let qaCategory = null;
let qaAccountId = '';

function qaCategoryList(){
  return qaType === 'expense' ? state.EXPENSE_CATS : state.INCOME_CATS;
}

function qaRenderCategories(){
  const list = qaCategoryList();
  if(!qaCategory || !list.includes(qaCategory)) qaCategory = list[0] || null;
  $('qa-category-grid').innerHTML = list.map(c =>
    `<button type="button" class="qa-chip${c===qaCategory?' on':''}" data-cat="${escapeHtml(c)}" data-saved>${escapeHtml(c)}</button>`
  ).join('');
  $('qa-category-grid').querySelectorAll('.qa-chip').forEach(chip=>{
    chip.addEventListener('click', ()=>{
      qaCategory = chip.dataset.cat;
      $('qa-category-grid').querySelectorAll('.qa-chip').forEach(b=>b.classList.toggle('on', b===chip));
    });
  });
}

function qaRenderAccounts(){
  if(qaAccountId && !state.accounts.some(a=>a.id===qaAccountId)) qaAccountId = '';
  const chips = [`<button type="button" class="qa-acct-chip${!qaAccountId?' on':''}" data-acct="">No account</button>`]
    .concat(state.accounts.map(a => `<button type="button" class="qa-acct-chip${a.id===qaAccountId?' on':''}" data-acct="${escapeHtml(a.id)}" data-saved>${escapeHtml(a.name)}</button>`));
  $('qa-account-row').innerHTML = chips.join('');
  $('qa-account-row').querySelectorAll('.qa-acct-chip').forEach(chip=>{
    chip.addEventListener('click', ()=>{
      qaAccountId = chip.dataset.acct || '';
      $('qa-account-row').querySelectorAll('.qa-acct-chip').forEach(b=>b.classList.toggle('on', b===chip));
      const acct = state.accounts.find(a=>a.id===qaAccountId);
      if(acct) $('qa-currency').value = acct.currency;
    });
  });
}

function qaSetType(type){
  qaType = type;
  $('qa-type-toggle').querySelectorAll('button').forEach(b=>b.classList.toggle('on', b.dataset.qatype===type));
  $('qa-title').textContent = type === 'expense' ? 'Quick Add Expense' : 'Quick Add Income';
  $('qa-save').textContent = type === 'expense' ? 'Save Expense' : 'Save Income';
  qaCategory = null;
  qaRenderCategories();
}

function quickAddOpen(type){
  $('qa-amount').value = '';
  $('qa-note').value = '';
  $('qa-note-wrap').style.display = 'none';
  $('qa-note-toggle').textContent = '+ Add a note';
  $('qa-currency').value = 'USD';
  qaAccountId = defaultAccountId('USD');
  qaRenderAccounts();
  qaSetType(type || 'expense');
  openModal('modal-quickadd');
  setTimeout(()=>{ $('qa-amount').focus(); }, 80);
}

export function setupQuickAdd() {
  document.querySelectorAll('#qa-type-toggle button').forEach(btn=>{
    btn.addEventListener('click', ()=> qaSetType(btn.dataset.qatype));
  });

  // The amount is saved in the account's currency, so the two must agree.
  $('qa-currency').addEventListener('change', ()=>{
    const acct = state.accounts.find(a=>a.id===qaAccountId);
    if(acct && acct.currency === $('qa-currency').value) return;
    qaAccountId = defaultAccountId($('qa-currency').value);
    qaRenderAccounts();
  });

  $('modal-quickadd-close').addEventListener('click', ()=> closeModal('modal-quickadd'));
  $('btn-fab-quickadd').addEventListener('click', ()=> quickAddOpen('expense'));
  if($('btn-quick-expense')) $('btn-quick-expense').addEventListener('click', ()=> quickAddOpen('expense'));
  if($('btn-quick-income')) $('btn-quick-income').addEventListener('click', ()=> quickAddOpen('income'));

  $('qa-note-toggle').addEventListener('click', ()=>{
    const showing = $('qa-note-wrap').style.display !== 'none';
    $('qa-note-wrap').style.display = showing ? 'none' : '';
    $('qa-note-toggle').textContent = showing ? '+ Add a note' : '– Hide note';
    if(!showing) $('qa-note').focus();
  });

  $('qa-amount').addEventListener('keydown', (ev)=>{ if(ev.key === 'Enter'){ ev.preventDefault(); $('qa-save').click(); } });

  onPress('qa-save', async ()=>{
    const amount = rawAmountNumber($('qa-amount').value);
    if(!amount || amount <= 0){
      toast('Enter an amount greater than 0', true);
      $('qa-amount').focus();
      return;
    }
    // Both share one form, so let an entry that is still being saved finish.
    if(isRunning('btn-add')) await finishPendingSaves();
    if(isRunning('btn-add')){ toast('The last entry is still being saved. Try again in a moment', true); return; }
    resetForm(true);
    setType(qaType);
    $('f-date').value = todayISO();
    $('f-currency').value = $('qa-currency').value;
    $('f-amount').value = $('qa-amount').value;
    chooseAccount(qaAccountId);
    populateCategories(qaCategory);
    $('f-note').value = $('qa-note').value.trim();
    closeModal('modal-quickadd');
    $('btn-add').click();
  });
}
