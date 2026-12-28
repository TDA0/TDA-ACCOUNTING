// The Categories page: the month at the top, a tile for each category, and adding, renaming and deleting them.
import { showFigure } from '../../components/counting.js';
import { showNewRows } from '../../components/new-rows.js';
import { drawCharts, foldAway, play, scrollStyle, slideIn } from '../../components/motion.js';
import { categoryUse } from '../../domain/category-use.js';
import { CATS_KEY, state } from '../../state.js';
import { $, fmtLBP, fmtUSD } from '../../utils/format.js';
import { toast } from '../../components/toast.js';
import { storedList } from '../../services/add-record.js';
import { saveBills, saveBudgets, saveCategories, saveEntries, saveRecurring } from '../../services/records.js';
import { showEntriesOf } from '../entries/entries.js';
import { populateCategories } from '../entry/entry-form.js';
import { populateBillCategories } from '../bills/bill-form.js';
import { populateRecCategorySelect } from '../recurring/recurring-form.js';
import { detailsHtml, listHtml, renameHtml, splitHtml } from './category-view.js';

const KINDS = ['expense', 'income'];
let shownKind = 'expense';
let opened = null; // the name of the category whose details show
let rows = { expense: [], income: [] };

const listOf = (kind) => $('cat-list-' + kind);
const tileOf = (kind, name) => listOf(kind).querySelector(`[data-name="${CSS.escape(name)}"]`);
const openTile = () => (opened === null ? null : tileOf(shownKind, opened));

/* Draws the page as it is on every visit: with every category closed. */
export function openCategories(){
  opened = null;
  drawPage();
}
/* The same after data changed elsewhere. A name that is being typed stays. */
export function renderCategoryLists(){
  if(openTile()?.querySelector('.cat-edit-input') && namesOf(shownKind).includes(opened)) return;
  drawPage();
}

function drawPage(){
  const now = new Date();
  for(const kind of KINDS){
    const use = categoryUse(kind, now);
    rows[kind] = use.rows;
    showFigure($('cat-count-' + kind), String(namesOf(kind).length));
    listOf(kind).innerHTML = listHtml(use.rows, now);
    if(kind === shownKind){
      $('cat-month-title').textContent = kind === 'expense' ? 'Expenses this month' : 'Income this month';
      showFigure($('cat-month-usd'), fmtUSD(use.month.USD));
      showFigure($('cat-month-lbp'), fmtLBP(use.month.LBP));
      $('cat-split').innerHTML = splitHtml(kind, use.rows);
    }
  }
  const tile = openTile();
  if(tile) showDetails(tile); else opened = null;
  pickOut(opened);
  KINDS.forEach(kind => showNewRows(listOf(kind), rows[kind].map(row => row.name)));
}

/* Lights up one part of the bar at the top. null shows them all alike. */
function pickOut(name){
  const parts = [...$('cat-split').querySelectorAll('[data-part]')];
  const known = name !== null && parts.some(part => part.dataset.part === name);
  parts.forEach(part => part.classList.toggle('is-faint', known && part.dataset.part !== name));
}

// ---------- one tile ----------
function showDetails(tile){
  tile.querySelector('.cat-item__more')?.remove();
  tile.insertAdjacentHTML('beforeend', detailsHtml(rows[shownKind].find(row => row.name === tile.dataset.name)));
  tile.classList.add('is-open');
  tile.querySelector('.cat-toggle').setAttribute('aria-expanded', 'true');
}
async function closeTile(tile){
  tile.classList.remove('is-open');
  tile.querySelector('.cat-toggle').setAttribute('aria-expanded', 'false');
  const more = tile.querySelector('.cat-item__more');
  await foldAway(more);
  more?.remove();
}
/* Opens a category and closes the one that was open. Pressed again, it closes. */
function toggleTile(tile){
  const before = openTile();
  const again = before === tile;
  opened = again ? null : tile.dataset.name;
  if(before) closeTile(before);
  if(!again) showDetails(tile);
  pickOut(opened);
}
function goToTile(name){
  const tile = tileOf(shownKind, name);
  if(!tile) return;
  if(openTile() !== tile) toggleTile(tile);
  tile.scrollIntoView({ block: 'center', behavior: scrollStyle() });
  tile.querySelector('.cat-toggle').focus({ preventScroll: true });
}

function startRename(tile){
  tile.querySelector('.cat-item__more').remove();
  tile.insertAdjacentHTML('beforeend', renameHtml(tile.dataset.name));
  const input = tile.querySelector('.cat-edit-input');
  input.focus({ preventScroll: true });
  input.select();
}
/* Back to the details, with the keyboard where it was. */
function stopRename(tile){
  showDetails(tile);
  tile.querySelector('.cat-edit').focus({ preventScroll: true });
}

function pressDelete(button, tile){
  if(button.dataset.confirm === '1'){ deleteCategory(shownKind, tile.dataset.name, tile); return; }
  button.dataset.confirm = '1';
  button.textContent = 'Confirm?';
  button.classList.add('confirming');
  setTimeout(()=>{ button.dataset.confirm = '0'; button.textContent = 'Delete'; button.classList.remove('confirming'); }, 2500);
}

function pressInList(ev){
  const tile = ev.target.closest('.cat-item');
  if(!tile) return;
  const name = tile.dataset.name;
  const pressed = (selector) => ev.target.closest(selector);
  // The whole top of a tile opens it; its button is there for the keyboard.
  if(pressed('.cat-item__top')) toggleTile(tile);
  else if(pressed('.cat-edit')) startRename(tile);
  else if(pressed('.cat-cancel')) stopRename(tile);
  else if(pressed('.cat-save')) renameCategory(shownKind, name, tile.querySelector('input').value.trim());
  else if(pressed('.cat-del')) pressDelete(pressed('.cat-del'), tile);
  else if(pressed('.cat-back')) addName(shownKind, name);
  else if(pressed('.cat-see')) showEntriesOf(name, rows[shownKind].find(row => row.name === name).all.types);
}
function typeInList(ev){
  if(!ev.target.matches('.cat-edit-input')) return;
  const tile = ev.target.closest('.cat-item');
  if(ev.key === 'Enter') renameCategory(shownKind, tile.dataset.name, ev.target.value.trim());
  if(ev.key === 'Escape') stopRename(tile);
}

// ---------- expenses or income ----------
function showKind(kind){
  if(kind === shownKind) return;
  const height = $('cat-lists').offsetHeight;
  shownKind = kind;
  opened = null;
  $('cat-kind').querySelectorAll('button').forEach(b => {
    b.classList.toggle('on', b.dataset.kind === kind);
    b.setAttribute('aria-pressed', String(b.dataset.kind === kind));
  });
  KINDS.forEach(k => { listOf(k).hidden = k !== kind; });
  $('cat-add-form').querySelectorAll('[data-for]').forEach(form => { form.hidden = form.dataset.for !== kind; });
  drawPage();
  const forward = (kind === 'income') === (document.documentElement.dir !== 'rtl');
  slideIn($('cat-lists'), forward ? 1 : -1, height);
  drawCharts($('cat-split'));
  $('cat-split').querySelectorAll('.cat-key').forEach((key, i) => play(key, [{ opacity: 0, translate: '0 8px' }, {}], { delay: i * 45 }));
}

// ---------- changes ----------
const namesOf = (kind) => kind === 'expense' ? state.EXPENSE_CATS : state.INCOME_CATS;

async function renameCategory(kind, oldName, newName){
  const arr = namesOf(kind);
  if(!newName){ toast('Category name cannot be empty', true); return; }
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
    const list = namesOf(kind);
    list[list.indexOf(oldName)] = newName;
    if(!(await saveCategories('Category updated'))) return;
    opened = null;
    drawPage();
    tileOf(kind, newName)?.querySelector('.cat-toggle').focus({ preventScroll: true });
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
  if(await addName(kind, name)) inputEl.value = '';
}
async function addName(kind, name){
  const arr = namesOf(kind);
  if(arr.some(c => c.toLowerCase() === name.toLowerCase())){
    toast('That category already exists', true);
    return false;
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
    drawPage();
    refreshCategoryForms();
    // It may stand far below the form.
    tileOf(kind, name)?.scrollIntoView({ block: 'center', behavior: scrollStyle() });
  }
  return ok;
}

async function deleteCategory(kind, name, row){
  const arr = namesOf(kind);
  if(arr.length <= 1){ toast('Keep at least one category', true); return; }
  const idx = arr.indexOf(name);
  if(idx === -1) return;
  arr.splice(idx, 1);
  const ok = await saveCategories('Category deleted');
  if(ok){
    opened = null;
    await foldAway(row);
    drawPage();
    refreshCategoryForms();
  }
}

export function setupCategories() {
  for(const kind of KINDS){
    $('cat-add-' + kind).addEventListener('click', ()=> addCategory(kind));
    $('cat-new-' + kind).addEventListener('keydown', (ev)=>{ if(ev.key === 'Enter') addCategory(kind); });
    listOf(kind).addEventListener('click', pressInList);
    listOf(kind).addEventListener('keydown', typeInList);
    // Pointing at a category shows its part of the bar.
    listOf(kind).addEventListener('pointerover', (ev)=>{
      if(ev.pointerType === 'mouse') pickOut(ev.target.closest('.cat-item')?.dataset.name ?? opened);
    });
    listOf(kind).addEventListener('pointerleave', ()=> pickOut(opened));
  }
  $('cat-kind').addEventListener('click', (ev)=>{
    const button = ev.target.closest('button');
    if(button) showKind(button.dataset.kind);
  });
  $('cat-split').addEventListener('click', (ev)=>{
    const key = ev.target.closest('.cat-key');
    if(key) goToTile(key.dataset.part);
  });
}
