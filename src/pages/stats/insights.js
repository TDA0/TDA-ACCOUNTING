import { CURRENCIES, fmtByCurrency, fmtLBP, fmtUSD, todayISO } from '../../utils/format.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { accountNameOf } from '../../domain/balances.js';
import { daysBetween } from './period.js';

// ---------- facts about a period: habits, records, changes ----------
// higherIsGood: pass true for income-type figures, where a rise is good
// news (green) and a drop is bad (red). Spending keeps the default, where
// a rise is bad and a drop is good.
export function pctChangeHtml(curr, prev, higherIsGood, fmtFn){
  const good = 'trend-good', bad = 'trend-bad';
  if(prev <= 0) return curr > 0 ? '<span class="' + (higherIsGood ? good : bad) + '">▲ +' + (fmtFn || fmtUSD)(curr) + '</span>' : '—';
  const pct = Math.round(((curr - prev) / prev) * 100);
  if(pct === 0) return '<span class="val-note">flat</span>';
  const up = pct > 0;
  return `<span class="${up === !!higherIsGood ? good : bad}">${up?'▲':'▼'} ${Math.abs(pct)}%</span>`;
}

/* The change since the period before, in one currency. */
export const changeHtml = (now, before, currency, higherIsGood = false) =>
  pctChangeHtml(now, before, higherIsGood, (n) => fmtByCurrency(n, currency));

function topCategoryOf(byCat, currency){
  const best = Object.keys(byCat).filter(c => byCat[c][currency] > 0).sort((a, b) => byCat[b][currency] - byCat[a][currency])[0];
  return best === undefined ? null : { name: best, amount: byCat[best][currency] };
}

// Which category by transaction COUNT (not amount) shows up most often —
// a different signal from "top spending category" above: a category can
// dominate the total while rarely occurring (one big annual payment), or
// occur constantly while adding up to little (frequent small buys).
function topCategoryByFrequency(list){
  const counts = Object.create(null);
  (list||[]).filter(e=>e.type==='expense').forEach(e=>{ counts[e.category] = (counts[e.category]||0) + 1; });
  const cats = Object.keys(counts);
  if(!cats.length) return null;
  let best = cats[0];
  cats.forEach(c=>{ if(counts[c] > counts[best]) best = c; });
  return { name: best, count: counts[best] };
}

// The single category whose spend moved the most (up or down) versus the
// previous period, in absolute terms — surfaces the category actually
// driving a change in the totals, rather than making the person hunt for
// it across two category tables.
function biggestMoverCategory(byCat, prevByCat, currency){
  let best = null;
  new Set([...Object.keys(byCat), ...Object.keys(prevByCat)]).forEach(name=>{
    const delta = (byCat[name]?.[currency] || 0) - (prevByCat[name]?.[currency] || 0);
    if(Math.abs(delta) > Math.max(0.01, Math.abs(best?.delta || 0))) best = { name, delta };
  });
  return best;
}

function median(sorted){
  const mid = Math.floor(sorted.length/2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid-1]+sorted[mid])/2;
}

const note = (html) => `<span class="val-note">${html}</span>`;
const nameHtml = (name) => `<span data-saved>${escapeHtml(name)}</span>`;
const dayName = (iso) => new Date(iso+'T00:00:00').toLocaleDateString('en-US', {month:'short', day:'numeric'});

// A fact has its figure in USD and in LBP beside each other, or one figure for both.
const inEach = (label, draw, kind = '') => `<div class="pair${kind}"><dt>${label}</dt>${CURRENCIES.map(c => `<dd>${draw(c)}</dd>`).join('')}</div>`;
const inOne = (label, value, more = '') => `<div class="pair pair--one"><dt>${label}</dt><dd>${value}</dd>${more}</div>`;
const amounts = (label, figure, kind) => inEach(label, c => fmtByCurrency(figure(c), c), kind);
const biggest = (label, byCurrency, kind) => inEach(label, c => byCurrency[c] ? `${fmtByCurrency(byCurrency[c].amount, c)}${note(nameHtml(byCurrency[c].category))}` : '—', kind);
const share = (percent) => `<dd aria-hidden="true" class="track"><div class="fill" style="width:${percent.toFixed(1)}%"></div></dd>`;

// Every amount here is what was entered in that currency; nothing is converted, except
// for the currency split, which compares the two.
export function habitsHtml(s, before, yearBefore, list, {start, end}){
  const expenses = list.filter(e=>e.type==='expense');
  const spent = (stats, c) => stats['expense'+c];
  // For a period that's still in progress (the current day/month/year/range),
  // "average daily" must divide by the days that have actually elapsed, not
  // the full period length — otherwise it's understated until the period ends.
  const today = todayISO();
  const days = daysBetween(start, end);
  const avgDays = start <= today && end > today ? daysBetween(start, today) : days;
  const monthsInPeriod = avgDays <= 31 ? 1 : avgDays / 30.44;

  const facts = [inEach('Top spending category', c => {
    const top = topCategoryOf(s.expenseByCat, c);
    return top ? nameHtml(top.name) + note(fmtByCurrency(top.amount, c)) : '—';
  })];
  if(days > 1) facts.push(amounts('Average daily spending', c => spent(s, c) / avgDays));
  if(days >= 28) facts.push(amounts('Average monthly spending', c => spent(s, c) / monthsInPeriod));
  facts.push(biggest('Biggest expense', s.biggestExpenseIn));
  if(days > 1 && expenses.length){
    const perDay = { USD: {}, LBP: {} }; // ISO date -> spent that day
    expenses.forEach(e=>{
      const inCurrency = perDay[e.currency === 'USD' ? 'USD' : 'LBP'];
      inCurrency[e.date] = (inCurrency[e.date] || 0) + e.amount;
    });
    facts.push(inEach('Highest spending day', c => {
      const [best] = Object.entries(perDay[c]).sort((a, b) => b[1] - a[1]);
      return best ? `<span>${dayName(best[0])}</span>${note(fmtByCurrency(best[1], c))}` : '—';
    }));
  }
  // No-spend days only count days that have actually elapsed — a
  // future-dated or still-in-progress period shouldn't get credited
  // (or blamed) for days that haven't happened yet. A day counts as
  // spent whichever currency was used.
  const elapsedEnd = end > today ? today : end;
  if(days > 1 && start <= elapsedEnd){
    const elapsed = daysBetween(start, elapsedEnd);
    const free = elapsed - new Set(expenses.map(e => e.date).filter(d => d <= elapsedEnd)).size;
    facts.push(inOne('No-spend days', `${free} ${note('of ' + elapsed)}`, share(free / elapsed * 100)));
  }
  facts.push(
    amounts('Average expense', c => s.expenseCountIn[c] ? spent(s, c) / s.expenseCountIn[c] : 0),
    amounts('Median expense', c => {
      const values = expenses.filter(e => (e.currency === 'USD') === (c === 'USD')).map(e => e.amount).sort((a,b)=>a-b);
      return values.length ? median(values) : 0;
    }),
  );
  facts.push(inEach('Biggest category change', c => {
    const mover = biggestMoverCategory(s.expenseByCat, before.expenseByCat, c);
    if(!mover) return '—';
    const up = mover.delta > 0;
    return `${nameHtml(mover.name)}<span class="${up ? 'trend-bad' : 'trend-good'}">${up?'▲':'▼'} ${fmtByCurrency(Math.abs(mover.delta), c)}</span>`;
  }));
  // Same month, one year earlier — a different comparison from the period
  // before (last month), useful for spotting seasonal patterns.
  if(yearBefore) facts.push(inEach('Spending vs same month last year', c => changeHtml(spent(s, c), spent(yearBefore, c), c)));
  const freqCat = topCategoryByFrequency(list);
  if(freqCat) facts.push(inOne('Most frequent expense', `${nameHtml(freqCat.name)} ${note(`${freqCat.count} ${freqCat.count===1?'time':'times'}`)}`));
  if(s.expenseRelUSD > 0){
    const usdShare = Math.round((s.expenseUSD / s.expenseRelUSD) * 100);
    facts.push(inOne('Currency split (expenses)', `${usdShare}% USD · ${100-usdShare}% LBP`, share(usdShare)));
  }
  return facts.join('');
}

export function movedHtml(s){
  const transfers = s.transferCount - s.exchangeCount;
  return [
    amounts('Income', c => s['income'+c], ' pair--in'),
    amounts('Salary', c => s['salary'+c], ' pair--in'),
    biggest('Biggest income', s.biggestIncomeIn, ' pair--in'),
    amounts('Total sent', c => s['transferOut'+c]),
    amounts('Total received', c => s['transferIn'+c]),
    amounts('Transfer net', c => s['transferNet'+c]),
    inOne('Transfers &amp; exchanges', `${s.transferCount} ${note(`(${transfers} transfer${transfers === 1 ? '' : 's'} · ${s.exchangeCount} exchange${s.exchangeCount === 1 ? '' : 's'})`)}`),
    inOne('Transactions', `${s.count} ${note(`(${s.expenseCount} exp · ${s.incomeCount} inc · ${s.salaryCount} sal${s.transferCount ? ' · ' + s.transferCount + ' trf' : ''})`)}`),
    inOne('Categories used', new Set([...Object.keys(s.expenseByCat), ...Object.keys(s.incomeByCat)]).size),
  ].join('');
}

export function categoryTableHtml(byCat, title, opts){
  const cats = Object.keys(byCat);
  if(cats.length === 0) return '';
  const showShare = !!(opts && opts.share);
  const sorted = cats.sort((a,b)=> byCat[b].relUSD - byCat[a].relUSD);
  const totals = sorted.reduce((acc,c)=>{ acc.USD += byCat[c].USD; acc.LBP += byCat[c].LBP; acc.rel += (byCat[c].relUSD || 0); return acc; }, {USD:0,LBP:0,rel:0});
  const shareCell = (v) => {
    if(!(totals.rel > 0) || !(v > 0)) return '<td class="rpt-share"><div class="rpt-share-cell"><span class="rpt-share-bar"></span><span class="rpt-share-pct">—</span></div></td>';
    const p = v / totals.rel * 100;
    const label = p > 0 && p < 1 ? '<1%' : Math.round(p) + '%';
    return `<td class="rpt-share"><div class="rpt-share-cell"><span class="rpt-share-bar"><i style="width:${Math.max(2, Math.min(100, p)).toFixed(1)}%"></i></span><span class="rpt-share-pct"><bdi dir="ltr">${label}</bdi></span></div></td>`;
  };
  const rows = sorted
    .map(c => `<tr><td data-saved>${escapeHtml(c)}</td><td class="num">${fmtUSD(byCat[c].USD)}</td><td class="num">${fmtLBP(byCat[c].LBP)}</td>${showShare ? shareCell(byCat[c].relUSD) : ''}</tr>`)
    .join('');
  return `
    <table class="report-table cat-table">
      <thead><tr><th>${title}</th><th class="num">USD</th><th class="num">LBP</th>${showShare ? '<th class="rpt-share-h">Share</th>' : ''}</tr></thead>
      <tbody>${rows}
        <tr class="total-row"><td>Total</td><td class="num">${fmtUSD(totals.USD)}</td><td class="num">${fmtLBP(totals.LBP)}</td>${showShare ? '<td class="rpt-share"><div class="rpt-share-cell"><span class="rpt-share-pct">100%</span></div></td>' : ''}</tr>
      </tbody>
    </table>
  `;
}

// Reshapes an accountId-keyed breakdown (from computeStats) into a
// name-keyed object with the same {USD,LBP,relUSD,relLBP} shape as a
// category breakdown, so it can be dropped straight into
// renderBreakdown/categoryTableHtml.
export function byAccountToNamed(byAccount){
  const out = Object.create(null);
  Object.keys(byAccount).forEach(id=>{
    const name = accountNameOf(id === '_none' ? null : id);
    out[name] = out[name] || {USD:0,LBP:0,relUSD:0,relLBP:0};
    out[name].USD += byAccount[id].USD;
    out[name].LBP += byAccount[id].LBP;
    out[name].relUSD += byAccount[id].relUSD;
    out[name].relLBP += byAccount[id].relLBP;
  });
  return out;
}
