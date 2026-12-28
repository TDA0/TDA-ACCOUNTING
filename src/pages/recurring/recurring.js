import { showNewRows } from '../../components/new-rows.js';
import { foldAway } from '../../components/motion.js';
import { toast } from '../../components/toast.js';
import { icon } from '../../icons/icons.js';
import { FREQ_LABEL, state } from '../../state.js';
import { $, fmtLBP, fmtUSD, todayISO } from '../../utils/format.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { saveRecurring } from '../../services/records.js';
import { renderReminders } from '../overview/reminders.js';
import { addDueEntries, resetRecurringForm, startRecurringEdit } from './recurring-form.js';
import { firstOccurrence, recurringAccountId, recurringEnded, recurringWaitsFor } from '../../services/run-recurring.js';

// ---------- recurring transactions ----------

export function renderRecurringList(){
  renderReminders();
  const wrap = $('rec-list');
  if(!wrap) return;
  if(state.recurring.length === 0){
    wrap.innerHTML = '<div class="empty">No recurring transactions yet. Add one below — salary, rent, internet, subscriptions, anything that repeats.</div>';
    return;
  }
  const acctName = (id) => { const a = state.accounts.find(x=>x.id===id); return a ? a.name : null; };
  const list = state.recurring.slice().sort((a,b)=> (a.nextDate||'').localeCompare(b.nextDate||'') || (a.name||'').localeCompare(b.name||''));
  const countLabel = list.length + (list.length === 1 ? ' rule' : ' rules');
  wrap.innerHTML = `<div class="list-toolbar"><span class="list-count-chip">${countLabel}</span></div>` + list.map(r=>{
    const isOpen = state.expandedRecurringId === r.id;
    const acct = acctName(recurringAccountId(r));
    const amtHtml = r.currency === 'USD' ? fmtUSD(r.amount) : fmtLBP(r.amount);
    const statusHtml = recurringEnded(r) ? '<span class="lr-tag paused">finished</span>' : r.active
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
          ${!acct ? `<span class="rec-mismatch">Waiting for an account. Edit to choose one, then what is due is added.</span>`
    : recurringWaitsFor(r) === 'money' ? `<span class="rec-mismatch">Waiting until there is enough money in the account.</span>` : ''}
          <span class="dot">·</span>
          <span class="next">${recurringEnded(r) ? 'Finished' : r.active ? 'Next ' + escapeHtml(r.nextDate) : 'Paused'}${r.endDate ? ' · Ends ' + escapeHtml(r.endDate) : ''}</span>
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
  showNewRows(wrap, list.map(r => r.id));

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
        deleteRecurring(id, row);
      }
    });
  });
}

// Resuming goes on with the first occurrence from today: what was skipped
// while the rule was paused is not added afterwards.
async function toggleRecurringActive(id){
  const idx = state.recurring.findIndex(r=>r.id===id);
  if(idx === -1) return;
  const rule = state.recurring[idx], active = !rule.active, today = todayISO();
  const nextDate = active && (!rule.nextDate || rule.nextDate < today) ? firstOccurrence(rule, today) : rule.nextDate;
  if(active && recurringEnded({ ...rule, nextDate })){ toast('This one has ended. Edit it and choose a later end date first', true); return; }
  rule.active = active;
  rule.nextDate = nextDate;
  state.expandedRecurringId = null;
  if(await saveRecurring(active ? 'Recurring transaction resumed' : 'Recurring transaction paused')) await addDueEntries();
}

// Deleting a rule only removes the rule itself — every entry it already
// generated stays in the ledger untouched, exactly like deleting a
// category or an account never touches past entries.
async function deleteRecurring(id, row){
  state.recurring = state.recurring.filter(r=>r.id!==id);
  const ok = await saveRecurring('Recurring transaction deleted');
  if(ok){
    if(state.editingRecurringId === id) resetRecurringForm();
    await foldAway(row);
    renderRecurringList();
  }
}

