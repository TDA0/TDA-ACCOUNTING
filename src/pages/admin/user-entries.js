// One user's entries in their window: the figures, the list, and adding or correcting an entry.
import { plainError } from '../../services/plain-error.js';
import { waitOn } from '../../components/loading.js';
import { foldAway, play, scrollStyle } from '../../components/motion.js';
import { showNewRows } from '../../components/new-rows.js';
import { showPartWith } from '../../components/show-hide.js';
import { icon } from '../../icons/icons.js';
import { state } from '../../state.js';
import { $, fmtLBP, fmtUSD, setButtonText, todayISO } from '../../utils/format.js';
import { entryRate } from '../../domain/exchange-rate.js';
import { escapeHtml, formatAmountValue, rawAmountNumber } from '../../utils/amount-input.js';
import { datesAreFine, readRate } from '../../utils/input-limits.js';
import { toast } from '../../components/toast.js';
import { withFee, withoutEntry } from '../../domain/transfer-fee.js';
import { computeStats, statBoxesHtml } from '../../domain/statistics.js';
import { adminCall } from './admin-api.js';
import { resetAdminEntryForm } from './user-window.js';

const PAGE = 30; // entries shown at first, and added by "Show more"
let shown = PAGE;
let allFigures = false;
let rows = null; // the list as it is on the screen; a new one for every account

function matches(e, words){
  const text = [e.category, e.note, e.type, e.currency, e.date, e.amount, e.currency === 'USD' ? fmtUSD(e.amount) : fmtLBP(e.amount)].join(' ').toLowerCase();
  return words.every(word => text.includes(word));
}

const entryRowHtml = (e) => `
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
        <button class="btn icon admin-entry-edit" type="button" aria-label="Edit" data-id="${escapeHtml(e.id)}">${icon('edit')}</button>
        <button class="btn icon admin-entry-del" type="button" aria-label="Delete" data-id="${escapeHtml(e.id)}">${icon('delete')}</button>
      </div>
    </div>`;

function renderAdminUserEntries(){
  const wrap = $('admin-user-entries'), all = state.adminTargetEntries;
  $('admin-entry-search-box').hidden = all.length <= 10;
  if(!rows || !wrap.contains(rows)){
    rows = document.createElement('div');
    wrap.replaceChildren(rows);
  }
  if(all.length === 0){
    rows.innerHTML = '<div class="empty">This user has no entries.</div>';
    return;
  }
  const words = $('admin-entry-search').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const list = all.filter(e => matches(e, words)).sort((a,b)=> String(b.date||'').localeCompare(String(a.date||'')));
  const left = list.length - shown;
  rows.innerHTML = list.slice(0, shown).map(entryRowHtml).join('') || '<div class="empty">No entries match.</div>';
  if(left > 0) rows.insertAdjacentHTML('beforeend', `<button type="button" class="btn quiet adm-more">Show ${Math.min(PAGE, left)} more · ${left} remaining</button>`);
  showNewRows(rows, all.map(e => e.id));
}

function startEdit(entry){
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
  showPartWith($('admin-e-amount'), true);
  $('admin-e-amount').scrollIntoView({behavior:scrollStyle(),block:'center'});
  $('admin-e-amount').focus({preventScroll:true});
}

/* The first press asks, the second one deletes. */
async function pressDelete(b){
  if(b.dataset.confirm !== '1'){
    b.dataset.confirm = '1';
    b.textContent = 'Confirm?';
    b.removeAttribute('aria-label');
    b.classList.add('confirming');
    setTimeout(()=>{
      if(b.disabled) return;
      b.dataset.confirm = '0';
      b.innerHTML = icon('delete');
      b.setAttribute('aria-label', 'Delete');
      b.classList.remove('confirming');
    }, 2500);
    return;
  }
  if(saving) return;
  const id = b.dataset.id;
  state.adminTargetEntries = withoutEntry(state.adminTargetEntries, id);
  const done = waitOn(b);
  await saveAdminUserEntries(b.closest('.ledger-row'));
  done();
  if(state.adminEditingId === id && !state.adminTargetEntries.some(e => e.id === id)) resetAdminEntryForm({ close: true });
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

/* `gone` is the row of an entry that was deleted. It folds away once that is saved. */
async function saveAdminUserEntries(gone){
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
    if(gone) await foldAway(gone);
    if(stillOpen()) showAdminUserEntries();
    return true;
  } catch(e){
    if(!stillOpen()){ toast(plainError(e, 'Save failed') + ' — nothing was changed', true); return false; }
    state.adminTargetEntries = JSON.parse(JSON.stringify(state.adminSavedEntries));   // undo the unsaved change
    if(e.code === 'entries_changed') await reloadAdminUserEntries(user, stillOpen);
    else toast(plainError(e, 'Save failed') + ' — nothing was changed', true);
    if(stillOpen()) showAdminUserEntries();
    return false;
  } finally { saving = false; done(); }
}

function drawFigures(){
  const text = allFigures ? 'Fewer figures' : 'All figures';
  $('admin-user-summary').innerHTML = `<div class="adm-figures${allFigures ? ' is-all' : ''}">${statBoxesHtml(computeStats(state.adminTargetEntries))}</div>
    <button type="button" class="link-btn adm-figures-more" aria-expanded="${allFigures}">${text}</button>`;
}
/* `first`: an account that was just opened starts with a short list and the main figures. */
export function showAdminUserEntries({ first = false } = {}){
  if(first){
    shown = PAGE;
    allFigures = false;
    rows = null;
    $('admin-entry-search').value = '';
  }
  drawFigures();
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
  $('admin-user-entries').addEventListener('click', (ev)=>{
    const b = ev.target.closest('button');
    if(!b) return;
    if(b.classList.contains('adm-more')){ shown += PAGE; renderAdminUserEntries(); return; }
    if(b.classList.contains('admin-entry-del')){ pressDelete(b); return; }
    const entry = state.adminTargetEntries.find(e=>e.id===b.dataset.id);
    if(entry) startEdit(entry);
  });
  $('admin-user-summary').addEventListener('click', (ev)=>{
    if(!ev.target.closest('.adm-figures-more')) return;
    allFigures = !allFigures;
    drawFigures();
    if(allFigures) $('admin-user-summary').querySelectorAll('.stat-grid:nth-child(n+2)').forEach((grid, i)=> play(grid, [{ opacity: 0, translate: '0 -8px' }, {}], { delay: i * 60 }));
    $('admin-user-summary').querySelector('.adm-figures-more').focus({ preventScroll: true });
  });
  $('admin-entry-search').addEventListener('input', ()=>{ shown = PAGE; renderAdminUserEntries(); });
  $('admin-e-cancel-edit').addEventListener('click', ()=> resetAdminEntryForm({ close: true }));
  $('admin-e-save').addEventListener('click', async ()=>{
    if(!datesAreFine('admin-e-date')) return;
    const date = $('admin-e-date').value || todayISO();
    const type = $('admin-e-type').value;
    const currency = $('admin-e-currency').value;
    const amount = rawAmountNumber($('admin-e-amount').value);
    const rate = readRate('admin-e-rate', rawAmountNumber($('admin-e-rate').value), state.currentExchangeRate);
    if(rate === null) return;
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
    const editing = !!state.adminEditingId;
    if(await saveAdminUserEntries()) resetAdminEntryForm({ close: editing });
  });
}
