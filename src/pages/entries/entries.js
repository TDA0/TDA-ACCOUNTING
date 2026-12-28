import { showNewRows } from '../../components/new-rows.js';
import { foldAway, play } from '../../components/motion.js';
import { icon } from '../../icons/icons.js';
import { state } from '../../state.js';
import { $, fmtByCurrency, fmtLBP, fmtUSD } from '../../utils/format.js';
import { entryRate } from '../../domain/exchange-rate.js';
import { escapeHtml, rawAmountNumber } from '../../utils/amount-input.js';
import { saveEntries } from '../../services/records.js';
import { billPaymentDeleted } from '../bills/bills.js';
import { openReceiptViewer } from '../entry/receipts.js';
import { loadEntryIntoForm, resetForm } from '../entry/entry-form.js';
import { addWaitingPayments } from '../recurring/recurring-form.js';
import { accountNameOf } from '../../domain/balances.js';
import { feeIdOf, feeOf, withoutEntry } from '../../domain/transfer-fee.js';
import { fmtConverted, relUSD } from '../../domain/entry-amounts.js';
import { monthTitle, renderSearchTotals } from './search-totals.js';

// ---------- list: filter option population ----------
// Category options come from whatever's actually in use (current config
// plus anything on an existing entry, even a renamed/removed category),
// so the filter always has something real to match against.
function populateListFilterOptions(){
  const catSel = $('list-category-filter');
  const prevCat = catSel.value;
  const catSet = new Set([...state.EXPENSE_CATS, ...state.INCOME_CATS]);
  state.entries.forEach(e=>{ if(e.category) catSet.add(e.category); });
  const cats = Array.from(catSet).sort((a,b)=>a.localeCompare(b));
  catSel.innerHTML = '<option value="">All categories</option>' +
    cats.map(c=>`<option value="${escapeHtml(c)}" data-saved>${escapeHtml(c)}</option>`).join('');
  if(cats.includes(prevCat)) catSel.value = prevCat;

  const acctSel = $('list-account-filter');
  const prevAcct = acctSel.value;
  const acctIds = new Set(state.accounts.map(a=>a.id));
  state.entries.forEach(e=>{ if(e.accountId) acctIds.add(e.accountId); if(e.toAccountId) acctIds.add(e.toAccountId); });
  const acctOptions = ['<option value="">All accounts</option>', '<option value="_none">No account</option>']
    .concat(Array.from(acctIds).map(id => `<option value="${escapeHtml(id)}" data-saved>${escapeHtml(accountNameOf(id))}</option>`));
  acctSel.innerHTML = acctOptions.join('');
  if(prevAcct && (prevAcct === '_none' || acctIds.has(prevAcct))) acctSel.value = prevAcct;
}

function countActiveListFilters(){
  let n = 0;
  if($('list-date-start').value) n++;
  if($('list-date-end').value) n++;
  if($('list-type-filter').value) n++;
  if($('list-category-filter').value) n++;
  if($('list-account-filter').value) n++;
  if($('list-currency-filter').value) n++;
  if($('list-amount-min').value) n++;
  if($('list-amount-max').value) n++;
  return n;
}

function updateListFilterBadge(){
  const n = countActiveListFilters();
  const badge = $('list-filters-badge');
  badge.style.display = n > 0 ? '' : 'none';
  badge.textContent = String(n);
}

// A long ledger opens in parts, so the page stays quick on a phone.
const PART = 50;
let shownCount = PART;

const monthOf = (e) => String(e.date).slice(0, 7);
function countByMonth(list){
  const counts = new Map();
  for(const e of list) counts.set(monthOf(e), (counts.get(monthOf(e)) || 0) + 1);
  return counts;
}
function monthHeading(month, n){
  return `<h2 class="ledger-month"><span>${escapeHtml(monthTitle(month))}</span> <span class="ledger-month__count">${n} ${n === 1 ? 'entry' : 'entries'}</span></h2>`;
}

// ---------- list ----------
export function renderList(){
  populateListFilterOptions();

  const searchFilter = $('list-search').value.trim().toLowerCase();
  const startFilter = $('list-date-start').value;
  const endFilter = $('list-date-end').value;
  const typeFilter = $('list-type-filter').value;
  const categoryFilter = $('list-category-filter').value;
  const accountFilter = $('list-account-filter').value;
  const currencyFilter = $('list-currency-filter').value;
  const minAmount = rawAmountNumber($('list-amount-min').value);
  const maxAmount = rawAmountNumber($('list-amount-max').value);
  const sortMode = $('list-sort').value;
  const wrap = $('ledger-list');

  let list = state.entries.slice();

  if(startFilter) list = list.filter(e => e.date >= startFilter);
  if(endFilter) list = list.filter(e => e.date <= endFilter);
  if(typeFilter) list = list.filter(e => e.type === typeFilter);
  if(categoryFilter) list = list.filter(e => e.category === categoryFilter);
  if(accountFilter){
    list = list.filter(e => accountFilter === '_none'
      ? !e.accountId
      : (e.accountId === accountFilter || e.toAccountId === accountFilter));
  }
  if(currencyFilter) list = list.filter(e => e.currency === currencyFilter);
  // Amount range is compared on the USD-equivalent of each entry's own
  // frozen rate (relUSD) so mixed-currency entries can be filtered on one
  // consistent scale rather than only matching within a single currency.
  if(!isNaN(minAmount)) list = list.filter(e => relUSD(e) >= minAmount);
  if(!isNaN(maxAmount)) list = list.filter(e => relUSD(e) <= maxAmount);

  if(searchFilter){
    list = list.filter(e => {
      const amountStr = String(e.amount);
      const amountFixed = Number(e.amount).toFixed(2);
      const formatted = e.currency === 'USD' ? fmtUSD(e.amount) : fmtLBP(e.amount);
      return (
        (e.category||'').toLowerCase().includes(searchFilter) ||
        (e.note||'').toLowerCase().includes(searchFilter) ||
        (e.currency||'').toLowerCase().includes(searchFilter) ||
        (e.date||'').toLowerCase().includes(searchFilter) ||
        amountStr.includes(searchFilter) ||
        amountFixed.includes(searchFilter) ||
        formatted.toLowerCase().includes(searchFilter)
      );
    });
  }

  // Creation time is baked into every entry id (Date.now() in base-36 is
  // the first 8 characters), so "recently added" works for all existing
  // entries — whether typed in, from a bill, or from a recurring rule —
  // without storing anything new. Editing an entry doesn't change its id.
  const addedMs = e => {
    const id = String(e.id || '');
    if(!/^[0-9a-z]{13}(-fee)?$/.test(id)) return 0;
    const n = parseInt(id.slice(0,8), 36);
    return isNaN(n) ? 0 : n;
  };
  if(sortMode === 'recent'){
    list.sort((a,b)=> (addedMs(b) - addedMs(a)) || String(b.id).localeCompare(String(a.id)));
  } else if(sortMode === 'oldest'){
    list.sort((a,b)=> a.date.localeCompare(b.date) || String(a.id).localeCompare(String(b.id)));
  } else if(sortMode === 'amount-high'){
    list.sort((a,b)=> relUSD(b) - relUSD(a));
  } else if(sortMode === 'amount-low'){
    list.sort((a,b)=> relUSD(a) - relUSD(b));
  } else {
    // Of one day, the last one added comes first, as on the Overview.
    list.sort((a,b)=> b.date.localeCompare(a.date) || String(b.id).localeCompare(String(a.id)));
  }

  updateListFilterBadge();
  const filtersActive = countActiveListFilters() > 0 || !!searchFilter;
  $('list-summary').textContent = filtersActive
    ? `Showing ${list.length} of ${state.entries.length} entries`
    : `${state.entries.length} entries`;
  renderSearchTotals(list, filtersActive);

  if(list.length === 0){
    wrap.innerHTML = state.entries.length === 0
      ? '<div class="empty">No entries yet. Add your first one from the "New Entry" tab.</div>'
      : '<div class="empty">No entries match your filters.</div>';
    return;
  }
  // Transfers don't have a spending/income category — instead show
  // which account moved to which, and (for cross-currency transfers)
  // both the sent and received amounts, so the ledger stays legible
  // without pretending a transfer is income or an expense.
  // Falls back to the currency (e.g. "USD") when a side of the transfer
  // has no linked account — accounts are optional on a transfer now, so
  // "Unknown account" would be misleading for one that was never linked.
  const acctName = (id, fallbackCurrency) => { const a = state.accounts.find(x=>x.id===id); return a ? a.name : (fallbackCurrency || 'No account'); };
  // Months only head the list when it is in date order.
  const byMonth = sortMode === 'newest' || sortMode === 'oldest';
  const inMonth = byMonth ? countByMonth(list) : null;
  const shown = list.slice(0, shownCount), left = list.length - shown.length;
  wrap.innerHTML = shown.map((e, i) => {
    const heading = byMonth && (i === 0 || monthOf(shown[i - 1]) !== monthOf(e)) ? monthHeading(monthOf(e), inMonth.get(monthOf(e))) : '';
    const isTransfer = e.type === 'transfer';
    const titleHtml = isTransfer
      ? `${escapeHtml(acctName(e.accountId, e.currency))} → ${escapeHtml(acctName(e.toAccountId, e.toCurrency || e.currency))}`
      : escapeHtml(e.category);
    const amtHtml = isTransfer && e.toCurrency && e.toCurrency !== e.currency
      ? `<span>${e.currency === 'USD' ? fmtUSD(e.amount) : fmtLBP(e.amount)}</span> <span>→ ${e.toCurrency === 'USD' ? fmtUSD(e.toAmount) : fmtLBP(e.toAmount)}</span>`
      : (e.currency === 'USD' ? fmtUSD(e.amount) : fmtLBP(e.amount));
    // For non-transfer entries, show the converted value in the other
    // currency plus the rate actually used for THIS transaction — the
    // rate is frozen on the entry, so this never shifts just because
    // today's rate is different.
    const convertedHtml = !isTransfer
      ? `<div class="lr-converted">≈ ${fmtConverted(e)} @ ${entryRate(e).toLocaleString('en-US')} LBP/$</div>`
      : '';
    const fee = isTransfer && feeOf(e);
    return `${heading}
    <div class="ledger-row" data-id="${escapeHtml(e.id)}">
      <div class="lr-top">
        <div class="lr-cat">
          <div class="t" data-saved>${titleHtml}</div>
          ${e.note ? `<div class="n" translate="no">${escapeHtml(e.note)}</div>` : ''}
        </div>
        <div class="lr-amt ${escapeHtml(e.type)}">${amtHtml}</div>
      </div>
      <div class="lr-sub">
        <span class="lr-tag ${escapeHtml(e.type)}">${isTransfer ? 'transfer' : escapeHtml(e.type)}</span>
        <div class="lr-date num">${escapeHtml(e.date)}</div>
        ${convertedHtml}
        ${fee ? `<div class="lr-converted">Fee ${fmtByCurrency(fee.amount, fee.currency)}</div>` : ''}
      </div>
      <div class="lr-actions">
        ${e.receipt ? `<button aria-label="View receipt" class="btn icon quiet view-receipt-btn" data-id="${escapeHtml(e.id)}" title="View receipt">${icon('bills')}</button>` : ''}
        ${e.id === state.expandedEntryId ? `
          <button class="btn quiet small edit-btn" data-id="${escapeHtml(e.id)}">Edit</button>
          <button class="btn danger-quiet small del-btn" data-id="${escapeHtml(e.id)}">Delete</button>
          <button aria-label="Close" class="btn icon quiet close-actions-btn" data-id="${escapeHtml(e.id)}" title="Close">${icon('close')}</button>
        ` : `
          <button aria-label="Edit or delete" class="btn icon quiet toggle-actions-btn" data-id="${escapeHtml(e.id)}" title="Edit or delete">${icon('edit')}</button>
        `}
      </div>
    </div>
  `;}).join('') + (left ? `<button class="btn quiet ledger-more" type="button">Show ${Math.min(PART, left)} more · ${left} remaining</button>` : '');
  showNewRows(wrap, state.entries.map(e => e.id));

  wrap.querySelector('.ledger-more')?.addEventListener('click', ()=>{
    const from = shownCount;
    shownCount += PART;
    renderList();
    const rows = [...wrap.querySelectorAll('.ledger-row')].slice(from);
    rows.slice(0, 8).forEach((row, i)=> play(row, [{ opacity: 0, translate: '0 10px' }, {}], { delay: i * 30 }));
    rows[0]?.querySelector('button').focus({ preventScroll: true });
  });

  wrap.querySelectorAll('.toggle-actions-btn').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      state.expandedEntryId = btn.dataset.id;
      renderList();
    });
  });
  wrap.querySelectorAll('.close-actions-btn').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      state.expandedEntryId = null;
      renderList();
    });
  });
  wrap.querySelectorAll('.view-receipt-btn').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      const entry = state.entries.find(e=>e.id===btn.dataset.id);
      if(entry && entry.receipt) openReceiptViewer(entry.receipt);
    });
  });
  wrap.querySelectorAll('.edit-btn').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      const entry = state.entries.find(e=>e.id===btn.dataset.id);
      if(entry){
        state.expandedEntryId = null;
        loadEntryIntoForm(entry);
      }
    });
  });
  wrap.querySelectorAll('.del-btn').forEach(btn=>{
    btn.addEventListener('click', async ()=>{
      if(btn.dataset.confirm !== '1'){
        btn.dataset.confirm = '1';
        btn.textContent = 'Confirm?';
        btn.classList.add('confirming');
        setTimeout(()=>{ if(btn){ btn.dataset.confirm='0'; btn.textContent = 'Delete'; btn.classList.remove('confirming'); } }, 2500);
      } else {
        const deleted = state.entries.find(e => e.id === btn.dataset.id);
        state.entries = withoutEntry(state.entries, btn.dataset.id);
        state.expandedEntryId = null;
        const ok = await saveEntries('Entry deleted');
        if(ok){
          // What is open in the form may have gone too, or lost its fee.
          if(state.editingId && !state.entries.some(e => e.id === state.editingId)) resetForm(true);
          else if(btn.dataset.id === feeIdOf(state.editingId)) $('f-fee').value = '';
          await foldAway(btn.closest('.ledger-row'));
          renderList();
          if(deleted) await billPaymentDeleted(deleted);
          await addWaitingPayments();
        }
      }
    });
  });
}

function renderFromTop(){
  shownCount = PART;
  renderList();
}

function clearFilters(){
  $('list-sort').value = 'newest';
  ['list-search', 'list-date-start', 'list-date-end', 'list-type-filter', 'list-category-filter',
    'list-account-filter', 'list-currency-filter', 'list-amount-min', 'list-amount-max'].forEach(id => { $(id).value = ''; });
}
/* Opens the page with only the entries of one category. `types` are the types they have. */
export function showEntriesOf(category, types){
  clearFilters();
  populateListFilterOptions();
  $('list-category-filter').value = category;
  if(types.size === 1) $('list-type-filter').value = [...types][0];
  shownCount = PART;
  document.querySelector('#nav-tabs .tab-btn[data-tab="list"]').click(); // draws the list too
}

/* Opens the page with only the entries of one account. */
export function openEntriesOf(accountId){
  clearFilters();
  populateListFilterOptions();
  $('list-account-filter').value = accountId;
  shownCount = PART;
  document.querySelector('#nav-tabs .tab-btn[data-tab="list"]').click();
}

export function setupEntries() {
  $('list-search').addEventListener('input', renderFromTop);
  $('list-sort').addEventListener('change', renderFromTop);
  $('list-date-start').addEventListener('change', renderFromTop);
  $('list-date-end').addEventListener('change', renderFromTop);
  $('list-type-filter').addEventListener('change', renderFromTop);
  $('list-category-filter').addEventListener('change', renderFromTop);
  $('list-account-filter').addEventListener('change', renderFromTop);
  $('list-currency-filter').addEventListener('change', renderFromTop);
  $('list-amount-min').addEventListener('input', renderFromTop);
  $('list-amount-max').addEventListener('input', renderFromTop);

  $('list-filters-toggle').addEventListener('click', ()=>{
    const panel = $('list-filters-panel');
    const willShow = panel.style.display === 'none';
    panel.style.display = willShow ? '' : 'none';
    // Only the words change; the icon and the number of filters stay.
    [...$('list-filters-toggle').childNodes].find(n => n.nodeType === Node.TEXT_NODE && n.data.trim()).data = willShow ? 'Hide filters' : 'Filters';
  });

  $('list-clear-filter').addEventListener('click', ()=>{
    clearFilters();
    renderFromTop();
  });
}
