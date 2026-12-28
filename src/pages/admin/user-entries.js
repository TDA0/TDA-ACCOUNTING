import { waitOn } from '../../components/loading.js';
import { scrollStyle } from '../../components/motion.js';
import { state } from '../../state.js';
import { $, fmtLBP, fmtUSD, setButtonText, todayISO } from '../../utils/format.js';
import { entryRate } from '../../domain/exchange-rate.js';
import { escapeHtml, formatAmountValue, rawAmountNumber } from '../../utils/amount-input.js';
import { toast } from '../../components/toast.js';
import { withFee, withoutEntry } from '../../domain/transfer-fee.js';
import { computeStats, statBoxesHtml } from '../../domain/statistics.js';
import { adminCall } from './admin-api.js';
import { resetAdminEntryForm } from './user-window.js';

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
      $('admin-e-amount').scrollIntoView({behavior:scrollStyle(),block:'center'}); $('admin-e-amount').focus();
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
      if(saving) return;
      state.adminTargetEntries = withoutEntry(state.adminTargetEntries, b.dataset.id);
      await saveAdminUserEntries();
    });
  });
}

state.adminSavedEntries = [];
state.adminEntriesLoaded = false; // an account whose entries aren't on screen must never be saved over
let saving = false;

// `version` is when the list was last saved. The server refuses a save over any other version.
export function setAdminUserEntries(entries, version){
  state.adminTargetEntries = entries;
  state.adminSavedEntries = JSON.parse(JSON.stringify(entries));
  state.adminEntriesVersion = version;
  state.adminEntriesLoaded = true;
}
export function clearAdminUserEntries(){
  setAdminUserEntries([], null);
  state.adminEntriesLoaded = false;
}

async function saveAdminUserEntries(){
  const user = state.adminTargetUser;
  const stillOpen = () => state.adminTargetUser === user;
  saving = true;
  const done = waitOn($('admin-e-save'));
  try{
    const res = await adminCall('save_user_entries', {
      userId: user.id, entries: state.adminTargetEntries, expectedUpdatedAt: state.adminEntriesVersion
    });
    toast('Account updated');
    if(!stillOpen()) return true;
    setAdminUserEntries(state.adminTargetEntries, res && res.entriesUpdatedAt);
    showAdminUserEntries();
    return true;
  } catch(e){
    if(!stillOpen()){ toast((e.message || 'Save failed') + ' — nothing was changed', true); return false; }
    state.adminTargetEntries = JSON.parse(JSON.stringify(state.adminSavedEntries));   // undo the unsaved change
    if(e.code === 'entries_changed') await reloadAdminUserEntries(user, stillOpen);
    else toast((e.message || 'Save failed') + ' — nothing was changed', true);
    if(stillOpen()) showAdminUserEntries();
    return false;
  } finally { saving = false; done(); }
}

function showAdminUserEntries(){
  $('admin-user-summary').innerHTML = statBoxesHtml(computeStats(state.adminTargetEntries));
  renderAdminUserEntries();
}

// The user saved something after the admin opened this window. Show the newer
// entries; what the admin typed stays in the form.
async function reloadAdminUserEntries(user, stillOpen){
  try{
    const res = await adminCall('get_user_data', { userId: user.id });
    if(!stillOpen()) return;
    setAdminUserEntries((res && res.entries) || [], res && res.entriesUpdatedAt);
    toast('This user changed their entries meanwhile. The new list is shown, so check it and try again', true);
  } catch(e){
    toast('This user changed their entries meanwhile. Close this window and open it again', true);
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
    if(saving) return;
    if(!state.adminEntriesLoaded){ toast('This account has not loaded yet. Try again in a moment', true); return; }
    if(state.adminEditingId){
      const idx = state.adminTargetEntries.findIndex(e => e.id === state.adminEditingId);
      if(idx === -1){ toast('This entry no longer exists', true); resetAdminEntryForm(); return; }
      const before = state.adminTargetEntries[idx], entry = {...before, date, type, currency, amount, category, note, rate};
      state.adminTargetEntries[idx] = entry;
      // Only a transfer has a second side and a fee.
      if(before.type === 'transfer' && type !== 'transfer'){
        ['toAccountId', 'toCurrency', 'toAmount'].forEach(field => delete entry[field]);
        state.adminTargetEntries = withFee(state.adminTargetEntries, entry, 0);
      }
    } else {
      state.adminTargetEntries.push({
        id: Date.now().toString(36) + Math.random().toString(36).slice(2,7),
        date, type, currency, amount, category, note, rate
      });
    }
    if(await saveAdminUserEntries()) resetAdminEntryForm();
  });
}
