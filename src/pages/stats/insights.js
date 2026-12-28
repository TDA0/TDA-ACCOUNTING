import { CURRENCIES, fmtByCurrency, fmtLBP, fmtUSD, todayISO } from '../../utils/format.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { accountNameOf } from '../../domain/balances.js';

// ---------- extra insight boxes (top category, trend vs previous period, daily avg, currency split) ----------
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

// One line per currency. `lineHtml` gets the currency; what it returns needs no currency of its own.
const linesHtml = (lineHtml) => CURRENCIES.map(c => `<span class="val-note">${c}</span> ${lineHtml(c)}`).join('<br>');
// `pair` returns the amount now and the amount before, in the currency it is given.
export const changesHtml = (pair, higherIsGood = false) =>
  linesHtml(c => pctChangeHtml(...pair(c), higherIsGood, (n) => fmtByCurrency(n, c)));
// The same figure in USD and in LBP, side by side where there is room.
export const eachCurrencyHtml = (draw) => `<div class="donut-row">${CURRENCIES.map(c =>
  `<div class="donut-col"><h5 class="currency-name">${c}</h5>${draw(c)}</div>`).join('')}</div>`;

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

// Every amount here is what was entered in that currency; nothing is converted, except
// for the currency split, which compares the two.
export function extraInsightsHtml(s, prevS, daysInPeriod, list, {periodStart, periodEnd, yoyS}){
  const expenses = list.filter(e=>e.type==='expense');
  const spent = (stats, c) => stats['expense'+c];
  const earned = (stats, c) => stats['income'+c] + stats['salary'+c];
  const box = (label, value, kind = '') => `<div class="stat-box${kind}"><div class="lbl">${label}</div><div class="val">${value}</div></div>`;
  const note = (html) => `<span class="val-note">${html}</span>`;
  const nameHtml = (name) => `<span data-saved>${escapeHtml(name)}</span>`;
  const amounts = (figure) => CURRENCIES.map(c => fmtByCurrency(figure(c), c)).join('<br>');
  // For a period that's still in progress (the current day/month/year/range),
  // "average daily" must divide by the days that have actually elapsed, not
  // the full period length — otherwise it's understated until the period ends.
  const today = todayISO();
  const daysUntil = (end) => Math.round((new Date(end+'T00:00:00') - new Date(periodStart+'T00:00:00'))/86400000) + 1;
  const avgDays = periodStart <= today && periodEnd > today ? Math.max(1, daysUntil(today)) : daysInPeriod;
  const monthsInPeriod = avgDays <= 31 ? 1 : avgDays / 30.44;

  const boxes = [
    box('Spending vs previous period', changesHtml(c => [spent(s, c), spent(prevS, c)])),
    box('Income vs previous period', changesHtml(c => [earned(s, c), earned(prevS, c)], true)),
    box('Top spending category', linesHtml(c => {
      const top = topCategoryOf(s.expenseByCat, c);
      return top ? `${nameHtml(top.name)}<br>${note(fmtByCurrency(top.amount, c))}` : '—';
    }), ' expense'),
  ];
  if(daysInPeriod > 1) boxes.push(box('Average daily spending', amounts(c => spent(s, c) / avgDays)));
  if(daysInPeriod >= 28) boxes.push(box('Average monthly spending', amounts(c => spent(s, c) / monthsInPeriod)));
  boxes.push(box('Biggest category change', linesHtml(c => {
    const mover = biggestMoverCategory(s.expenseByCat, prevS.expenseByCat, c);
    if(!mover) return '—';
    const up = mover.delta > 0;
    return `${nameHtml(mover.name)}<br><span class="${up ? 'trend-bad' : 'trend-good'}">${up?'▲':'▼'} ${fmtByCurrency(Math.abs(mover.delta), c)}</span>`;
  })));
  if(daysInPeriod > 1){
    const perDay = { USD: {}, LBP: {} }; // ISO date -> spent that day
    expenses.forEach(e=>{
      const days = perDay[e.currency === 'USD' ? 'USD' : 'LBP'];
      days[e.date] = (days[e.date] || 0) + e.amount;
    });
    if(expenses.length){
      boxes.push(box('Highest spending day', linesHtml(c => {
        const [best] = Object.entries(perDay[c]).sort((a, b) => b[1] - a[1]);
        if(!best) return '—';
        const day = new Date(best[0]+'T00:00:00').toLocaleDateString('en-US', {month:'short', day:'numeric'});
        return `<span>${day}</span><br>${note(fmtByCurrency(best[1], c))}`;
      }), ' expense'));
    }
    // No-spend days only count days that have actually elapsed — a
    // future-dated or still-in-progress period shouldn't get credited
    // (or blamed) for days that haven't happened yet. A day counts as
    // spent whichever currency was used.
    const elapsedEnd = periodEnd > today ? today : periodEnd;
    if(periodStart <= elapsedEnd){
      const elapsedDays = daysUntil(elapsedEnd);
      const spentDays = new Set(expenses.map(e => e.date).filter(d => d <= elapsedEnd)).size;
      boxes.push(box('No-spend days', `${elapsedDays - spentDays} ${note('of ' + elapsedDays)}`));
    }
  }
  // Same month, one year earlier — a different comparison from "vs
  // previous period" (which for month scope means last month, not last
  // year), useful for spotting seasonal patterns a month-over-month
  // comparison would miss.
  if(yoyS) boxes.push(box('Spending vs same month last year', changesHtml(c => [spent(s, c), spent(yoyS, c)])));

  // Secondary figures go last so the headline ones are what you see first.
  if(s.expenseRelUSD > 0){
    const usdShare = Math.round((s.expenseUSD / s.expenseRelUSD) * 100);
    boxes.push(box('Currency split (expenses)', `${usdShare}% USD · ${100-usdShare}% LBP`));
  }
  boxes.push(box('Median expense', amounts(c => {
    const values = expenses.filter(e => (e.currency === 'USD') === (c === 'USD')).map(e => e.amount).sort((a,b)=>a-b);
    return values.length ? median(values) : 0;
  })));
  boxes.push(box('Categories used', new Set([...Object.keys(s.expenseByCat), ...Object.keys(s.incomeByCat)]).size));
  const freqCat = topCategoryByFrequency(list);
  if(freqCat) boxes.push(box('Most frequent expense', `${nameHtml(freqCat.name)}<br>${note(`${freqCat.count} ${freqCat.count===1?'time':'times'}`)}`, ' expense'));
  return `<div class="stat-grid">${boxes.join('')}</div>`;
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

export function categoryBarsHtml(byCat, currency){
  const ranked = Object.keys(byCat).map(name => ({name, amount: byCat[name][currency]}))
    .filter(r => r.amount > 0)
    .sort((a,b)=> b.amount - a.amount);
  if(!ranked.length) return '<div class="empty">No expenses in this period.</div>';
  return ranked.map(r => `
    <div class="cat-bar-row">
      <div class="cbl"><span data-saved>${escapeHtml(r.name)}</span><span class="cbl-amount">${fmtByCurrency(r.amount, currency)}</span></div>
      <div class="track"><div class="fill" style="width:${Math.round(r.amount / ranked[0].amount * 100)}%;"></div></div>
    </div>
  `).join('');
}

// Reshapes an accountId-keyed breakdown (from computeStats) into a
// name-keyed object with the same {USD,LBP,relUSD,relLBP} shape as a
// category breakdown, so it can be dropped straight into
// donutChartHtml/categoryTableHtml/categoryBarsHtml without new chart code.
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
