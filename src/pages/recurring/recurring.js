import { jumpToForm, showPage } from '../../layout/navigation.js';
import { icon } from '../../icons/icons.js';
import { state } from '../../state.js';
import { FREQ_LABEL, RECURRING_KEY } from '../../state.js';
import { $, fmtLBP, fmtUSD, todayISO, setButtonText } from '../../utils/format.js';
import { escapeHtml, formatAmountValue, rawAmountNumber } from '../../utils/amount-input.js';
import { toast } from '../../components/toast.js';
import { addRecord, forgetUnsaved, onPress } from '../../services/add-record.js';
import { saveEntries, saveRecurring } from '../../services/records.js';
import { renderReminders } from '../overview/reminders.js';
import { renderList } from '../entries/entries.js';
import { renderOverview } from '../overview/overview.js';

// ---------- recurring transactions ----------
// Advances a YYYY-MM-DD date string forward by exactly one occurrence of
// the given frequency. Monthly/yearly clamp to the last valid day of the
// target month, so e.g. a Jan 31 monthly rule lands on Feb 28/29 rather
// than overflowing into March, and keeps returning to day 31 whenever
// the month has one.
// anchorDay = the day-of-month the rule was originally set to (from its start
// date). Without it, a rule starting on the 31st would clamp to the 28th in
// February and then stay on the 28th forever (Jan 31 → Feb 28 → Mar 28 …).
function addRecurringInterval(dateStr, frequency, anchorDay){
  const [y,m,d] = dateStr.split('-').map(Number);
  const wantDay = anchorDay && anchorDay > 0 ? anchorDay : d;
  const dt = new Date(Date.UTC(y, m-1, d));
  if(frequency === 'daily'){
    dt.setUTCDate(dt.getUTCDate()+1);
  } else if(frequency === 'weekly'){
    dt.setUTCDate(dt.getUTCDate()+7);
  } else if(frequency === 'yearly'){
    const targetYear = dt.getUTCFullYear()+1;
    const lastDay = new Date(Date.UTC(targetYear, dt.getUTCMonth()+1, 0)).getUTCDate();
    dt.setUTCFullYear(targetYear, dt.getUTCMonth(), Math.min(wantDay, lastDay));
  } else { // monthly
    const totalMonths = dt.getUTCFullYear()*12 + dt.getUTCMonth() + 1;
    const targetYear = Math.floor(totalMonths/12);
    const targetMonth = totalMonths % 12;
    const lastDay = new Date(Date.UTC(targetYear, targetMonth+1, 0)).getUTCDate();
    dt.setUTCFullYear(targetYear, targetMonth, Math.min(wantDay, lastDay));
  }
  return dt.toISOString().slice(0,10);
}

// Generates ledger entries for every active recurring rule whose next
// occurrence has arrived (nextDate <= today). This is the only place
// recurring rules ever touch the ledger, and it only ever appends new
// entries — it never edits or removes an entry that already exists,
// generated or manual. Each generated entry is stamped with recurringId
// + occurrenceDate, and that pair is checked before every insert, so a
// rule can never generate the same occurrence twice even if this runs
// more than once (e.g. reopening the app later the same day, or a
// slow/duplicate save). A rule whose end date has passed is switched
// off automatically rather than left silently stuck.
export async function processRecurringTransactions(){
  if(!state.recurring.length) return;
  const today = todayISO();
  let entriesChanged = false;
  let rulesChanged = false;

  state.recurring.forEach(rule=>{
    if(!rule.active || !rule.nextDate) return;
    let guard = 0; // safety valve against any pathological infinite loop
    while(rule.nextDate <= today && guard < 2000){
      guard++;
      if(rule.endDate && rule.nextDate > rule.endDate){
        rule.active = false;
        rulesChanged = true;
        break;
      }
      const already = state.entries.some(e => e.recurringId === rule.id && e.occurrenceDate === rule.nextDate);
      if(!already){
        state.entries.push({
          id: Date.now().toString(36) + Math.random().toString(36).slice(2,7),
          date: rule.nextDate,
          type: rule.type,
          currency: rule.currency,
          amount: rule.amount,
          category: rule.category,
          note: rule.name || '',
          accountId: recAccountMismatch(rule) ? null : (rule.accountId || null),
          recurringId: rule.id,
          occurrenceDate: rule.nextDate,
          // Frozen at generation time, same as a manual entry — a rate
          // change afterward never touches this occurrence.
          rate: state.currentExchangeRate
        });
        entriesChanged = true;
      }
      rule.nextDate = addRecurringInterval(rule.nextDate, rule.frequency, rule.startDate ? Number(rule.startDate.slice(8,10)) : null);
      rulesChanged = true;
    }
  });

  // The rules only move on once the entries they created are saved.
  if(entriesChanged && !(await saveEntries('Recurring transactions added'))) return;
  if(rulesChanged) await saveRecurring();
}

function setRecType(type){
  state.currentRecType = type;
  document.querySelectorAll('#rec-type-toggle button').forEach(b=>b.classList.toggle('on', b.dataset.rtype === type));
  populateRecCategorySelect();
}

export function populateRecCategorySelect(selectedCat){
  const sel = $('rec-category');
  if(!sel) return;
  sel.innerHTML = '';
  const list = state.currentRecType === 'expense' ? state.EXPENSE_CATS : state.INCOME_CATS;
  list.forEach(c=>{
    const opt = document.createElement('option');
    opt.value = c; opt.textContent = c;
    sel.appendChild(opt);
  });
  if(selectedCat && list.includes(selectedCat)) sel.value = selectedCat;
}

// Only accounts in the rule's own currency are offered: an entry changes
// its account as-is, never converted.
export function populateRecAccountSelect(selectedId){
  const sel = $('rec-account');
  if(!sel) return;
  sel.innerHTML = '<option value="">No account</option>';
  const list = state.accounts.filter(a => a.currency === $('rec-currency').value);
  list.forEach(a=>{
    const opt = document.createElement('option');
    opt.value = a.id;
    opt.textContent = `${a.name} (${a.currency})`;
    opt.dataset.saved = '';
    sel.appendChild(opt);
  });
  sel.value = (selectedId && list.some(a=>a.id===selectedId)) ? selectedId : '';
}
// True for an older rule saved in one currency on an account in the other.
// The rule itself is left as saved, but its new entries go to no account:
// taking 100 USD off an LBP account as 100 LBP would corrupt its balance.
function recAccountMismatch(rule){
  const a = state.accounts.find(x => x.id === rule.accountId);
  return !!a && a.currency !== rule.currency;
}

export function renderRecurringList(){
  renderReminders();
  const wrap = $('rec-list');
  if(!wrap) return;
  if(state.recurring.length === 0){
    wrap.innerHTML = '<div class="empty">No recurring transactions yet. Add one above — salary, rent, internet, subscriptions, anything that repeats.</div>';
    return;
  }
  const acctName = (id) => { const a = state.accounts.find(x=>x.id===id); return a ? a.name : null; };
  const list = state.recurring.slice().sort((a,b)=> (a.nextDate||'').localeCompare(b.nextDate||'') || (a.name||'').localeCompare(b.name||''));
  const countLabel = list.length + (list.length === 1 ? ' rule' : ' rules');
  wrap.innerHTML = `<div class="list-toolbar"><span class="list-count-chip">${countLabel}</span></div>` + list.map(r=>{
    const isOpen = state.expandedRecurringId === r.id;
    const acct = acctName(r.accountId);
    const amtHtml = r.currency === 'USD' ? fmtUSD(r.amount) : fmtLBP(r.amount);
    const statusHtml = r.active
      ? `<span class="lr-tag income">active</span>`
      : `<span class="lr-tag paused">paused</span>`;
    return `
    <div class="rec-item${r.active ? '' : ' is-paused'}" data-id="${escapeHtml(r.id)}">
      <div class="rec-item-icon ${r.type === 'expense' ? 'out' : 'in'}" aria-hidden="true">${icon(r.type === 'expense' ? 'out' : 'in')}</div>
      <div class="rec-item-main">
        <div class="rec-item-title-row">
          <span class="rec-item-name" translate="no">${escapeHtml(r.name || r.category)}</span>
          ${statusHtml}
        </div>
        <div class="rec-item-meta">
          <span class="amt ${escapeHtml(r.type)}">${amtHtml}</span>
          <span class="dot">·</span>
          <span data-saved>${escapeHtml(r.category)}</span>
          <span class="dot">·</span>
          <span>${FREQ_LABEL[r.frequency] || escapeHtml(r.frequency)}</span>
          ${acct ? `<span class="dot">·</span><span data-saved>${escapeHtml(acct)}</span>` : ''}
          ${recAccountMismatch(r) ? `<span class="rec-mismatch">Different currency, so new entries go to no account. Edit to choose another.</span>` : ''}
          <span class="dot">·</span>
          <span class="next">${r.active ? 'Next ' + escapeHtml(r.nextDate) : 'Paused'}${r.endDate ? ' · Ends ' + escapeHtml(r.endDate) : ''}</span>
        </div>
      </div>
      <div class="rec-item-actions">
        ${isOpen ? `
          <button class="btn quiet small rec-toggle-active">${r.active ? 'Pause' : 'Resume'}</button>
          <button class="btn quiet small rec-edit">Edit</button>
          <button class="btn danger-quiet small rec-del">Delete</button>
          <button aria-label="Close" class="btn icon quiet rec-close" title="Close">${icon('close')}</button>
        ` : `
          <button aria-label="Manage" class="btn icon quiet rec-open" title="Manage">${icon('edit')}</button>
        `}
      </div>
    </div>
  `;}).join('');

  wrap.querySelectorAll('.rec-item').forEach(row=>{
    const id = row.dataset.id;
    const rule = state.recurring.find(r=>r.id===id);
    const openBtn = row.querySelector('.rec-open');
    if(openBtn) openBtn.addEventListener('click', ()=>{ state.expandedRecurringId = id; renderRecurringList(); });
    const closeBtn = row.querySelector('.rec-close');
    if(closeBtn) closeBtn.addEventListener('click', ()=>{ state.expandedRecurringId = null; renderRecurringList(); });
    const toggleBtn = row.querySelector('.rec-toggle-active');
    if(toggleBtn) toggleBtn.addEventListener('click', ()=> toggleRecurringActive(id));
    const editBtn = row.querySelector('.rec-edit');
    if(editBtn) editBtn.addEventListener('click', ()=> startRecurringEdit(rule));
    const delBtn = row.querySelector('.rec-del');
    if(delBtn) delBtn.addEventListener('click', (ev)=>{
      const btn = ev.currentTarget;
      if(btn.dataset.confirm !== '1'){
        btn.dataset.confirm = '1';
        btn.textContent = 'Confirm?';
        btn.classList.add('confirming');
        setTimeout(()=>{ if(btn){ btn.dataset.confirm='0'; btn.textContent = 'Delete'; btn.classList.remove('confirming'); } }, 2500);
      } else {
        state.expandedRecurringId = null;
        deleteRecurring(id);
      }
    });
  });
}

// Pausing only flips `active` — it never rewinds or clears nextDate, so
// resuming later picks up exactly where it left off rather than
// silently backfilling every occurrence that was skipped while paused.
async function toggleRecurringActive(id){
  const idx = state.recurring.findIndex(r=>r.id===id);
  if(idx === -1) return;
  state.recurring[idx].active = !state.recurring[idx].active;
  state.expandedRecurringId = null;
  const ok = await saveRecurring(state.recurring[idx].active ? 'Recurring transaction resumed' : 'Recurring transaction paused');
  if(ok) renderRecurringList();
}

// Deleting a rule only removes the rule itself — every entry it already
// generated stays in the ledger untouched, exactly like deleting a
// category or an account never touches past entries.
async function deleteRecurring(id){
  state.recurring = state.recurring.filter(r=>r.id!==id);
  const ok = await saveRecurring('Recurring transaction deleted');
  if(ok) renderRecurringList();
}

function startRecurringEdit(rule){
  state.editingRecurringId = rule.id;
  $('rec-form-title').textContent = 'Edit recurring transaction';
  setButtonText($('btn-rec-add'), 'Update recurring transaction');
  $('btn-rec-cancel-edit').style.display = 'inline-block';
  $('rec-name').value = rule.name || '';
  setRecType(rule.type);
  populateRecCategorySelect(rule.category);
  $('rec-frequency').value = rule.frequency;
  $('rec-currency').value = rule.currency;
  populateRecAccountSelect(rule.accountId || null);
  $('rec-amount').value = formatAmountValue(String(rule.amount));
  $('rec-start').value = rule.startDate;
  $('rec-end').value = rule.endDate || '';
  state.expandedRecurringId = null;
  renderRecurringList();
  showPage('recurring');
  jumpToForm('rec-form-title', 'rec-name');
}

function resetRecurringForm(){
  forgetUnsaved('recurring');
  state.editingRecurringId = null;
  $('rec-form-title').textContent = 'New recurring transaction';
  setButtonText($('btn-rec-add'), 'Add recurring transaction');
  $('btn-rec-cancel-edit').style.display = 'none';
  $('rec-name').value = '';
  $('rec-amount').value = '';
  $('rec-start').value = todayISO();
  $('rec-end').value = '';
  $('rec-frequency').value = 'monthly';
  $('rec-currency').value = 'USD';
  populateRecAccountSelect(null);
  setRecType('expense');
}

export function setupRecurring() {
  document.querySelectorAll('#rec-type-toggle button').forEach(btn=>{
    btn.addEventListener('click', ()=> setRecType(btn.dataset.rtype));
  });
  $('btn-rec-cancel-edit').addEventListener('click', resetRecurringForm);
  $('rec-currency').addEventListener('change', ()=> populateRecAccountSelect($('rec-account').value));

  onPress('btn-rec-add', async ()=>{
    const name = $('rec-name').value.trim();
    const amount = rawAmountNumber($('rec-amount').value);
    const currency = $('rec-currency').value;
    const category = $('rec-category').value || 'Other';
    const accountId = $('rec-account') && $('rec-account').value ? $('rec-account').value : null;
    const frequency = $('rec-frequency').value;
    const startDate = $('rec-start').value || todayISO();
    const endDate = $('rec-end').value || null;

    if(!name){ toast('Enter a name or description', true); return; }
    if(!amount || amount <= 0){ toast('Enter an amount greater than 0', true); return; }
    if(endDate && endDate < startDate){ toast('End date must be on or after the start date', true); return; }

    if(state.editingRecurringId){
      const idx = state.recurring.findIndex(r=>r.id===state.editingRecurringId);
      if(idx !== -1){
        // Editing a rule never rewinds its progress or touches entries it
        // already generated — it only changes the rule going forward. If
        // the new start date is later than where the rule currently is,
        // next occurrence jumps forward to match the new start date.
        const existing = state.recurring[idx];
        const nextDate = existing.nextDate && existing.nextDate >= startDate ? existing.nextDate : startDate;
        state.recurring[idx] = {
          ...existing, name, type: state.currentRecType, amount, currency, category,
          accountId, frequency, startDate, endDate, nextDate
        };
      }
      const ok = await saveRecurring('Recurring transaction updated');
      if(ok){ resetRecurringForm(); renderRecurringList(); }
    } else {
      const ok = await addRecord('recurring', RECURRING_KEY, v => v, {
        name, type: state.currentRecType, amount, currency, category,
        accountId, frequency, startDate, nextDate: startDate, endDate,
        active: true
      }, ()=> saveRecurring('Recurring transaction added'));
      if(ok){
        resetRecurringForm();
        await processRecurringTransactions();
        renderRecurringList();
        renderList();
        renderOverview();
      }
    }
  });
  $('rec-name').addEventListener('keydown', (ev)=>{ if(ev.key==='Enter') $('btn-rec-add').click(); });
}
