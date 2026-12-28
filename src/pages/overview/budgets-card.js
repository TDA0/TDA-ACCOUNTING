// The budgets card on the Overview page.
import { categoryBudgetStatuses, overallBudgetStatuses } from '../../domain/budget-status.js';
import { renderOverviewBills } from './bills-card.js';
import { renderReminders } from './reminders.js';
import { state } from '../../state.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { $, fmtByCurrency } from '../../utils/format.js';
import { emptyCardHtml } from './card-empty.js';

// A ring that fills with what is spent, and the amounts beside it.
function budgetRingHtml(st){
  const { currency } = st;
  const tone = st.over ? 'over' : (st.pct >= 80 ? 'warn' : 'ok');
  const filled = Math.min(Math.max(st.pct, 0), 100) * 3.6;
  return `
    <div class="ov-budget__line">
      <div class="ring ring--${tone}" style="--to:${filled}deg;"><span dir="ltr">${st.pct> 999 ? '>999' : st.pct}%</span></div>
      <div>
        <div class="ov-budget__left ${st.over ? 'over-tag' : ''}">${st.remaining >= 0 ? 'Remaining' : 'Over by'}: ${fmtByCurrency(Math.abs(st.remaining), currency)}</div>
        <div class="ov-budget__of">${fmtByCurrency(st.spentAmt, currency)} of ${fmtByCurrency(st.budgetAmt, currency)}</div>
      </div>
    </div>`;
}

// Compact read-only budget summary shown on the Overview dashboard —
// same figures (domain/budget-status.js) as the full
// Budgets tab, just rendered without the edit controls.
export function renderDashboardBudgets(){
  renderReminders();
  renderOverviewBills();
  const wrap = $('ov-budgets');
  if(!wrap) return;
  const overall = overallBudgetStatuses();
  let over = overall.filter(st => st.over).length;
  const catBlocks = state.budgets.categories.map(b=>{
    const lines = categoryBudgetStatuses(b);
    if(!lines.length) return '';
    over += lines.filter(st => st.over).length;
    return `
      <div class="ov-budget">
        <strong data-saved>${escapeHtml(b.category)}</strong>
        ${lines.map(budgetRingHtml).join('')}
      </div>
    `;
  }).join('');

  if(!overall.length && !catBlocks){
    $('ov-budgets-sub').textContent = 'Set a limit and watch it here';
    wrap.innerHTML = emptyCardHtml({ icon: 'budgets', title: 'No budgets yet', text: 'Choose how much to spend this month, in all or for one category.', button: 'Set a budget', goto: 'budgets' });
    return;
  }

  $('ov-budgets-sub').textContent = !over ? 'All within budget' : over === 1 ? '1 budget is over' : `${over} budgets are over`;

  const overallHtml = overall.length ? `
    <div class="ov-budget">
      <strong>Whole month</strong>
      ${overall.map(budgetRingHtml).join('')}
    </div>
  ` : '';

  wrap.innerHTML = overallHtml + catBlocks;
}
