import { play } from '../../components/motion.js';
import { MONTH_NAMES } from '../../state.js';
import { totalsByPeriod } from '../../domain/period-totals.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { $, fmtLBP, fmtUSD } from '../../utils/format.js';

// Years the user opened or closed. Until then only the newest one is open.
const yearOpen = new Map();

export function monthTitle(month){
  const [year, number] = month.split('-');
  return `${MONTH_NAMES[number - 1] || ''} ${year}`;
}

function lineHtml(kind, label, t, inWords){
  if(!t.count) return '';
  // Both currencies as recorded, then together in dollars when pounds are involved.
  const amounts = [t.usd || !t.lbp ? fmtUSD(t.usd) : '', t.lbp ? fmtLBP(t.lbp) : ''].filter(Boolean);
  return `<div class="totals-line">
    <span class="totals-kind">${label}</span>
    <span class="totals-count">${t.count} ${t.count === 1 ? 'entry' : 'entries'}</span>
    <span class="totals-amounts"><span class="amt ${kind}">${amounts.map(a => `<span>${a}</span>`).join(' ')}</span>${t.lbp ? ` <span class="totals-approx">≈ ${fmtUSD(t.approxUSD)}${inWords && t.usd ? ' together' : ''}</span>` : ''}</span>
  </div>`;
}
const linesHtml = (t, inWords) => lineHtml('expense', 'Expenses', t.expense, inWords) + lineHtml('income', 'Income', t.income, inWords);

/* Counts and sums of every entry found, also the ones further down the list. */
export function renderSearchTotals(list, searching){
  const box = $('list-totals');
  const arrives = box.hidden;
  box.hidden = !searching || list.length === 0;
  if(box.hidden){ box.innerHTML = ''; return; }
  const { all, years } = totalsByPeriod(list);
  const n = all.transfers;
  box.innerHTML = `
    <div class="totals-all">
      <h2>Total found</h2>
      ${linesHtml(all, true)}
      ${n ? `<p class="totals-note">${n} ${n === 1 ? 'transfer' : 'transfers'}, not counted as income or expense</p>` : ''}
    </div>
    ${years.map(({ year, totals, months }, i) => `
    <details class="totals-year" data-year="${escapeHtml(year)}"${yearOpen.get(year) ?? i === 0 ? ' open' : ''}>
      <summary><h3>${escapeHtml(year)}</h3><div class="totals-lines">${linesHtml(totals)}</div></summary>
      <ul>${months.map(m => `<li><h4>${escapeHtml(monthTitle(m.month))}</h4><div class="totals-lines">${linesHtml(m.totals)}</div></li>`).join('')}</ul>
    </details>`).join('')}`;
  if(arrives) play(box, [{ opacity: 0, translate: '0 -10px' }, {}]);
  box.querySelectorAll('summary').forEach(summary => summary.addEventListener('click', ()=>{
    const details = summary.parentElement;
    yearOpen.set(details.dataset.year, !details.open);
  }));
}
