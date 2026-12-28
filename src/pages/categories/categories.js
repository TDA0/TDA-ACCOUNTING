import { showNewRows } from '../../components/new-rows.js';
import { foldAway } from '../../components/motion.js';
import { icon } from '../../icons/icons.js';
import { CATS_KEY, state } from '../../state.js';
import { $ } from '../../utils/format.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { toast } from '../../components/toast.js';
import { storedList } from '../../services/add-record.js';
import { saveBills, saveBudgets, saveCategories, saveEntries, saveRecurring } from '../../services/records.js';
import { populateCategories } from '../entry/entry-form.js';
import { populateBillCategories } from '../bills/bill-form.js';
import { populateRecCategorySelect } from '../recurring/recurring-form.js';

// ---------- category manager ----------
export function renderCategoryLists(){
  renderCategoryList('expense');
  renderCategoryList('income');
}

// id (kind+name) of the category row currently showing its Edit/Delete/✖
// actions — mirrors the same tap-to-reveal pattern used in the Entries list.
let expandedCat = null;

function renderCategoryList(kind){
  const list = kind === 'expense' ? state.EXPENSE_CATS : state.INCOME_CATS;
  const wrap = $('cat-list-' + kind);
  const countEl = $('cat-count-' + kind);
  if(countEl) countEl.textContent = list.length + (list.length === 1 ? ' category' : ' categories');
  if(list.length === 0){
    wrap.innerHTML = '<div class="empty">No categories yet — add one below.</div>';
    return;
  }
  wrap.innerHTML = list.map(name => {
    const isOpen = expandedCat && expandedCat.kind === kind && expandedCat.name === name;
    return `
    <div class="cat-item" data-id="${escapeHtml(name)}" data-name="${escapeHtml(name)}">
      <span class="cat-item-name" data-saved>${escapeHtml(name)}</span>
      <div class="cat-actions">
        ${isOpen ? `
          <button class="btn quiet small cat-edit">Edit</button>
          <button class="btn danger-quiet small cat-del">Delete</button>
          <button aria-label="Close" class="btn icon quiet cat-close" title="Close">${icon('close')}</button>
        ` : `
          <button aria-label="Edit or delete" class="btn icon quiet cat-toggle" title="Edit or delete">${icon('edit')}</button>
        `}
      </div>
    </div>
  `;}).join('');
  showNewRows(wrap, list);

  wrap.querySelectorAll('.cat-item').forEach(row=>{
    const name = row.dataset.name;
    const toggleBtn = row.querySelector('.cat-toggle');
    if(toggleBtn) toggleBtn.addEventListener('click', ()=>{ expandedCat = {kind, name}; renderCategoryList(kind); });
    const closeBtn = row.querySelector('.cat-close');
    if(closeBtn) closeBtn.addEventListener('click', ()=>{ expandedCat = null; renderCategoryList(kind); });
    const editBtn = row.querySelector('.cat-edit');
    if(editBtn) editBtn.addEventListener('click', ()=> startCatEdit(row, kind, name));
    const delBtn = row.querySelector('.cat-del');
    if(delBtn) delBtn.addEventListener('click', (ev)=>{
      const btn = ev.currentTarget;
      if(btn.dataset.confirm !== '1'){
        btn.dataset.confirm = '1';
        btn.textContent = 'Confirm?';
        btn.classList.add('confirming');
        setTimeout(()=>{ if(btn){ btn.dataset.confirm='0'; btn.textContent = 'Delete'; btn.classList.remove('confirming'); } }, 2500);
      } else {
        expandedCat = null;
        deleteCategory(kind, name, row);
      }
    });
  });
}

function startCatEdit(row, kind, oldName){
  row.innerHTML = `
    <input type="text" value="${escapeHtml(oldName)}" class="cat-edit-input">
    <div class="cat-actions">
      <button class="btn small primary cat-save">Save</button>
      <button class="btn small quiet cat-cancel">Cancel</button>
    </div>
  `;
  const input = row.querySelector('.cat-edit-input');
  input.focus();
  input.select();
  row.querySelector('.cat-cancel').addEventListener('click', ()=>{ expandedCat = null; renderCategoryLists(); });
  row.querySelector('.cat-save').addEventListener('click', ()=> renameCategory(kind, oldName, input.value.trim()));
  input.addEventListener('keydown', (ev)=>{
    if(ev.key === 'Enter') renameCategory(kind, oldName, input.value.trim());
    if(ev.key === 'Escape'){ expandedCat = null; renderCategoryLists(); }
  });
}

async function renameCategory(kind, oldName, newName){
  const arr = kind === 'expense' ? state.EXPENSE_CATS : state.INCOME_CATS;
  if(!newName){ toast('Category name cannot be empty', true); renderCategoryLists(); return; }
  if(newName !== oldName && arr.some(c => c.toLowerCase() === newName.toLowerCase())){
    toast('That category already exists', true);
    return;
  }
  if(renaming || !arr.includes(oldName)) return;
  renaming = true;
  try{
    // The category itself comes last: if a save fails on the way, the old name
    // is still in the list and saving the new name again finishes the rest.
    if(newName !== oldName && !(await renameInRecords(kind, oldName, newName))){
      toast('The new name could not be saved everywhere. Save it again to finish', true);
      return;
    }
    const list = kind === 'expense' ? state.EXPENSE_CATS : state.INCOME_CATS;
    list[list.indexOf(oldName)] = newName;
    if(!(await saveCategories('Category updated'))) return;
    expandedCat = null;
    renderCategoryLists();
    refreshCategoryForms(kind, oldName, newName);
  } finally { renaming = false; }
}

// The lists in the forms, with what was chosen there. A renamed one follows its new name.
function refreshCategoryForms(kind, oldName, newName){
  const chosenIn = (id, type) => type === kind && $(id).value === oldName ? newName : $(id).value;
  populateCategories(chosenIn('f-category', state.currentType));
  populateRecCategorySelect(chosenIn('rec-category', state.currentRecType));
  populateBillCategories(chosenIn('bill-category', 'expense'));
}

// Entries, budgets, recurring rules and bills store the category by name.
let renaming = false;
async function renameInRecords(kind, oldName, newName){
  const rename = (list) => {
    const found = list.filter(x => x.category === oldName);
    found.forEach(x => { x.category = newName; });
    return found.length > 0;
  };
  if(rename(state.entries.filter(e => e.type === kind)) && !(await saveEntries())) return false;
  if(rename(state.recurring.filter(r => r.type === kind)) && !(await saveRecurring())) return false;
  if(kind !== 'expense') return true;
  if(rename(state.budgets.categories) && !(await saveBudgets())) return false;
  return !rename(state.bills) || saveBills();
}

async function addCategory(kind){
  const inputEl = $('cat-new-' + kind);
  const name = inputEl.value.trim();
  if(!name){ toast('Enter a category name', true); return; }
  const arr = kind === 'expense' ? state.EXPENSE_CATS : state.INCOME_CATS;
  if(arr.some(c => c.toLowerCase() === name.toLowerCase())){
    toast('That category already exists', true);
    return;
  }
  arr.push(name);
  let ok = await saveCategories('Category added');
  if(!ok){
    // Take the name off the page again, unless it did get stored.
    const lists = kind === 'expense' ? 'EXPENSE_CATS' : 'INCOME_CATS';
    ok = storedList(CATS_KEY, v => v[kind]).includes(name);
    if(!ok) state[lists] = state[lists].filter(c => c !== name);
  }
  if(ok){
    inputEl.value = '';
    renderCategoryLists();
    refreshCategoryForms();
  }
}

async function deleteCategory(kind, name, row){
  const arr = kind === 'expense' ? state.EXPENSE_CATS : state.INCOME_CATS;
  if(arr.length <= 1){ toast('Keep at least one category', true); renderCategoryLists(); return; }
  const idx = arr.indexOf(name);
  if(idx === -1) return;
  arr.splice(idx, 1);
  const ok = await saveCategories('Category deleted');
  if(ok){
    await foldAway(row);
    renderCategoryLists();
    refreshCategoryForms();
  }
}

export function setupCategories() {
  $('cat-add-expense').addEventListener('click', ()=> addCategory('expense'));
  $('cat-add-income').addEventListener('click', ()=> addCategory('income'));
  $('cat-new-expense').addEventListener('keydown', (ev)=>{ if(ev.key==='Enter') addCategory('expense'); });
  $('cat-new-income').addEventListener('keydown', (ev)=>{ if(ev.key==='Enter') addCategory('income'); });
}
