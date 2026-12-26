import { state } from '../../state.js';
import { $, fmtLBP, fmtUSD, todayISO, setButtonText } from '../../utils/format.js';
import { entryRate } from '../../domain/exchange-rate.js';
import { escapeHtml, formatAmountValue, rawAmountNumber } from '../../utils/amount-input.js';
import { toast } from '../../components/toast.js';
import { adminCall } from './activity-log.js';
import { resetAdminEntryForm } from './user-list.js';
import { computeStats, statBoxesHtml } from '../../domain/statistics.js';

export function renderAdminUserEntries(){
  const wrap = $('admin-user-entries');
  if(state.adminTargetEntries.length === 0){
    wrap.innerHTML = '<div class="empty">This user has no entries.</div>';
    return;
  }
  const list = state.adminTargetEntries.slice().sort((a,b)=> String(b.date||'').localeCompare(String(a.date||'')));
  wrap.innerHTML = list.map(e => `
    <div class="ledger-row" data-id="${escapeHtml(e.id)}">
      <div class="lr-top">
        <div class="lr-cat">
          <div class="t" data-saved>${escapeHtml(e.category)}</div>
          ${e.note ? `<div class="n" translate="no">${escapeHtml(e.note)}</div>` : ''}
        </div>
        <div class="lr-amt ${escapeHtml(e.type)}">${e.currency === 'USD' ? fmtUSD(e.amount) : fmtLBP(e.amount)}</div>
      </div>
      <div class="lr-sub">
        <span class="lr-tag ${escapeHtml(e.type)}">${escapeHtml(e.type)}</span>
        <div class="lr-date">${escapeHtml(e.date)}</div>
      </div>
      <div class="lr-actions">
        <button class="btn quiet small admin-entry-edit" data-id="${escapeHtml(e.id)}">Edit</button>
        <button class="btn danger-quiet small admin-entry-del" data-id="${escapeHtml(e.id)}">Delete</button>
      </div>
    </div>
  `).join('');
  wrap.querySelectorAll('.admin-entry-edit').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      const entry = state.adminTargetEntries.find(e=>e.id===btn.dataset.id);
      if(!entry) return;
      state.adminEditingId = entry.id;
      setButtonText($('admin-e-save'), 'Update entry');
      $('admin-e-cancel-edit').style.display = 'inline-block';
      $('admin-e-date').value = entry.date;
      $('admin-e-type').value = entry.type;
      $('admin-e-currency').value = entry.currency;
      $('admin-e-amount').value = formatAmountValue(String(entry.amount));
      $('admin-e-rate').value = formatAmountValue(String(entryRate(entry)));
      $('admin-e-category').value = entry.category;
      $('admin-e-note').value = entry.note || '';
      $('admin-e-amount').scrollIntoView({behavior:'smooth',block:'center'}); $('admin-e-amount').focus();
    });
  });
  wrap.querySelectorAll('.admin-entry-del').forEach(btn=>{
    btn.addEventListener('click', async (ev)=>{
      const b = ev.currentTarget;
      if(b.dataset.confirm !== '1'){
        b.dataset.confirm = '1';
        b.textContent = 'Confirm?';
        b.classList.add('confirming');
        setTimeout(()=>{ if(b){ b.dataset.confirm='0'; b.textContent='Delete'; b.classList.remove('confirming'); } }, 2500);
        return;
      }
      state.adminTargetEntries = state.adminTargetEntries.filter(e => e.id !== b.dataset.id);
      await saveAdminUserEntries();
    });
  });
}

state.adminSavedEntries = [];
async function saveAdminUserEntries(){
  try{
    await adminCall('save_user_entries', { userId: state.adminTargetUser.id, entries: state.adminTargetEntries });
    toast('Account updated');
    state.adminSavedEntries = JSON.parse(JSON.stringify(state.adminTargetEntries));
    const s = computeStats(state.adminTargetEntries);
    $('admin-user-summary').innerHTML = statBoxesHtml(s);
    renderAdminUserEntries();
    return true;
  } catch(e){
    state.adminTargetEntries = JSON.parse(JSON.stringify(state.adminSavedEntries));   // undo the unsaved change
    renderAdminUserEntries();
    toast((e.message || 'Save failed') + ' — nothing was changed', true);
    return false;
  }
}

export function setupUserEntries() {
  $('admin-e-cancel-edit').addEventListener('click', resetAdminEntryForm);
  $('admin-e-save').addEventListener('click', async ()=>{
    const date = $('admin-e-date').value || todayISO();
    const type = $('admin-e-type').value;
    const currency = $('admin-e-currency').value;
    const amount = rawAmountNumber($('admin-e-amount').value);
    let rate = rawAmountNumber($('admin-e-rate').value);
    if(!rate || rate <= 0) rate = state.currentExchangeRate;
    const category = $('admin-e-category').value.trim() || 'Other';
    const note = $('admin-e-note').value.trim();
    if(!amount || amount <= 0){
      toast('Enter an amount greater than 0', true);
      return;
    }
    if(state.adminEditingId){
      const idx = state.adminTargetEntries.findIndex(e => e.id === state.adminEditingId);
      if(idx !== -1) state.adminTargetEntries[idx] = {...state.adminTargetEntries[idx], date, type, currency, amount, category, note, rate};
    } else {
      state.adminTargetEntries.push({
        id: Date.now().toString(36) + Math.random().toString(36).slice(2,7),
        date, type, currency, amount, category, note, rate
      });
    }
    if(await saveAdminUserEntries()) resetAdminEntryForm();
  });
}
