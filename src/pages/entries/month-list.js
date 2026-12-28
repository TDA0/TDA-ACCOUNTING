// The entries under their months and days.
import { moneyTotals } from '../../domain/period-totals.js';
import { dayName } from '../../utils/day-name.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { fmtLBP, fmtUSD } from '../../utils/format.js';
import { rowHtml } from './entry-row.js';
import { monthTitle } from './search-totals.js';

const monthOf = (e) => String(e.date).slice(0, 7);
function groupBy(list, keyOf){
  const groups = new Map();
  for(const e of list){
    const key = keyOf(e);
    if(groups.has(key)) groups.get(key).push(e); else groups.set(key, [e]);
  }
  return groups;
}

function sumHtml(label, kind, sign, t){
  if(!t.count) return '';
  const amounts = [t.usd || !t.lbp ? fmtUSD(t.usd) : '', t.lbp ? fmtLBP(t.lbp) : ''].filter(Boolean);
  return `<div><dt>${label}</dt> <dd class="amt ${kind}">${amounts.map(a => `<span>${sign}${a}</span>`).join(' ')}</dd></div>`;
}
/* What came in and went out in a month. The bar shares its width between the two. */
function sumsHtml(inMonth){
  const { income, expense } = moneyTotals(inMonth);
  if(!income.count && !expense.count) return '';
  const both = income.approxUSD + expense.approxUSD;
  const share = both > 0 ? income.approxUSD / both * 100 : 0;
  return `<dl class="month-sums">${sumHtml('Income', 'income', '+', income)}${sumHtml('Expenses', 'expense', '-', expense)}</dl>
    ${income.count && expense.count ? `<div class="track month-flow"><div class="fill" data-kind="in" style="width:${share.toFixed(2)}%"></div><div class="fill" style="width:${(100 - share).toFixed(2)}%"></div></div>` : ''}`;
}

/* shown: the part of the list that is on the page. The heading of a month counts all of it. */
export function monthsHtml(list, shown, now){
  const whole = groupBy(list, monthOf);
  return [...groupBy(shown, monthOf)].map(([month, entries]) => {
    const inMonth = whole.get(month), n = inMonth.length;
    return `<section class="card ledger-group">
      <h2 class="ledger-month"><span>${escapeHtml(monthTitle(month))}</span> <span class="ledger-month__count">${n} ${n === 1 ? 'entry' : 'entries'}</span></h2>
      ${sumsHtml(inMonth)}
      ${[...groupBy(entries, e => e.date)].map(([date, ofDay]) => `<div class="ledger-day">
        <h3 class="ledger-day__name">${escapeHtml(dayName(date, now, { underMonth: true }))}</h3>
        <div class="ledger-day__rows">${ofDay.map(e => rowHtml(e, { now })).join('')}</div>
      </div>`).join('')}
    </section>`;
  }).join('');
}
