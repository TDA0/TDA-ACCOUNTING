import { showNewRows } from '../../components/new-rows.js';
import { followRows } from '../../components/list-moves.js';
import { markFound } from '../../components/found-words.js';
import { foldAway, play } from '../../components/motion.js';
import { icon } from '../../icons/icons.js';
import { state } from '../../state.js';
import { $ } from '../../utils/format.js';
import { saveEntries } from '../../services/records.js';
import { billPaymentDeleted } from '../bills/bills.js';
import { openReceiptViewer } from '../entry/receipts.js';
import { loadEntryIntoForm, resetForm } from '../entry/entry-form.js';
import { addWaitingPayments } from '../recurring/recurring-form.js';
import { feeIdOf, withoutEntry } from '../../domain/transfer-fee.js';
import { detailsHtml, rowHtml } from './entry-row.js';
import { findEntries } from './find-entries.js';
import { chooseType, chosenFilters, clearFilters, fillFilterOptions, setupListFilters, showChosen } from './list-filters.js';
import { monthsHtml } from './month-list.js';
import { renderSearchTotals } from './search-totals.js';

// A long ledger opens in parts, so the page stays quick on a phone.
const PART = 50;
let shownCount = PART;

const emptyHtml = (name, title, text, button) => `<div class="card"><div class="ov-empty">
  <span class="ov-empty__icon">${icon(name)}</span>
  <div class="ov-empty__words"><strong>${title}</strong><p>${text}</p></div>
  ${button}
</div></div>`;
const NOTHING_YET = emptyHtml('entries', 'No entries yet', 'Your income, expenses and transfers will be listed here.',
  '<button class="btn small quiet" data-goto="add" type="button">New entry</button>');
const NOTHING_FOUND = emptyHtml('search', 'No entries match your filters.', 'Try another word, or take a filter away.',
  '<button class="btn small quiet list-start-over" type="button">Clear all filters</button>');

// ---------- list ----------
/* Draws the page from the data as it is now. */
export function renderList(){
  fillFilterOptions();
  drawList();
}
function drawList(){
  const chosen = chosenFilters();
  const list = findEntries(chosen);
  const wrap = $('ledger-list');
  const filtersActive = showChosen(chosen);
  const total = state.entries.length;
  $('list-summary').textContent = filtersActive ? `Showing ${list.length} of ${total} entries` : `${total} entries`;
  renderSearchTotals(list, filtersActive);

  if(list.length === 0){
    wrap.innerHTML = total === 0 ? NOTHING_YET : NOTHING_FOUND;
    markFound([], '');
    return;
  }
  // Months and days only head the list when it is in date order.
  const now = new Date();
  const byMonth = chosen.sort === 'newest' || chosen.sort === 'oldest';
  const shown = list.slice(0, shownCount), left = list.length - shown.length;
  wrap.innerHTML = (byMonth ? monthsHtml(list, shown, now)
    : `<div class="card ledger-group">${shown.map(e => rowHtml(e, { withDay: true, now })).join('')}</div>`)
    + (left ? `<button class="btn quiet ledger-more" type="button">Show ${Math.min(PART, left)} more · ${left} remaining</button>` : '');
  showNewRows(wrap, state.entries.map(e => e.id));
  // After the page has been translated, which happens right after it is drawn.
  queueMicrotask(()=> markFound(wrap.querySelectorAll('.t, .n, .lr-amt'), chosen.search));
}

const rowOf = (id) => $('ledger-list').querySelector(`.ledger-row[data-id="${CSS.escape(id)}"]`);
function closeRow(id){
  const row = rowOf(id);
  state.expandedEntryId = null;
  if(!row) return;
  row.classList.remove('is-open');
  row.querySelector('.toggle-actions-btn').setAttribute('aria-expanded', 'false');
  const details = row.querySelector('.entry__more');
  if(!details) return;
  details.inert = true;
  foldAway(details).then(()=> details.remove());
}
/* Opens the details of one entry in its place and closes the one that was open. */
function openRow(id){
  if(state.expandedEntryId) closeRow(state.expandedEntryId);
  const row = rowOf(id), entry = state.entries.find(e => e.id === id);
  if(!row || !entry) return;
  state.expandedEntryId = id;
  row.querySelector('.entry__more')?.remove(); // still folding from a moment ago
  row.classList.add('is-open');
  row.querySelector('.toggle-actions-btn').setAttribute('aria-expanded', 'true');
  row.insertAdjacentHTML('beforeend', detailsHtml(entry));
  const details = row.querySelector('.entry__more');
  play(details, [
    { height: 0, paddingBlock: 0, opacity: 0, overflow: 'clip' },
    { height: `${details.offsetHeight}px`, overflow: 'clip' },
  ], { duration: 280 });
}

async function deleteEntry(btn){
  const id = btn.dataset.id;
  if(btn.dataset.confirm !== '1'){
    const words = btn.querySelector('span');
    btn.dataset.confirm = '1';
    words.textContent = 'Confirm?';
    btn.classList.add('confirming');
    setTimeout(()=>{ btn.dataset.confirm = '0'; words.textContent = 'Delete'; btn.classList.remove('confirming'); }, 2500);
    return;
  }
  const deleted = state.entries.find(e => e.id === id);
  state.entries = withoutEntry(state.entries, id);
  state.expandedEntryId = null;
  const ok = await saveEntries('Entry deleted');
  if(!ok) return;
  // What is open in the form may have gone too, or lost its fee.
  if(state.editingId && !state.entries.some(e => e.id === state.editingId)) resetForm(true);
  else if(id === feeIdOf(state.editingId)) $('f-fee').value = '';
  // The only entry of a day takes the name of the day with it.
  const row = rowOf(id), day = row?.closest('.ledger-day');
  await foldAway(day?.querySelectorAll('.ledger-row').length === 1 ? day : row);
  renderList();
  if(deleted) await billPaymentDeleted(deleted);
  await addWaitingPayments();
}

function showMore(){
  const from = shownCount;
  shownCount += PART;
  drawList();
  const rows = [...$('ledger-list').querySelectorAll('.ledger-row')].slice(from);
  rows.slice(0, 8).forEach((row, i)=> play(row, [{ opacity: 0, translate: '0 10px' }, {}], { delay: i * 30 }));
  rows[0]?.querySelector('button').focus({ preventScroll: true });
}

function onListClick(ev){
  const btn = ev.target.closest('button');
  if(!btn){
    // Pressing anywhere on an entry opens it. Text that was just selected stays selected.
    const row = ev.target.closest('.entry__more') ? null : ev.target.closest('.ledger-row');
    if(row && getSelection().isCollapsed) row.querySelector('.toggle-actions-btn').click();
    return;
  }
  const id = btn.dataset.id;
  const entry = state.entries.find(e => e.id === id);
  if(btn.matches('.toggle-actions-btn')){ if(state.expandedEntryId === id) closeRow(id); else openRow(id); }
  else if(btn.matches('.view-receipt-btn')){ if(entry?.receipt) openReceiptViewer(entry.receipt); }
  else if(btn.matches('.edit-btn')){ if(entry){ state.expandedEntryId = null; loadEntryIntoForm(entry); } }
  else if(btn.matches('.del-btn')) deleteEntry(btn);
  else if(btn.matches('.ledger-more')) showMore();
  else if(btn.matches('.list-start-over')){ clearFilters(); renderFromTop(); $('list-search').focus({ preventScroll: true }); }
}

function renderFromTop(){
  shownCount = PART;
  const wrap = $('ledger-list');
  const settle = followRows(wrap, '.ledger-row');
  drawList();
  settle();
}

/* Opens the page with only what one filter lets through. */
function openWith(field, value, type = ''){
  clearFilters();
  fillFilterOptions();
  $(field).value = value;
  chooseType(type);
  shownCount = PART;
  document.querySelector('#nav-tabs .tab-btn[data-tab="list"]').click(); // draws the list too
}
/* The entries of one category. `types` are the types they have. */
export const showEntriesOf = (category, types) => openWith('list-category-filter', category, types.size === 1 ? [...types][0] : '');
/* The entries of one account. */
export const openEntriesOf = (accountId) => openWith('list-account-filter', accountId);

export function setupEntries() {
  setupListFilters(renderFromTop);
  $('ledger-list').addEventListener('click', onListClick);
}
