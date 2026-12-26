import { fmtLBP, fmtUSD, todayISO } from '../../utils/format.js';
import { accountNameOf, relLBP, relUSD } from '../overview/gold-fuel-calculator.js';
import { escapeHtml } from '../../utils/amount-input.js';

// ---------- extra insight boxes (top category, trend vs previous period, daily avg, currency split) ----------
// relTotal() previously re-converted already-aggregated USD+LBP sums
// using one global rate — that's exactly the bug that made mixed-
// currency totals inaccurate over time. Every caller below now reads
// the .relUSD figure that computeStats() already built up entry-by-entry
// (see computeStats), so each entry's own frozen rate is what actually
// gets used.
// higherIsGood: pass true for income-type figures, where a rise is good
// news (green) and a drop is bad (red). Spending keeps the default, where
// a rise is bad and a drop is good.
export function pctChangeHtml(curr, prev, higherIsGood, fmtFn){
  const good = 'var(--green-ok)', bad = 'var(--brick)';
  if(prev <= 0) return curr > 0 ? '<span style="color:' + (higherIsGood ? good : bad) + ';">▲ +' + (fmtFn || fmtUSD)(curr) + '</span>' : '—';
  const pct = Math.round(((curr - prev) / prev) * 100);
  if(pct === 0) return '<span style="color:var(--muted);">flat</span>';
  const up = pct > 0;
  return `<span style="color:${up === !!higherIsGood ? good : bad};">${up?'▲':'▼'} ${Math.abs(pct)}%</span>`;
}

function topCategoryOf(byCat){
  const cats = Object.keys(byCat);
  if(!cats.length) return null;
  let best = cats[0];
  cats.forEach(c=>{ if(byCat[c].relUSD > byCat[best].relUSD) best = c; });
  return { name: best, ...byCat[best] };
}

// Which category by transaction COUNT (not amount) shows up most often —
// a different signal from "top spending category" above: a category can
// dominate the total while rarely occurring (one big annual payment), or
// occur constantly while adding up to little (frequent small buys).
function topCategoryByFrequency(list){
  const counts = {};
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
function biggestMoverCategory(byCat, prevByCat, relKey){
  const cats = new Set([...Object.keys(byCat||{}), ...Object.keys(prevByCat||{})]);
  let best = null, bestDelta = 0;
  cats.forEach(c=>{
    const curVal = byCat && byCat[c] ? (byCat[c][relKey] !== undefined ? byCat[c][relKey] : byCat[c].relUSD) : 0;
    const prevVal = prevByCat && prevByCat[c] ? (prevByCat[c][relKey] !== undefined ? prevByCat[c][relKey] : prevByCat[c].relUSD) : 0;
    const delta = curVal - prevVal;
    if(best === null || Math.abs(delta) > Math.abs(bestDelta)){ best = c; bestDelta = delta; }
  });
  return (best !== null && Math.abs(bestDelta) > 0.01) ? { name: best, delta: bestDelta } : null;
}

// Per-day expense totals for the period, used for the "highest spending
// day" and "no-spend days" boxes below. Keyed by ISO date string.
function perDayExpenseTotals(list, relFn){
  const perDay = {};
  (list||[]).filter(e=>e.type==='expense').forEach(e=>{
    perDay[e.date] = (perDay[e.date] || 0) + relFn(e);
  });
  return perDay;
}

export function extraInsightsHtml(s, prevS, daysInPeriod, list, curr='USD', opts={}){
  const fmt = curr === 'USD' ? fmtUSD : fmtLBP;
  const relKey = curr === 'USD' ? 'relUSD' : 'relLBP';
  const relFn = curr === 'USD' ? relUSD : relLBP;
  const relExpense = s[curr==='USD'?'expenseRelUSD':'expenseRelLBP'];
  const relExpensePrev = prevS ? prevS[curr==='USD'?'expenseRelUSD':'expenseRelLBP'] : 0;
  const relInflow = s[curr==='USD'?'incomeRelUSD':'incomeRelLBP'] + s[curr==='USD'?'salaryRelUSD':'salaryRelLBP'];
  const relInflowPrev = prevS ? (prevS[curr==='USD'?'incomeRelUSD':'incomeRelLBP'] + prevS[curr==='USD'?'salaryRelUSD':'salaryRelLBP']) : 0;
  const top = topCategoryOf(s.expenseByCat);
  const usdShare = s.expenseRelUSD > 0 ? Math.round((s.expenseUSD / s.expenseRelUSD) * 100) : null;
  const uniqueCats = new Set(Object.keys(s.expenseByCat).concat(Object.keys(s.incomeByCat))).size;
  const expenseVals = (list||[]).filter(e=>e.type==='expense').map(e=> relFn(e)).sort((a,b)=>a-b);
  let median = null;
  if(expenseVals.length){
    const mid = Math.floor(expenseVals.length/2);
    median = expenseVals.length % 2 ? expenseVals[mid] : (expenseVals[mid-1]+expenseVals[mid])/2;
  }
  const monthsInPeriod = daysInPeriod / 30.44;
  // For a period that's still in progress (the current day/month/year/range),
  // "average daily" must divide by the days that have actually elapsed, not
  // the full period length — otherwise it's understated until the period ends.
  let avgDays = daysInPeriod;
  if(opts.periodStart && opts.periodEnd){
    const t = todayISO();
    if(opts.periodStart <= t && opts.periodEnd > t){
      avgDays = Math.max(1, Math.round((new Date(t+'T00:00:00') - new Date(opts.periodStart+'T00:00:00'))/86400000) + 1);
    }
  }

  const boxes = [];
  // Secondary figures go last so the headline ones (vs previous period, top
  // category, daily average, biggest changes) are what you see first.
  const late = [];
  boxes.push(`<div class="stat-box"><div class="lbl">Spending vs previous period</div><div class="val" style="font-size:15px;">${pctChangeHtml(relExpense, relExpensePrev, false, fmt)}</div></div>`);
  boxes.push(`<div class="stat-box"><div class="lbl">Income vs previous period</div><div class="val" style="font-size:15px;">${pctChangeHtml(relInflow, relInflowPrev, true, fmt)}</div></div>`);
  boxes.push(`<div class="stat-box expense"><div class="lbl">Top spending category</div><div class="val">${top ? escapeHtml(top.name) + '<br><span style="font-size:11.5px;color:var(--muted);font-weight:500;">≈ '+fmt(top[relKey] !== undefined ? top[relKey] : top.relUSD)+'</span>' : '—'}</div></div>`);
  if(daysInPeriod > 1){
    boxes.push(`<div class="stat-box"><div class="lbl">Average daily spending</div><div class="val">≈ ${fmt(relExpense / avgDays)}</div></div>`);
  }
  if(daysInPeriod >= 28){
    boxes.push(`<div class="stat-box"><div class="lbl">Average monthly spending</div><div class="val">≈ ${fmt(relExpense / monthsInPeriod)}</div></div>`);
  }
  if(usdShare !== null){
    late.push(`<div class="stat-box"><div class="lbl">Currency split (expenses)</div><div class="val" style="font-size:14px;">${usdShare}% USD · ${100-usdShare}% LBP</div></div>`);
  }
  late.push(`<div class="stat-box"><div class="lbl">Median expense</div><div class="val">${median === null ? '—' : '≈ '+fmt(median)}</div></div>`);
  late.push(`<div class="stat-box"><div class="lbl">Categories used</div><div class="val">${uniqueCats}</div></div>`);

  // ---- new insights ----
  const freqCat = topCategoryByFrequency(list);
  if(freqCat){
    late.push(`<div class="stat-box expense"><div class="lbl">Most frequent expense</div><div class="val">${escapeHtml(freqCat.name)}<br><span style="font-size:11.5px;color:var(--muted);font-weight:500;">${freqCat.count} ${freqCat.count===1?'time':'times'}</span></div></div>`);
  }
  const mover = biggestMoverCategory(s.expenseByCat, prevS ? prevS.expenseByCat : null, relKey);
  if(mover){
    const up = mover.delta > 0;
    boxes.push(`<div class="stat-box"><div class="lbl">Biggest category change</div><div class="val" style="font-size:14px;">${escapeHtml(mover.name)}<br><span style="font-size:13px;color:${up?'var(--brick)':'var(--green-ok)'};">${up?'▲':'▼'} ${fmt(Math.abs(mover.delta))}</span></div></div>`);
  }
  if(daysInPeriod > 1){
    const perDay = perDayExpenseTotals(list, relFn);
    const dates = Object.keys(perDay);
    if(dates.length){
      let bestDate = dates[0];
      dates.forEach(d=>{ if(perDay[d] > perDay[bestDate]) bestDate = d; });
      const bd = new Date(bestDate+'T00:00:00').toLocaleDateString('en-US', {month:'short', day:'numeric'});
      boxes.push(`<div class="stat-box expense"><div class="lbl">Highest spending day</div><div class="val">${bd}<br><span style="font-size:11.5px;color:var(--muted);font-weight:500;">≈ ${fmt(perDay[bestDate])}</span></div></div>`);
    }
    // No-spend days only count days that have actually elapsed — a
    // future-dated or still-in-progress period shouldn't get credited
    // (or blamed) for days that haven't happened yet.
    const todayStr = todayISO();
    const periodStart = opts.periodStart, periodEnd = opts.periodEnd;
    if(periodStart && periodEnd){
      const elapsedEnd = periodEnd > todayStr ? todayStr : periodEnd;
      if(periodStart <= elapsedEnd){
        const elapsedDays = Math.round((new Date(elapsedEnd+'T00:00:00') - new Date(periodStart+'T00:00:00'))/86400000) + 1;
        const noSpendDays = elapsedDays - dates.filter(d => d <= elapsedEnd).length;
        boxes.push(`<div class="stat-box"><div class="lbl">No-spend days</div><div class="val">${noSpendDays} <span style="font-size:11.5px;color:var(--muted);font-weight:500;">of ${elapsedDays}</span></div></div>`);
      }
    }
  }
  // Same month, one year earlier — a different comparison from "vs
  // previous period" (which for month scope means last month, not last
  // year), useful for spotting seasonal patterns a month-over-month
  // comparison would miss.
  if(opts.yoyS){
    const relExpenseYoy = opts.yoyS[curr==='USD'?'expenseRelUSD':'expenseRelLBP'];
    boxes.push(`<div class="stat-box"><div class="lbl">Spending vs same month last year</div><div class="val" style="font-size:15px;">${pctChangeHtml(relExpense, relExpenseYoy)}</div></div>`);
  }

  boxes.push(...late);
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
    return `<td class="rpt-share"><div class="rpt-share-cell"><span class="rpt-share-bar"><i style="width:${Math.max(2, Math.min(100, p)).toFixed(1)}%"></i></span><span class="rpt-share-pct">${label}</span></div></td>`;
  };
  const rows = sorted
    .map(c => `<tr><td>${escapeHtml(c)}</td><td style="text-align:right;">${fmtUSD(byCat[c].USD)}</td><td style="text-align:right;">${fmtLBP(byCat[c].LBP)}</td>${showShare ? shareCell(byCat[c].relUSD) : ''}</tr>`)
    .join('');
  return `
    <table class="report-table">
      <thead><tr><th>${title}</th><th style="text-align:right;">USD</th><th style="text-align:right;">LBP</th>${showShare ? '<th class="rpt-share-h">Share</th>' : ''}</tr></thead>
      <tbody>${rows}
        <tr class="total-row"><td>Total</td><td style="text-align:right;">${fmtUSD(totals.USD)}</td><td style="text-align:right;">${fmtLBP(totals.LBP)}</td>${showShare ? '<td class="rpt-share"><div class="rpt-share-cell"><span class="rpt-share-pct" style="margin-left:auto;">100%</span></div></td>' : ''}</tr>
      </tbody>
    </table>
  `;
}

export function categoryBarsHtml(byCat, title, curr='USD'){
  const cats = Object.keys(byCat);
  if(cats.length === 0) return '';
  const valKey = curr === 'USD' ? 'relUSD' : 'relLBP';
  const ranked = cats.map(c => ({c, usd:byCat[c].USD, lbp:byCat[c].LBP, relUSD: byCat[c][valKey] !== undefined ? byCat[c][valKey] : byCat[c].relUSD}))
    .sort((a,b)=> b.relUSD - a.relUSD);
  const max = Math.max(1, ...ranked.map(r=> r.relUSD));
  return `
    <h4 style="font-family:'Fraunces',serif;color:var(--forest);font-size:14px;margin:14px 0 8px;">${title}</h4>
    ${ranked.map(r=>{
      const pct = Math.round((r.relUSD / max) * 100);
      return `
        <div class="cat-bar-row">
          <div class="cbl"><span>${escapeHtml(r.c)}</span><span style="color:var(--muted);font-family:'Space Mono',monospace;font-size:11.5px;">${r.usd?fmtUSD(r.usd):''} ${r.lbp?fmtLBP(r.lbp):''}</span></div>
          <div class="track"><div class="fill" style="width:${pct}%;"></div></div>
        </div>
      `;
    }).join('')}
  `;
}

// Reshapes an accountId-keyed breakdown (from computeStats) into a
// name-keyed object with the same {USD,LBP,relUSD,relLBP} shape as a
// category breakdown, so it can be dropped straight into
// donutChartHtml/categoryTableHtml/categoryBarsHtml without new chart code.
export function byAccountToNamed(byAccount){
  const out = {};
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
