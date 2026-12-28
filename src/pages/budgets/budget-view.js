// What the Budgets page shows: the month at the top, and one tile for each category.
import { showFigure } from '../../components/counting.js';
import { budgetLevel, categoryBudgetsSummary, categoryBudgetStatuses, fullest, leftPerDay, monthProgress } from '../../domain/budget-status.js';
import { icon } from '../../icons/icons.js';
import { state } from '../../state.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { $, CURRENCIES, fmtByCurrency } from '../../utils/format.js';

const LEVELS = {
  over: { tag: 'Over budget', fill: 'over' },
  close: { tag: 'Close to the limit', fill: 'warn' },
  within: { tag: 'Within budget', fill: '' },
};

/* One limit: what is left, its bar with a mark for today, and what was spent. */
export function budgetLineHtml(st){
  const { currency, other } = st;
  const month = monthProgress(), perDay = leftPerDay(st, month);
  return `
    <div class="budget-line" data-currency="${currency}">
      <div class="budget-head">
        <div class="budget-left ${st.over ? 'over-tag' : ''}"><span>${st.remaining >= 0 ? 'Remaining' : 'Over by'}</span> <strong>${fmtByCurrency(Math.abs(st.remaining), currency)}</strong></div>
        <span class="budget-pct ${st.over ? 'over-tag' : ''}">${st.pct}%</span>
      </div>
      <div class="budget-meter">
        <div class="budget-track"><div class="budget-fill ${LEVELS[budgetLevel(st)].fill}" style="width:${Math.min(Math.max(st.pct,0),100)}%;"></div></div>
        <i class="budget-today" style="--today:${(month.share * 100).toFixed(1)}%;"></i>
      </div>
      <div class="budget-foot">
        <span>${fmtByCurrency(st.spentAmt, currency)} of ${fmtByCurrency(st.budgetAmt, currency)}</span>
        ${perDay ? `<span>${fmtByCurrency(perDay, currency)} a day for ${month.days - month.day + 1} days</span>` : ''}
        ${other ? `<span>Includes ${fmtByCurrency(other.amount, other.currency)}, counted as ${fmtByCurrency(other.counted, currency)}</span>` : ''}
      </div>
    </div>
  `;
}

function budgetTileHtml(b, lines, isOpen){
  const level = lines.length ? budgetLevel(fullest(lines)) : null;
  return `
    <div class="budget-item${level ? ` budget-item--${level}` : ''}" data-id="${escapeHtml(b.id)}" data-glide="${escapeHtml(b.id)}">
      <div class="budget-item-head">
        <div class="budget-item-title">
          <span class="budget-item-name" data-saved>${escapeHtml(b.category)}</span>
          ${level ? `<span class="budget-tag">${LEVELS[level].tag}</span>` : ''}
        </div>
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
      ${lines.map(budgetLineHtml).join('') || '<div class="budget-empty">No amount set.</div>'}
    </div>
  `;
}

/* A tile for each category budget, the fullest first. */
export function budgetTilesHtml(){
  const use = (lines) => (lines.length ? fullest(lines).spentAmt / fullest(lines).budgetAmt : -1);
  return state.budgets.categories
    .map(b => ({ b, lines: categoryBudgetStatuses(b) }))
    .sort((one, two) => use(two.lines) - use(one.lines))
    .map(({ b, lines }) => budgetTileHtml(b, lines, state.expandedBudgetId === b.id))
    .join('');
}

/* The card at the top: what is left in all categories together, and how far the month is. */
export function renderBudgetMonth(){
  const { over, close, within, left } = categoryBudgetsSummary();
  $('budget-month').hidden = !(over + close + within);
  const amounts = CURRENCIES.filter(c => c in left).map(c => fmtByCurrency(left[c], c));
  showFigure($('budget-left'), amounts[0] ?? '');
  showFigure($('budget-left-second'), amounts[1] ?? '');
  $('budget-left-second').hidden = !amounts[1];

  const { day, days } = monthProgress();
  $('budget-month-name').textContent = new Date().toLocaleDateString('en-US', {month:'long', year:'numeric'});
  $('budget-month-day').textContent = `Day ${day} of ${days}`;
  $('budget-month-days').innerHTML = Array.from({length: days}, (_, i) => `<i${i + 1 < day ? ' class="past"' : i + 1 === day ? ' class="today"' : ''}></i>`).join('');

  [['budget-count-within', within], ['budget-count-close', close], ['budget-count-over', over]].forEach(([id, count]) => showFigure($(id), String(count)));
}
