// The Recurring page: the list by when each one is due, and what its buttons do.
import { slideRows } from '../../components/moving-rows.js';
import { showNewRows } from '../../components/new-rows.js';
import { drawCharts, foldAway, play } from '../../components/motion.js';
import { toast } from '../../components/toast.js';
import { firstOccurrence, recurringEnded } from '../../domain/recurring-dates.js';
import { icon } from '../../icons/icons.js';
import { translate } from '../../i18n/index.js';
import { jumpToForm } from '../../layout/navigation.js';
import { saveRecurring } from '../../services/records.js';
import { state } from '../../state.js';
import { $, todayISO } from '../../utils/format.js';
import { renderReminders } from '../overview/reminders.js';
import { renderAverageMonth } from './average-month.js';
import { renderComingDays, setupComingDays } from './coming-days.js';
import { addDueEntries, resetRecurringForm, startRecurringEdit, startRecurringWith } from './recurring-form.js';
import { detailsHtml, groupOf, ruleHtml, wayOf } from './rule-row.js';

const GROUPS = [['waiting', 'Waiting'], ['soon', 'Within 7 days'], ['later', 'Later'], ['paused', 'Paused'], ['finished', 'Finished']];
const IDEAS = [['Salary', 'income'], ['Rent', 'expense'], ['Internet', 'expense'], ['Subscription', 'expense']];
let filter = 'all'; // 'in' or 'out'

const ruleOf = (id) => state.recurring.find(rule => rule.id === id);

export function renderRecurringList(){
  renderReminders();
  if(!$('rec-list')) return;
  renderComingDays();
  renderAverageMonth();
  renderRows();
}

function emptyHtml(){
  return `<div class="rec-empty">
    <span class="ov-empty__icon">${icon('recurring')}</span>
    <h3>No recurring transactions yet</h3>
    <p>Add it once, and the entry is made for you every time.</p>
    <div class="rec-ideas">${IDEAS.map(([name, type]) => `<button class="qa-chip" data-idea="${name}" data-type="${type}" type="button">${name}</button>`).join('')}</div>
  </div>`;
}

function renderRows(){
  const list = $('rec-list');
  const today = todayISO();
  // Choosing makes sense only where there is a choice.
  const mixed = new Set(state.recurring.map(wayOf)).size > 1;
  if(!mixed) filter = 'all';
  $('rec-filter').hidden = !mixed;
  $('rec-filter').querySelectorAll('button').forEach(button => {
    button.classList.toggle('on', button.dataset.show === filter);
    button.setAttribute('aria-pressed', String(button.dataset.show === filter));
  });
  if(!state.recurring.length){ list.innerHTML = emptyHtml(); showNewRows(list, []); return; }

  const rules = state.recurring.filter(rule => filter === 'all' || wayOf(rule) === filter)
    .sort((a,b)=> (a.nextDate||'').localeCompare(b.nextDate||'') || (a.name||'').localeCompare(b.name||''));
  const focused = list.contains(document.activeElement) && document.activeElement.closest('.rec-item')?.dataset.id;
  slideRows(list, '.rec-item', ()=>{
    list.innerHTML = GROUPS.map(([key, title]) => {
      const rows = rules.filter(rule => groupOf(rule, today) === key);
      if(!rows.length) return '';
      return `<section class="rec-group rec-group--${key}"><h3><span>${title}</span> <span class="list-count-chip">${rows.length}</span></h3>
        <ul class="rec-rows">${rows.map(rule => ruleHtml(rule, today, rule.id === state.expandedRecurringId)).join('')}</ul></section>`;
    }).join('');
  });
  if(focused) list.querySelector(`[data-id="${CSS.escape(focused)}"] .rec-open`)?.focus({preventScroll:true});
  showNewRows(list, state.recurring.map(rule => rule.id));
}

/* Opens a row in its place, and closes the one that was open. */
function openRow(row){
  const wasOpen = row.classList.contains('is-open');
  const top = row.getBoundingClientRect().top;
  for(const open of $('rec-list').querySelectorAll('.rec-item.is-open')){
    const above = open.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING;
    closeRow(open);
    // One above closes at once, or the row that was pressed would slide away from under the finger.
    if(above) open.querySelector('.rec-details')?.remove();
  }
  window.scrollBy({ top: row.getBoundingClientRect().top - top, behavior: 'instant' });
  state.expandedRecurringId = wasOpen ? null : row.dataset.id;
  if(wasOpen) return;
  row.classList.add('is-open');
  row.querySelector('.rec-open').setAttribute('aria-expanded', 'true');
  row.querySelector('.rec-details')?.remove(); // still closing
  row.insertAdjacentHTML('beforeend', detailsHtml(ruleOf(row.dataset.id), todayISO()));
  const details = row.querySelector('.rec-details');
  play(details, [{ height: 0, opacity: 0, overflow: 'clip' }, { height: `${details.offsetHeight}px`, opacity: 1, overflow: 'clip' }], { duration: 340 });
  details.querySelectorAll('.rec-chips li').forEach((chip, i) => play(chip, [{ opacity: 0, translate: '0 8px' }, {}], { delay: 80 + i * 45 }));
}
function closeRow(row){
  row.classList.remove('is-open');
  row.querySelector('.rec-open').setAttribute('aria-expanded', 'false');
  const details = row.querySelector('.rec-details');
  if(details) foldAway(details).then(()=> details.remove());
}

// The first press asks, the second one deletes.
function askDelete(button, row){
  const words = button.querySelector('span');
  if(button.dataset.confirm === '1'){
    state.expandedRecurringId = null;
    deleteRecurring(row.dataset.id);
    return;
  }
  button.dataset.confirm = '1';
  words.textContent = 'Confirm?';
  button.classList.add('confirming');
  setTimeout(()=>{ button.dataset.confirm = '0'; words.textContent = 'Delete'; button.classList.remove('confirming'); }, 2500);
}

// Resuming goes on with the first occurrence from today: what was skipped
// while the rule was paused is not added afterwards.
async function toggleRecurringActive(id){
  const rule = ruleOf(id);
  if(!rule) return;
  const active = !rule.active, today = todayISO();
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
async function deleteRecurring(id){
  state.recurring = state.recurring.filter(r=>r.id!==id);
  const ok = await saveRecurring('Recurring transaction deleted');
  if(ok){
    if(state.editingRecurringId === id) resetRecurringForm();
    await foldAway($('rec-list').querySelector(`[data-id="${CSS.escape(id)}"]`));
    renderRecurringList();
  }
}

/* A rule just added is never hidden by the choice above the list. */
export function showAllRules(){ filter = 'all'; }

export function setupRecurringList(){
  setupComingDays();
  $('rec-filter').addEventListener('click', (event)=>{
    const button = event.target.closest('button');
    if(!button || button.dataset.show === filter) return;
    filter = button.dataset.show;
    renderRows();
    drawCharts($('rec-list'));
    $('rec-list').querySelectorAll('.rec-item').forEach((row, i)=> play(row, [{ opacity: 0, translate: '0 10px' }, {}], { delay: Math.min(i, 8) * 35 }));
  });
  $('rec-list').addEventListener('click', (event)=>{
    const button = event.target.closest('button');
    if(!button) return;
    if(button.dataset.idea){
      startRecurringWith(translate(button.dataset.idea), button.dataset.type, button.dataset.idea);
      jumpToForm('rec-form-title', 'rec-amount');
      return;
    }
    const row = button.closest('.rec-item');
    if(!row || !ruleOf(row.dataset.id)) return;
    if(button.matches('.rec-open')) openRow(row);
    else if(button.matches('.rec-toggle-active')) toggleRecurringActive(row.dataset.id);
    else if(button.matches('.rec-edit')) startRecurringEdit(ruleOf(row.dataset.id));
    else if(button.matches('.rec-del')) askDelete(button, row);
  });
}
