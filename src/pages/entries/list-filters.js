// The search, the types and the filters above the list: what is chosen, and how it is shown and cleared.
import { icon } from '../../icons/icons.js';
import { state } from '../../state.js';
import { play } from '../../components/motion.js';
import { accountNameOf } from '../../domain/balances.js';
import { escapeHtml, rawAmountNumber } from '../../utils/amount-input.js';
import { $, fmtUSD, isoLocal } from '../../utils/format.js';

const chosenType = () => document.querySelector('#list-types .on').dataset.type;

/* Everything chosen on the page, for findEntries. */
export const chosenFilters = () => ({
  search: $('list-search').value.trim().toLowerCase(),
  start: $('list-date-start').value,
  end: $('list-date-end').value,
  type: chosenType(),
  category: $('list-category-filter').value,
  account: $('list-account-filter').value,
  currency: $('list-currency-filter').value,
  min: rawAmountNumber($('list-amount-min').value),
  max: rawAmountNumber($('list-amount-max').value),
  sort: $('list-sort').value,
});

// Category options come from whatever's actually in use (current config
// plus anything on an existing entry, even a renamed/removed category),
// so the filter always has something real to match against.
export function fillFilterOptions(){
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

// ---------- periods ----------
const PERIODS = {
  month: (y, m) => [new Date(y, m, 1), new Date(y, m + 1, 0)],
  before: (y, m) => [new Date(y, m - 1, 1), new Date(y, m, 0)],
  year: (y) => [new Date(y, 0, 1), new Date(y, 11, 31)],
  lastyear: (y) => [new Date(y - 1, 0, 1), new Date(y - 1, 11, 31)],
};
function datesOf(period){
  const now = new Date();
  return PERIODS[period](now.getFullYear(), now.getMonth()).map(isoLocal);
}

// ---------- what is chosen ----------
const dateWords = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
/* The filters in use: the field each one clears and the words on its button. */
function filtersInUse({ start, end, category, account, currency, min, max }){
  return [
    start && ['list-date-start', `<span>From ${dateWords(start)}</span>`],
    end && ['list-date-end', `<span>To ${dateWords(end)}</span>`],
    category && ['list-category-filter', `<span data-saved>${escapeHtml(category)}</span>`],
    account && ['list-account-filter', `<span data-saved>${escapeHtml(account === '_none' ? 'No account' : accountNameOf(account))}</span>`],
    currency && ['list-currency-filter', `<span>${escapeHtml(currency)}</span>`],
    !isNaN(min) && ['list-amount-min', `<span>Min ${fmtUSD(min)}</span>`],
    !isNaN(max) && ['list-amount-max', `<span>Max ${fmtUSD(max)}</span>`],
  ].filter(Boolean);
}

/* Shows what is chosen: the number on the button, one chip per filter, the pressed period. */
export function showChosen(chosen){
  const inUse = filtersInUse(chosen);
  const badge = $('list-filters-badge');
  badge.style.display = inUse.length ? '' : 'none';
  if(badge.textContent !== String(inUse.length)){
    badge.textContent = String(inUse.length);
    play(badge, [{ scale: 0.5 }, { scale: 1.2, offset: 0.6 }, { scale: 1 }], { duration: 300 });
  }
  $('list-search-clear').hidden = !$('list-search').value;

  const chips = $('list-chips');
  const before = new Set([...chips.querySelectorAll('button')].map(chip => chip.dataset.clears));
  $('list-chosen').hidden = !inUse.length;
  chips.innerHTML = inUse.map(([field, words]) =>
    `<li><button class="filter-chip" data-clears="${field}" title="Remove this filter" type="button">${words}${icon('close')}</button></li>`).join('');
  chips.querySelectorAll('button').forEach(chip => {
    if(!before.has(chip.dataset.clears)) play(chip, [{ opacity: 0, scale: 0.8 }, {}], { duration: 220 });
  });

  document.querySelectorAll('#list-periods button').forEach(button => {
    const [start, end] = datesOf(button.dataset.period);
    const on = chosen.start === start && chosen.end === end;
    button.classList.toggle('on', on);
    button.setAttribute('aria-pressed', String(on));
  });
  return inUse.length > 0 || !!chosen.search || !!chosen.type;
}

export function chooseType(type){
  document.querySelectorAll('#list-types button').forEach(button => {
    button.classList.toggle('on', button.dataset.type === type);
    button.setAttribute('aria-pressed', String(button.dataset.type === type));
  });
}
const FIELDS = ['list-date-start', 'list-date-end', 'list-category-filter', 'list-account-filter', 'list-currency-filter', 'list-amount-min', 'list-amount-max'];
export function clearFilters(){
  for(const id of ['list-search', ...FIELDS]) $(id).value = '';
  $('list-sort').value = 'newest';
  chooseType('');
}

/* changed runs after every change. */
export function setupListFilters(changed){
  for(const id of ['list-search', 'list-amount-min', 'list-amount-max']) $(id).addEventListener('input', changed);
  for(const id of ['list-sort', 'list-date-start', 'list-date-end', 'list-category-filter', 'list-account-filter', 'list-currency-filter']) $(id).addEventListener('change', changed);

  const clearSearch = ()=>{ $('list-search').value = ''; changed(); };
  $('list-search-clear').addEventListener('click', ()=>{ clearSearch(); $('list-search').focus(); });
  $('list-search').addEventListener('keydown', (ev)=>{ if(ev.key === 'Escape' && $('list-search').value) clearSearch(); });

  $('list-types').addEventListener('click', (ev)=>{
    const button = ev.target.closest('button');
    if(!button || button.classList.contains('on')) return;
    chooseType(button.dataset.type);
    changed();
  });
  $('list-periods').addEventListener('click', (ev)=>{
    const button = ev.target.closest('button');
    if(!button) return;
    const [start, end] = button.classList.contains('on') ? ['', ''] : datesOf(button.dataset.period);
    $('list-date-start').value = start;
    $('list-date-end').value = end;
    changed();
  });
  $('list-chips').addEventListener('click', (ev)=>{
    const chip = ev.target.closest('button');
    if(!chip) return;
    const place = [...$('list-chips').querySelectorAll('button')].indexOf(chip);
    $(chip.dataset.clears).value = '';
    changed();
    // The focus stays in the row, for people who use the keyboard.
    const left = $('list-chips').querySelectorAll('button');
    (left[Math.min(place, left.length - 1)] || $('list-filters-toggle')).focus({ preventScroll: true });
  });
  $('list-clear-filter').addEventListener('click', ()=>{
    clearFilters();
    changed();
    $('list-filters-toggle').focus({ preventScroll: true });
  });

  $('list-filters-toggle').addEventListener('click', ()=>{
    const panel = $('list-filters-panel');
    const willShow = panel.style.display === 'none';
    panel.style.display = willShow ? '' : 'none';
    $('list-filters-words').textContent = willShow ? 'Hide filters' : 'Filters';
    $('list-filters-toggle').setAttribute('aria-expanded', String(willShow));
  });
}
