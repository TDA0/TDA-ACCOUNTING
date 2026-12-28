import { showNewRows } from '../../components/new-rows.js';
import { foldAway } from '../../components/motion.js';
import { icon } from '../../icons/icons.js';
import { BUDGETS_KEY, state } from '../../state.js';
import { $, fmtByCurrency } from '../../utils/format.js';
import { escapeHtml, formatAmountValue, rawAmountNumber } from '../../utils/amount-input.js';
import { toast } from '../../components/toast.js';
import { addRecord, onPress } from '../../services/add-record.js';
import { saveBudgets } from '../../services/records.js';
import { computeBudgetStatus, currentMonthExpenseTotals } from '../../domain/budget-status.js';
import { renderDashboardBudgets } from '../overview/budgets-card.js';

// ---------- budgeting ----------
export function budgetLineHtml(currency, st){
  const barClass = st.over ? 'over' : (st.pct >= 90 ? 'warn' : '');
  return `
    <div class="budget-line">
      <div class="budget-head">
        <span class="bmeta">${fmtByCurrency(st.spentAmt, currency)} of ${fmtByCurrency(st.budgetAmt, currency)}</span>
        <span class="bmeta ${st.over ? 'over-tag' : ''}">${st.pct}%${st.over ? ' · Over budget' : ''}</span>
      </div>
      <div class="budget-track"><div class="budget-fill ${barClass}" style="width:${Math.min(Math.max(st.pct,0),100)}%;"></div></div>
      <div class="budget-foot">${st.remaining >= 0 ? 'Remaining' : 'Over by'}: ${fmtByCurrency(Math.abs(st.remaining), currency)}</div>
    </div>
  `;
}

function renderOverallBudgetStatus(){
  const wrap = $('budget-overall-status');
  if(!wrap) return;
  const spent = currentMonthExpenseTotals(null);
  const stUsd = computeBudgetStatus(state.budgets.overallUSD, spent.usd);
  const stLbp = computeBudgetStatus(state.budgets.overallLBP, spent.lbp);
  if(!stUsd && !stLbp){
    wrap.innerHTML = '<div class="budget-empty">No overall budget set yet.</div>';
    return;
  }
  wrap.innerHTML = (stUsd ? budgetLineHtml('USD', stUsd) : '') + (stLbp ? budgetLineHtml('LBP', stLbp) : '');
}

function populateBudgetCategorySelect(){
  const sel = $('budget-new-cat');
  if(!sel) return;
  const used = new Set(state.budgets.categories.map(b=>b.category));
  const available = state.EXPENSE_CATS.filter(c=>!used.has(c));
  sel.innerHTML = available.length
    ? available.map(c=>`<option value="${escapeHtml(c)}" data-saved>${escapeHtml(c)}</option>`).join('')
    : '<option value="">All categories already budgeted</option>';
}

export function renderBudgetCatList(){
  const wrap = $('budget-cat-list');
  if(!wrap) return;
  if(state.budgets.categories.length === 0){
    wrap.innerHTML = '<div class="empty">No category budgets yet — add one below.</div>';
    return;
  }
  wrap.innerHTML = state.budgets.categories.map(b => {
    const spent = currentMonthExpenseTotals(b.category);
    const stUsd = computeBudgetStatus(b.usd, spent.usd);
    const stLbp = computeBudgetStatus(b.lbp, spent.lbp);
    const isOpen = state.expandedBudgetId === b.id;
    return `
      <div class="budget-item" data-id="${escapeHtml(b.id)}">
        <div class="budget-item-head">
          <span class="budget-item-name" data-saved>${escapeHtml(b.category)}</span>
          <div class="budget-item-actions">
            ${isOpen ? `
              <button class="btn quiet small budget-edit">Edit</button>
              <button class="btn danger-quiet small budget-del">Delete</button>
              <button aria-label="Close" class="btn icon quiet budget-close" title="Close">${icon('close')}</button>
            ` : `
              <button aria-label="Edit or delete" class="btn icon quiet budget-toggle" title="Edit or delete">${icon('edit')}</button>
            `}
          </div>
        </div>
        ${stUsd ? budgetLineHtml('USD', stUsd) : ''}
        ${stLbp ? budgetLineHtml('LBP', stLbp) : ''}
        ${(!stUsd && !stLbp) ? '<div class="budget-empty">No amount set.</div>' : ''}
      </div>
    `;
  }).join('');
  showNewRows(wrap, state.budgets.categories.map(b => b.id));

  wrap.querySelectorAll('.budget-item').forEach(row=>{
    const id = row.dataset.id;
    const b = state.budgets.categories.find(x=>x.id===id);
    const toggleBtn = row.querySelector('.budget-toggle');
    if(toggleBtn) toggleBtn.addEventListener('click', ()=>{ state.expandedBudgetId = id; renderBudgetCatList(); });
    const closeBtn = row.querySelector('.budget-close');
    if(closeBtn) closeBtn.addEventListener('click', ()=>{ state.expandedBudgetId = null; renderBudgetCatList(); });
    const editBtn = row.querySelector('.budget-edit');
    if(editBtn) editBtn.addEventListener('click', ()=> startBudgetEdit(row, b));
    const delBtn = row.querySelector('.budget-del');
    if(delBtn) delBtn.addEventListener('click', (ev)=>{
      const btn = ev.currentTarget;
      if(btn.dataset.confirm !== '1'){
        btn.dataset.confirm = '1';
        btn.textContent = 'Confirm?';
        btn.classList.add('confirming');
        setTimeout(()=>{ if(btn){ btn.dataset.confirm='0'; btn.textContent = 'Delete'; btn.classList.remove('confirming'); } }, 2500);
      } else {
        state.expandedBudgetId = null;
        deleteBudgetCategory(id, row);
      }
    });
  });
}

function startBudgetEdit(row, b){
  const head = row.querySelector('.budget-item-head');
  head.innerHTML = `
    <div class="budget-edit-form">
      <span class="budget-item-name" data-saved>${escapeHtml(b.category)}</span>
      <input type="text" inputmode="decimal" autocomplete="off" value="${b.usd ? formatAmountValue(String(b.usd)) : ''}" class="budget-edit-usd" placeholder="USD/month">
      <input type="text" inputmode="decimal" autocomplete="off" value="${b.lbp ? formatAmountValue(String(b.lbp)) : ''}" class="budget-edit-lbp" placeholder="LBP/month">
    </div>
    <div class="budget-item-actions">
      <button class="btn small primary budget-save">Save</button>
      <button class="btn small quiet budget-cancel">Cancel</button>
    </div>
  `;
  head.querySelector('.budget-edit-usd').addEventListener('input', ev=>{ ev.target.value = formatAmountValue(ev.target.value); });
  head.querySelector('.budget-edit-lbp').addEventListener('input', ev=>{ ev.target.value = formatAmountValue(ev.target.value); });
  head.querySelector('.budget-cancel').addEventListener('click', ()=>{ state.expandedBudgetId = null; renderBudgetCatList(); });
  head.querySelector('.budget-save').addEventListener('click', ()=>{
    const usd = rawAmountNumber(head.querySelector('.budget-edit-usd').value) || 0;
    const lbp = rawAmountNumber(head.querySelector('.budget-edit-lbp').value) || 0;
    if(usd <= 0 && lbp <= 0){ toast('Enter a budget amount in USD or LBP', true); return; }
    updateBudgetCategory(b.id, { usd, lbp });
  });
}

async function updateBudgetCategory(id, updates){
  const idx = state.budgets.categories.findIndex(b=>b.id===id);
  if(idx === -1) return;
  state.budgets.categories[idx] = {...state.budgets.categories[idx], ...updates};
  const ok = await saveBudgets('Budget updated');
  state.expandedBudgetId = null;
  if(ok){
    renderBudgetCatList();
    renderDashboardBudgets();
  }
}
async function deleteBudgetCategory(id, row){
  state.budgets.categories = state.budgets.categories.filter(b=>b.id !== id);
  const ok = await saveBudgets('Budget deleted');
  if(ok){
    await foldAway(row);
    renderBudgetCatList();
    populateBudgetCategorySelect();
    renderDashboardBudgets();
  }
}

export function renderBudgets(){
  if($('budget-overall-usd')) $('budget-overall-usd').value = state.budgets.overallUSD ? formatAmountValue(String(state.budgets.overallUSD)) : '';
  if($('budget-overall-lbp')) $('budget-overall-lbp').value = state.budgets.overallLBP ? formatAmountValue(String(state.budgets.overallLBP)) : '';
  renderOverallBudgetStatus();
  populateBudgetCategorySelect();
  renderBudgetCatList();
}

export function setupBudgets() {
  if($('budget-overall-usd')) $('budget-overall-usd').addEventListener('input', ev=>{ ev.target.value = formatAmountValue(ev.target.value); });
  if($('budget-overall-lbp')) $('budget-overall-lbp').addEventListener('input', ev=>{ ev.target.value = formatAmountValue(ev.target.value); });
  if($('budget-new-usd')) $('budget-new-usd').addEventListener('input', ev=>{ ev.target.value = formatAmountValue(ev.target.value); });
  if($('budget-new-lbp')) $('budget-new-lbp').addEventListener('input', ev=>{ ev.target.value = formatAmountValue(ev.target.value); });

  if($('budget-overall-save')) $('budget-overall-save').addEventListener('click', async ()=>{
    const usd = rawAmountNumber($('budget-overall-usd').value) || 0;
    const lbp = rawAmountNumber($('budget-overall-lbp').value) || 0;
    state.budgets.overallUSD = usd;
    state.budgets.overallLBP = lbp;
    const ok = await saveBudgets('Overall budget saved');
    if(ok){
      renderOverallBudgetStatus();
      renderDashboardBudgets();
    }
  });

  onPress('budget-cat-add', async ()=>{
    const category = $('budget-new-cat').value;
    if(!category){ toast('Pick a category', true); return; }
    const usd = rawAmountNumber($('budget-new-usd').value) || 0;
    const lbp = rawAmountNumber($('budget-new-lbp').value) || 0;
    if(usd <= 0 && lbp <= 0){ toast('Enter a budget amount in USD or LBP', true); return; }
    if(state.budgets.categories.some(b=>b.category === category)){ toast('This category already has a budget — edit it instead', true); return; }
    const ok = await addRecord('budget', BUDGETS_KEY, v => v.categories, { category, usd, lbp }, ()=> saveBudgets('Category budget added'));
    if(ok){
      $('budget-new-usd').value = '';
      $('budget-new-lbp').value = '';
      populateBudgetCategorySelect();
      renderBudgetCatList();
      renderDashboardBudgets();
    }
  });
}
