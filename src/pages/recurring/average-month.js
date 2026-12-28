// The card that spreads every active recurring transaction evenly over the year.
import { drawCharts } from '../../components/motion.js';
import { showFirst } from '../../components/show-all.js';
import { averageMonth } from '../../domain/recurring-plan.js';
import { state } from '../../state.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { $, fmtByCurrency } from '../../utils/format.js';

const FIRST = 5; // categories shown before "Show all"

function lineHtml(name, amount, currency, most, kind) {
  return `<div class="cat-bar-row">
    <div class="cbl">${name}<span class="cbl-amount">${fmtByCurrency(amount, currency)}</span></div>
    <div class="track"><div class="fill" ${kind === 'in' ? 'data-kind="in"' : ''} style="width:${most ? (amount / most * 100).toFixed(1) : 0}%"></div></div>
  </div>`;
}

export function renderAverageMonth() {
  const months = averageMonth(state.recurring);
  $('rec-average-card').hidden = !months.length;
  const html = months.map((month) => {
    const { currency, categories } = month;
    const left = month.in - month.out;
    const most = Math.max(month.in, month.out);
    return `<section class="rec-average">
      <div class="rec-average__left"><h3>${currency}</h3><p><span>${left < 0 ? 'Short by' : 'Left over'}</span> <b class="${left < 0 ? 'out' : 'in'}">${fmtByCurrency(Math.abs(left), currency)}</b></p></div>
      ${lineHtml('<span>Income</span>', month.in, currency, most, 'in')}
      ${lineHtml('<span>Expenses</span>', month.out, currency, most, 'out')}
      ${categories.length > 1 ? `<div class="rec-average__list" id="rec-average-${currency}"><h4>Where it goes</h4>
        ${categories.map(([name, amount]) => lineHtml(`<span data-saved>${escapeHtml(name)}</span>`, amount, currency, categories[0][1], 'out')).join('')}</div>` : ''}
    </section>`;
  }).join('');
  const box = $('rec-average');
  if (box.dataset.shown === html && box.childElementCount) return; // nothing changed, so nothing moves
  box.dataset.shown = html;
  box.innerHTML = html;
  box.querySelectorAll('.rec-average__list').forEach((list) => showFirst(list, [...list.querySelectorAll('.cat-bar-row')], FIRST));
  drawCharts(box);
}
