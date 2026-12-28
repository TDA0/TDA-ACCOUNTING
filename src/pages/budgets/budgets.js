import { showNewRows } from '../../components/new-rows.js';
import { drawMeters } from '../../components/meters.js';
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
// Gold from 80%, where the reminder on Overview starts too.
export function budgetLineHtml(currency, st){
  const barClass = st.over ? 'over' : (st.pct >= 80 ? 'warn' : '');
  return `
    <div class="budget-line" data-currency="${currency}">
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
  drawMeters(wrap, (stUsd ? budgetLineHtml('USD', stUsd) : '') + (stLbp ? budgetLineHtml('LBP', stLbp) : ''));
}

function populateBudgetCategorySelect(){
  const sel = $('budget-new-cat');
  if(!sel) return;
  const chosen = sel.value;
  const used = new Set(state.budgets.categories.map(b=>b.category));
  const available = state.EXPENSE_CATS.filter(c=>!used.has(c));
  sel.innerHTML = available.length
    ? available.map(c=>`<option value="${escapeHtml(c)}" data-saved>${escapeHtml(c)}</option>`).join('')
    : '<option value="">All categories already budgeted</option>';
  if(available.includes(chosen)) sel.value = chosen;
}

function renderBudgetCatList(){
  const wrap = $('budget-cat-list');
  if(!wrap) return;
  if(state.budgets.categories.length === 0){
    wrap.innerHTML = '<div class="empty">No category budgets yet — add one below.</div>';
    return;
  }
  drawMeters(wrap, state.budgets.categories.map(b => {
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
  }).join(''));
  showNewRows(wrap, state.budgets.categories.map(b => b.id));

  wrap.querySelectorAll('.budget-item').forEach(row=>{
    const id = row.dataset.id;
    const b = state.budgets.categories.find(x=>x.id===id);
    const toggleBtn = row.querySelector('.budget-toggle');
    if(toggleBtn) toggleBtn.addEventListener('click', ()=> openBudget(id, id, '.budget-edit'));
    const closeBtn = row.querySelector('.budget-close');
    if(closeBtn) closeBtn.addEventListener('click', ()=> openBudget(null, id, '.budget-toggle'));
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

/* Shows or hides the buttons of one budget. The keyboard goes on from the button that took their place. */
function openBudget(expanded, id, next){
  state.expandedBudgetId = expanded;
  renderBudgetCatList();
  $('budget-cat-list').querySelector(`[data-id="${CSS.escape(id)}"] ${next}`)?.focus({preventScroll:true});
}

function startBudgetEdit(row, b){
  row.querySelector('.budget-item-actions').remove();
  row.querySelector('.budget-item-head').insertAdjacentHTML('afterend', `
    <div class="budget-edit-form">
      <label class="field"><span>Monthly budget (USD)</span>
        <input type="text" inputmode="decimal" autocomplete="off" value="${b.usd ? formatAmountValue(String(b.usd)) : ''}" class="budget-edit-usd" placeholder="0.00"></label>
      <label class="field"><span>Monthly budget (LBP)</span>
        <input type="text" inputmode="decimal" autocomplete="off" value="${b.lbp ? formatAmountValue(String(b.lbp)) : ''}" class="budget-edit-lbp" placeholder="0"></label>
      <div class="budget-item-actions">
        <button class="btn small primary budget-save" type="button">Save</button>
        <button class="btn small quiet budget-cancel" type="button">Cancel</button>
      </div>
    </div>
  `);
  const form = row.querySelector('.budget-edit-form');
  const usdInput = form.querySelector('.budget-edit-usd'), lbpInput = form.querySelector('.budget-edit-lbp');
  [usdInput, lbpInput].forEach(formatWhileTyping);
  (b.usd || !b.lbp ? usdInput : lbpInput).focus({preventScroll:true});
  form.querySelector('.budget-cancel').addEventListener('click', async ()=>{
    await foldAway(form);
    openBudget(null, b.id, '.budget-toggle');
  });
  const save = form.querySelector('.budget-save');
  save.addEventListener('click', async ()=>{
    if(save.getAttribute('aria-busy')) return;
    const usd = rawAmountNumber(usdInput.value) || 0;
    const lbp = rawAmountNumber(lbpInput.value) || 0;
    if(usd <= 0 && lbp <= 0){ toast('Enter a budget amount in USD or LBP', true); return; }
    save.setAttribute('aria-busy', 'true');
    const ok = await updateBudgetCategory(b.id, { usd, lbp });
    save.removeAttribute('aria-busy');
    if(!ok) return; // what was typed stays, to try again
    await foldAway(form);
    openBudget(null, b.id, '.budget-toggle');
  });
}

async function updateBudgetCategory(id, updates){
  const idx = state.budgets.categories.findIndex(b=>b.id===id);
  if(idx === -1){ toast('This budget was deleted', true); renderBudgetCatList(); return false; }
  state.budgets.categories[idx] = {...state.budgets.categories[idx], ...updates};
  const ok = await saveBudgets('Budget updated');
  if(ok) renderDashboardBudgets();
  return ok;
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

const formatWhileTyping = (input) => input.addEventListener('input', ()=>{ input.value = formatAmountValue(input.value); });

/* Fills in the saved limits. An amount that is being typed stays when `keepTyped`. */
function showOverallLimits(keepTyped){
  [['budget-overall-usd', state.budgets.overallUSD], ['budget-overall-lbp', state.budgets.overallLBP]].forEach(([id, limit])=>{
    const input = $(id), saved = limit ? formatAmountValue(String(limit)) : '';
    if(!keepTyped || input.value === (input.dataset.saved ?? '')) input.value = saved;
    input.dataset.saved = saved;
  });
}

export function renderBudgets(){
  showOverallLimits(false);
  renderOverallBudgetStatus();
  populateBudgetCategorySelect();
  renderBudgetCatList();
}
/* The same after data changed elsewhere, leaving alone what is being typed here. */
export function refreshBudgets(){
  showOverallLimits(true);
  renderOverallBudgetStatus();
  populateBudgetCategorySelect();
  const editing = $('budget-cat-list').querySelector('.budget-item:has(.budget-edit-form)');
  if(!editing || !state.budgets.categories.some(b => b.id === editing.dataset.id)) renderBudgetCatList();
}

export function setupBudgets() {
  ['budget-overall-usd', 'budget-overall-lbp', 'budget-new-usd', 'budget-new-lbp'].forEach(id => formatWhileTyping($(id)));

  onPress('budget-overall-save', async ()=>{
    const usd = rawAmountNumber($('budget-overall-usd').value) || 0;
    const lbp = rawAmountNumber($('budget-overall-lbp').value) || 0;
    const none = !usd && !lbp;
    if(none && !state.budgets.overallUSD && !state.budgets.overallLBP){ toast('Enter a budget amount in USD or LBP', true); return; }
    state.budgets.overallUSD = usd;
    state.budgets.overallLBP = lbp;
    const ok = await saveBudgets(none ? 'Overall budget removed' : 'Overall budget saved');
    if(ok){
      showOverallLimits(false);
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
