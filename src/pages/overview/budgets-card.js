// The budgets card on the Overview page.
import { computeBudgetStatus, currentMonthExpenseTotals } from '../../domain/budget-status.js';
import { budgetLineHtml } from '../budgets/budgets.js';
import { renderOverviewBills } from './bills-card.js';
import { renderReminders } from './reminders.js';
import { state } from '../../state.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { $ } from '../../utils/format.js';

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
        <div class="budget-item-head"><span class="budget-item-name" data-saved>${escapeHtml(b.category)}</span></div>
        ${stUsd ? budgetLineHtml('USD', stUsd) : ''}
        ${stLbp ? budgetLineHtml('LBP', stLbp) : ''}
      </div>
    `;
  }).join('');

  if(!overallUsd && !overallLbp && !catBlocks){
    wrap.innerHTML = '<div class="budget-empty">No budgets yet. Add one on the Budgets page.</div>';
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
