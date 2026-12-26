import { icon } from '../../icons/icons.js';
import { CATS_KEY, state } from '../../state.js';
import { $ } from '../../utils/format.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { toast } from '../../components/toast.js';
import { storedList } from '../../services/add-record.js';
import { saveBudgets, saveCategories, saveEntries, saveRecurring } from '../../services/records.js';
import { saveBills } from '../bills/bills.js';
import { populateCategories } from '../entry/entry-form.js';
import { populateRecCategorySelect } from '../recurring/recurring.js';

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
    <div class="cat-item" data-name="${escapeHtml(name)}">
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
        deleteCategory(kind, name);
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
  const idx = arr.indexOf(oldName);
  if(idx === -1) return;
  arr[idx] = newName;
  if(newName !== oldName){
    state.entries.forEach(e=>{ if(e.type === kind && e.category === oldName) e.category = newName; });
    await saveEntries();
    // Keep a category budget's key in sync with its category's new name,
    // so renaming "Food" to "Groceries" doesn't silently orphan its budget.
    if(kind === 'expense'){
      const b = state.budgets.categories.find(x => x.category === oldName);
      if(b){ b.category = newName; await saveBudgets(); }
    }
    // Recurring rules and bills store the category by name too — keep them in
    // sync so the next generated entry doesn't revert to the old name.
    let recChanged = false;
    state.recurring.forEach(r=>{ if(r.type === kind && r.category === oldName){ r.category = newName; recChanged = true; } });
    if(recChanged) await saveRecurring();
    if(kind === 'expense'){
      let billChanged = false;
      state.bills.forEach(bl=>{ if(bl.category === oldName){ bl.category = newName; billChanged = true; } });
      if(billChanged) await saveBills();
    }
  }
  const ok = await saveCategories('Category updated');
  expandedCat = null;
  if(ok) renderCategoryLists();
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
    populateCategories();
    if($('rec-category')) populateRecCategorySelect($('rec-category').value);
  }
}

async function deleteCategory(kind, name){
  const arr = kind === 'expense' ? state.EXPENSE_CATS : state.INCOME_CATS;
  if(arr.length <= 1){ toast('Keep at least one category', true); renderCategoryLists(); return; }
  const idx = arr.indexOf(name);
  if(idx === -1) return;
  arr.splice(idx, 1);
  const ok = await saveCategories('Category deleted');
  if(ok){
    renderCategoryLists();
    populateCategories();
    if($('rec-category')) populateRecCategorySelect();
  }
}

export function setupCategories() {
  $('cat-add-expense').addEventListener('click', ()=> addCategory('expense'));
  $('cat-add-income').addEventListener('click', ()=> addCategory('income'));
  $('cat-new-expense').addEventListener('keydown', (ev)=>{ if(ev.key==='Enter') addCategory('expense'); });
  $('cat-new-income').addEventListener('keydown', (ev)=>{ if(ev.key==='Enter') addCategory('income'); });
}
