import { state } from '../../state.js';
import { $, todayISO } from '../../utils/format.js';
import { escapeHtml, formatAmountValue, rawAmountNumber } from '../../utils/amount-input.js';
import { toast } from '../../components/toast.js';
import { saveBudgets } from '../../services/records.js';
import { billDueLabel, billPeriodKey, billPeriodLabel, billsActiveAsOf, fmtByCurrency, toggleBillPaid } from '../bills/bills.js';
import { renderReminders } from '../overview/reminders.js';
import { filterEntries } from '../../domain/statistics.js';

// ---------- budgeting ----------
// Spend for the *current calendar month*, real transactions only —
// pulled straight from `entries` (the same array the whole app is
// backed by, loaded from Supabase/local storage). Only type==='expense'
// counts; income, salary, and — critically — transfers between the
// user's own accounts (type==='transfer') never reduce a budget.
export function currentMonthExpenseTotals(category){
  const now = new Date();
  const list = filterEntries({year: now.getFullYear(), month: now.getMonth()});
  let usd = 0, lbp = 0;
  list.forEach(e=>{
    if(e.type !== 'expense') return;
    if(category && e.category !== category) return;
    if(e.currency === 'USD') usd += e.amount; else lbp += e.amount;
  });
  return {usd, lbp};
}
export function computeBudgetStatus(budgetAmt, spentAmt){
  if(!budgetAmt || budgetAmt <= 0) return null;
  const remaining = budgetAmt - spentAmt;
  return {
    budgetAmt, spentAmt, remaining,
    pct: Math.round((spentAmt / budgetAmt) * 100),
    over: spentAmt > budgetAmt
  };
}
function budgetLineHtml(currency, st){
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
    ? available.map(c=>`<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('')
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
          <span class="budget-item-name">${escapeHtml(b.category)}</span>
          <div class="budget-item-actions">
            ${isOpen ? `
              <button class="btn ghost-teal small budget-edit">✏️ Edit</button>
              <button class="btn ghost small budget-del">🗑️ Delete</button>
              <button class="btn icon subtle budget-close" title="Close">✖</button>
            ` : `
              <button class="btn icon subtle budget-toggle" title="Edit or delete">✏️</button>
            `}
          </div>
        </div>
        ${stUsd ? budgetLineHtml('USD', stUsd) : ''}
        ${stLbp ? budgetLineHtml('LBP', stLbp) : ''}
        ${(!stUsd && !stLbp) ? '<div class="budget-empty">No amount set.</div>' : ''}
      </div>
    `;
  }).join('');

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
        btn.textContent = '⚠️ Confirm?';
        btn.classList.add('confirming');
        setTimeout(()=>{ if(btn){ btn.dataset.confirm='0'; btn.textContent = '🗑️ Delete'; btn.classList.remove('confirming'); } }, 2500);
      } else {
        state.expandedBudgetId = null;
        deleteBudgetCategory(id);
      }
    });
  });
}

function startBudgetEdit(row, b){
  const head = row.querySelector('.budget-item-head');
  head.innerHTML = `
    <div style="display:flex;flex-wrap:wrap;gap:8px;flex:1;align-items:center;">
      <span class="budget-item-name">${escapeHtml(b.category)}</span>
      <input type="text" inputmode="decimal" autocomplete="off" value="${b.usd ? formatAmountValue(String(b.usd)) : ''}" class="budget-edit-usd" placeholder="USD/month" style="width:100px;">
      <input type="text" inputmode="decimal" autocomplete="off" value="${b.lbp ? formatAmountValue(String(b.lbp)) : ''}" class="budget-edit-lbp" placeholder="LBP/month" style="width:110px;">
    </div>
    <div class="budget-item-actions">
      <button class="btn small brass budget-save">💾 Save</button>
      <button class="btn small subtle budget-cancel">✖ Cancel</button>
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
async function deleteBudgetCategory(id){
  state.budgets.categories = state.budgets.categories.filter(b=>b.id !== id);
  const ok = await saveBudgets('Budget deleted');
  if(ok){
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

// Compact read-only budget summary shown on the Overview dashboard —
// same underlying computeBudgetStatus/currentMonthExpenseTotals as the
// full Budgets tab, just rendered without the edit controls.
export function renderDashboardBudgets(){
  renderReminders();
  renderOverviewBills();
  const wrap = $('ov-budgets');
  if(!wrap) return;
  const spentAll = currentMonthExpenseTotals(null);
  const overallUsd = computeBudgetStatus(state.budgets.overallUSD, spentAll.usd);
  const overallLbp = computeBudgetStatus(state.budgets.overallLBP, spentAll.lbp);
  const catBlocks = state.budgets.categories.map(b=>{
    const spent = currentMonthExpenseTotals(b.category);
    const stUsd = computeBudgetStatus(b.usd, spent.usd);
    const stLbp = computeBudgetStatus(b.lbp, spent.lbp);
    if(!stUsd && !stLbp) return '';
    return `
      <div class="budget-item">
        <div class="budget-item-head"><span class="budget-item-name">${escapeHtml(b.category)}</span></div>
        ${stUsd ? budgetLineHtml('USD', stUsd) : ''}
        ${stLbp ? budgetLineHtml('LBP', stLbp) : ''}
      </div>
    `;
  }).join('');

  if(!overallUsd && !overallLbp && !catBlocks){
    wrap.innerHTML = '<div class="budget-empty">No budgets set yet — head to the 🎯 Budgets tab to add one.</div>';
    return;
  }

  const overallHtml = (overallUsd || overallLbp) ? `
    <div class="budget-item">
      <div class="budget-item-head"><span class="budget-item-name">Overall</span></div>
      ${overallUsd ? budgetLineHtml('USD', overallUsd) : ''}
      ${overallLbp ? budgetLineHtml('LBP', overallLbp) : ''}
    </div>
  ` : '';

  wrap.innerHTML = overallHtml + catBlocks;
}

// Compact, actionable bills summary shown on the Overview dashboard —
// every active bill with the paid/unpaid status of its *current* period
// (today/this month/this year, depending on its frequency), with a
// one-tap toggle right there so a bill can be settled without leaving
// the dashboard.
export function renderOverviewBills(){
  const wrap = $('ov-bills-list');
  if(!wrap) return;
  const list = billsActiveAsOf(todayISO());
  if(list.length === 0){
    wrap.innerHTML = '<div class="budget-empty">No bills yet — head to the 🧾 Bills tab to add one.</div>';
    return;
  }
  wrap.innerHTML = list.map(b=>{
    const key = billPeriodKey(b);
    const paid = !!(b.paidPeriods && b.paidPeriods[key]);
    const amtHtml = fmtByCurrency(b.amount, b.currency);
    return `
      <div class="budget-item" data-billid="${escapeHtml(b.id)}">
        <div class="budget-item-head">
          <span class="budget-item-name">${escapeHtml(b.name)}</span>
          <span class="lr-tag ${paid ? 'income' : 'expense'}">${paid ? 'paid' : 'unpaid'} (${billPeriodLabel(b)})</span>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12.5px;color:var(--muted);flex-wrap:wrap;">
          <span>${amtHtml} · ${billDueLabel(b)}</span>
          <button class="btn small ${paid?'subtle':'brass'} ov-bill-toggle-btn" data-id="${escapeHtml(b.id)}">${paid ? '↩️ Mark unpaid' : '✅ Mark paid'}</button>
        </div>
      </div>
    `;
  }).join('');
  wrap.querySelectorAll('.ov-bill-toggle-btn').forEach(btn=>{
    btn.addEventListener('click', ()=> toggleBillPaid(btn.dataset.id));
  });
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

  if($('budget-cat-add')) $('budget-cat-add').addEventListener('click', async ()=>{
    const category = $('budget-new-cat').value;
    if(!category){ toast('Pick a category', true); return; }
    const usd = rawAmountNumber($('budget-new-usd').value) || 0;
    const lbp = rawAmountNumber($('budget-new-lbp').value) || 0;
    if(usd <= 0 && lbp <= 0){ toast('Enter a budget amount in USD or LBP', true); return; }
    if(state.budgets.categories.some(b=>b.category === category)){ toast('This category already has a budget — edit it instead', true); return; }
    state.budgets.categories.push({
      id: Date.now().toString(36) + Math.random().toString(36).slice(2,7),
      category, usd, lbp
    });
    const ok = await saveBudgets('Category budget added');
    if(ok){
      $('budget-new-usd').value = '';
      $('budget-new-lbp').value = '';
      populateBudgetCategorySelect();
      renderBudgetCatList();
      renderDashboardBudgets();
    }
  });
}
