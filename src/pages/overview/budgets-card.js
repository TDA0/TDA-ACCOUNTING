// The budgets card on the Overview page.
import { computeBudgetStatus, currentMonthExpenseTotals } from '../../domain/budget-status.js';
import { renderOverviewBills } from './bills-card.js';
import { renderReminders } from './reminders.js';
import { state } from '../../state.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { $, fmtByCurrency } from '../../utils/format.js';
import { showFirst } from '../../components/show-all.js';
import { emptyCardHtml } from './card-empty.js';

// A ring that fills with what is spent, and the amounts beside it.
function budgetRingHtml(currency, st){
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
  let over = [overallUsd, overallLbp].filter(st => st?.over).length;
  // The fullest budgets first, so one that is over is never behind "Show all".
  const catBlocks = state.budgets.categories.map(b=>{
    const spent = currentMonthExpenseTotals(b.category);
    const stUsd = computeBudgetStatus(b.usd, spent.usd);
    const stLbp = computeBudgetStatus(b.lbp, spent.lbp);
    if(!stUsd && !stLbp) return null;
    over += [stUsd, stLbp].filter(st => st?.over).length;
    return { pct: Math.max(stUsd?.pct ?? 0, stLbp?.pct ?? 0), html: `
      <div class="ov-budget">
        <strong data-saved>${escapeHtml(b.category)}</strong>
        ${stUsd ? budgetRingHtml('USD', stUsd) : ''}
        ${stLbp ? budgetRingHtml('LBP', stLbp) : ''}
      </div>
    ` };
  }).filter(Boolean).sort((a, b) => b.pct - a.pct).map(b => b.html).join('');

  if(!overallUsd && !overallLbp && !catBlocks){
    $('ov-budgets-sub').textContent = 'Set a limit and watch it here';
    wrap.innerHTML = emptyCardHtml({ icon: 'budgets', title: 'No budgets yet', text: 'Choose how much to spend this month, in all or for one category.', button: 'Set a budget', goto: 'budgets' });
    return;
  }

  $('ov-budgets-sub').textContent = !over ? 'All within budget' : over === 1 ? '1 budget is over' : `${over} budgets are over`;

  const overallHtml = (overallUsd || overallLbp) ? `
    <div class="ov-budget">
      <strong>Whole month</strong>
      ${overallUsd ? budgetRingHtml('USD', overallUsd) : ''}
      ${overallLbp ? budgetRingHtml('LBP', overallLbp) : ''}
    </div>
  ` : '';

  wrap.innerHTML = overallHtml + catBlocks;
  showFirst(wrap, [...wrap.children], 3);
}
