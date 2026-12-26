import { state } from '../../state.js';
import { MONTH_NAMES } from '../../state.js';
import { $, fmtLBP, fmtUSD, isoLocal } from '../../utils/format.js';
import { renderDefaultRateCard } from './default-rate.js';
import { renderConverter } from './converter.js';
import { renderFuelKpis } from './fuel-prices.js';
import { relUSD } from './gold-fuel-calculator.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { totalBalance, unlinkedBalance } from '../bills/bills.js';
import { renderDashboardBudgets } from '../budgets/budgets.js';
import { computeStats, filterEntries } from '../../domain/statistics.js';
import { pctChangeHtml } from '../stats/insights.js';
import { donutChartHtml } from '../../components/charts.js';
import { renderFooterStats } from '../../layout/footer.js';
import { renderOverviewActivities } from '../report/activity-report.js';

// ---- configurable "Last N" range chart ----
let ovChartUnit = 'month';
let ovChartCount = 6;
const OV_UNIT_MAX = {day:90, month:36, year:10};
const OV_UNIT_LABEL = {day:'days', month:'months', year:'years'};

function ovApplyRange(unit, count){
  const max = OV_UNIT_MAX[unit];
  count = Math.max(2, Math.min(max, Math.round(count) || 2));
  ovChartUnit = unit;
  ovChartCount = count;
  $('ov-chart-count').max = max;
  $('ov-chart-count').value = count;
  $('ov-chart-unit').value = unit;
  document.querySelectorAll('#ov-chart-presets button').forEach(b=>{
    b.classList.toggle('on', b.dataset.unit === unit && Number(b.dataset.count) === count);
  });
  renderOverview();
}

function buildOverviewRangePoints(unit, count){
  const now = new Date();
  const points = [];
  if(unit === 'day'){
    for(let i=count-1; i>=0; i--){
      const d = new Date(now); d.setDate(d.getDate()-i);
      const iso = isoLocal(d);
      points.push({
        label: d.toLocaleDateString('en-US', count>14 ? {day:'numeric'} : {month:'short', day:'numeric'}),
        title: d.toLocaleDateString('en-US', {weekday:'short', month:'short', day:'numeric'}),
        s: computeStats(filterEntries({day: iso}))
      });
    }
  } else if(unit === 'year'){
    for(let i=count-1; i>=0; i--){
      const yy = now.getFullYear() - i;
      points.push({label:String(yy), title:String(yy), s: computeStats(filterEntries({year: yy}))});
    }
  } else {
    for(let i=count-1; i>=0; i--){
      const d = new Date(now.getFullYear(), now.getMonth()-i, 1);
      points.push({
        label: MONTH_NAMES[d.getMonth()].slice(0,3) + (count>12 ? " '"+String(d.getFullYear()).slice(2) : ''),
        title: MONTH_NAMES[d.getMonth()] + ' ' + d.getFullYear(),
        s: computeStats(filterEntries({year: d.getFullYear(), month: d.getMonth()}))
      });
    }
  }
  return points;
}

function currentStreakDays(){
  const datesWithEntries = new Set(state.entries.map(e=>e.date));
  let streak = 0;
  const d = new Date();
  while(true){
    const iso = isoLocal(d);
    if(datesWithEntries.has(iso)){ streak++; d.setDate(d.getDate()-1); } else break;
  }
  return streak;
}

export function renderOverview(){
  const now = new Date();
  const y = now.getFullYear(), m = now.getMonth();
  const thisMonthList = filterEntries({year:y, month:m});
  const s = computeStats(thisMonthList);
  $('ov-month-label').textContent = '📅 ' + MONTH_NAMES[m] + ' ' + y;
  const ovDateEl = $('ov-page-date');
  if(ovDateEl) ovDateEl.textContent = now.toLocaleDateString(undefined, {weekday:'short', month:'short', day:'numeric'});
  $('ov-net-usd').textContent = fmtUSD(s.netUSD);
  $('ov-net-lbp').textContent = fmtLBP(s.netLBP) + ' net this month';
  renderDashboardBudgets();
  renderOverviewActivities(y, m);
  renderConverter();
  renderDefaultRateCard();
  renderFuelKpis();

  // ---- top KPI row: balance, this month's income, this month's expenses ----
  const total = totalBalance(state.entries);
  $('ov-kpi-balance-usd').textContent = fmtUSD(total.usd);
  $('ov-kpi-balance-lbp').textContent = fmtLBP(total.lbp);
  const unlinked = unlinkedBalance();
  const unlinkedParts = [];
  if(Math.abs(unlinked.usd) >= 0.005) unlinkedParts.push(fmtUSD(unlinked.usd));
  if(Math.abs(unlinked.lbp) >= 0.005) unlinkedParts.push(fmtLBP(unlinked.lbp));
  $('ov-kpi-balance-unlinked').textContent = 'Includes ' + unlinkedParts.join(' and ') + ' not in any account';
  $('ov-kpi-balance-unlinked').style.display = (state.accounts.length && unlinkedParts.length) ? '' : 'none';
  $('ov-kpi-income').innerHTML = `${fmtUSD(s.incomeUSD + s.salaryUSD)}<br>${fmtLBP(s.incomeLBP + s.salaryLBP)}`;
  $('ov-kpi-expense').innerHTML = `${fmtUSD(s.expenseUSD)}<br>${fmtLBP(s.expenseLBP)}`;

  // ---- income vs expenses (this month), one bar per currency actually in use ----
  (function renderVsBars(){
    const wrap = $('ov-vs-bars');
    const incUSD = s.incomeUSD + s.salaryUSD, expUSD = s.expenseUSD;
    const incLBP = s.incomeLBP + s.salaryLBP, expLBP = s.expenseLBP;
    const rows = [];
    if(incUSD || expUSD){
      const max = Math.max(incUSD, expUSD, 1);
      rows.push(`
        <div class="vs-bar-wrap">
          <div class="cbl" style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:4px;"><span>USD</span><span style="color:var(--muted);font-family:'Space Mono',monospace;">${fmtUSD(incUSD)} in / ${fmtUSD(expUSD)} out</span></div>
          <div class="vs-track"><div class="vs-fill inc" style="width:${Math.round((incUSD/max)*100)}%;"></div></div>
          <div class="vs-track" style="margin-top:3px;"><div class="vs-fill exp" style="width:${Math.round((expUSD/max)*100)}%;"></div></div>
        </div>
      `);
    }
    if(incLBP || expLBP){
      const max = Math.max(incLBP, expLBP, 1);
      rows.push(`
        <div class="vs-bar-wrap">
          <div class="cbl" style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:4px;"><span>LBP</span><span style="color:var(--muted);font-family:'Space Mono',monospace;">${fmtLBP(incLBP)} in / ${fmtLBP(expLBP)} out</span></div>
          <div class="vs-track"><div class="vs-fill inc" style="width:${Math.round((incLBP/max)*100)}%;"></div></div>
          <div class="vs-track" style="margin-top:3px;"><div class="vs-fill exp" style="width:${Math.round((expLBP/max)*100)}%;"></div></div>
        </div>
      `);
    }
    wrap.innerHTML = rows.length ? rows.join('<div style="height:14px;"></div>') + '<div class="legend" style="margin-top:6px;"><span><i style="background:var(--green-ok);"></i>Income + Salary</span><span><i style="background:var(--brick);"></i>Expenses</span></div>'
      : '<div class="empty">No entries yet this month.</div>';
  })();

  const prevM = m===0 ? 11 : m-1, prevY = m===0 ? y-1 : y;
  const prevMonthList = filterEntries({year:prevY, month:prevM});
  const prevS = computeStats(prevMonthList);
  const relExpense = s.expenseRelUSD;
  const relExpensePrev = prevS.expenseRelUSD;
  const sevenAgo = new Date(now); sevenAgo.setDate(sevenAgo.getDate()-6);
  const sevenAgoISO = isoLocal(sevenAgo);
  const nowISO = isoLocal(now);
  const weekList = state.entries.filter(e => e.date >= sevenAgoISO && e.date <= nowISO);
  const weekS = computeStats(weekList);
  const daysElapsed = now.getDate();
  const daysInMonth = new Date(y, m+1, 0).getDate();
  const projected = daysElapsed > 0 ? (relExpense / daysElapsed) * daysInMonth : 0;
  const todayList = filterEntries({day: nowISO});
  const todayS = computeStats(todayList);
  const yearList = filterEntries({year:y});
  const yearS = computeStats(yearList);
  const avgDailySpend = daysElapsed > 0 ? relExpense / daysElapsed : 0;

  $('ov-insights').innerHTML = `
    <div class="stat-box expense"><div class="lbl">Spent today</div><div class="val">${fmtUSD(todayS.expenseUSD)}<br>${fmtLBP(todayS.expenseLBP)}</div></div>
    <div class="stat-box expense"><div class="lbl">Last 7 days</div><div class="val">≈ ${fmtUSD(weekS.expenseRelUSD)}</div></div>
    <div class="stat-box"><div class="lbl">Spend vs last month</div><div class="val" style="font-size:15px;">${pctChangeHtml(relExpense, relExpensePrev)}</div></div>
    <div class="stat-box"><div class="lbl">Savings rate (this month)</div><div class="val">${s.savingsRatePct === null ? '—' : s.savingsRatePct + '%'}</div></div>
    <div class="stat-box expense"><div class="lbl">Projected month-end spend</div><div class="val">≈ ${fmtUSD(projected)}</div></div>
    <div class="stat-box expense"><div class="lbl">Avg daily spend (this month)</div><div class="val">≈ ${fmtUSD(avgDailySpend)}</div></div>
    <div class="stat-box"><div class="lbl">${y} net so far</div><div class="val">${fmtUSD(yearS.netUSD)}<br>${fmtLBP(yearS.netLBP)}</div></div>
  `;

  const key = state.ovCurrency;
  const rangePoints = buildOverviewRangePoints(ovChartUnit, ovChartCount);
  $('ov-chart-title').textContent = `📊 Last ${ovChartCount} ${OV_UNIT_LABEL[ovChartUnit]}`;
  const maxVal = Math.max(1, ...rangePoints.map(x => Math.max(x.s['income'+key]+x.s['salary'+key], x.s['expense'+key])));
  const barsEl = $('ov-bars');
  barsEl.classList.toggle('chart-scroll', rangePoints.length > 14);
  barsEl.innerHTML = rangePoints.map(x=>{
    const inc = x.s['income'+key] + x.s['salary'+key];
    const exp = x.s['expense'+key];
    const incH = Math.max(2, Math.round((inc/maxVal)*120));
    const expH = Math.max(2, Math.round((exp/maxVal)*120));
    return `
      <div class="bar-col">
        <div class="bar-pair">
          <div class="bar inc" style="height:${incH}px;" title="${x.title} — Income ${key==='USD'?fmtUSD(inc):fmtLBP(inc)}"></div>
          <div class="bar exp" style="height:${expH}px;" title="${x.title} — Expense ${key==='USD'?fmtUSD(exp):fmtLBP(exp)}"></div>
        </div>
        <div class="bl">${x.label}</div>
      </div>
    `;
  }).join('');

  // ---- this week (daily) ----
  const weekDays = [];
  for(let i=6;i>=0;i--){ const d = new Date(now); d.setDate(d.getDate()-i); weekDays.push(isoLocal(d)); }
  const weekDayStats = weekDays.map(iso => ({iso, s: computeStats(filterEntries({day: iso}))}));
  const wkMax = Math.max(1, ...weekDayStats.map(x => Math.max(x.s['income'+key]+x.s['salary'+key], x.s['expense'+key])));
  $('ov-week-bars').innerHTML = weekDayStats.map(x=>{
    const inc = x.s['income'+key] + x.s['salary'+key];
    const exp = x.s['expense'+key];
    const incH = Math.max(2, Math.round((inc/wkMax)*54));
    const expH = Math.max(2, Math.round((exp/wkMax)*54));
    const wd = new Date(x.iso+'T00:00:00').toLocaleDateString('en-US',{weekday:'short'});
    return `
      <div class="bar-col">
        <div class="bar-pair">
          <div class="bar inc" style="height:${incH}px;" title="Income ${key==='USD'?fmtUSD(inc):fmtLBP(inc)}"></div>
          <div class="bar exp" style="height:${expH}px;" title="Expense ${key==='USD'?fmtUSD(exp):fmtLBP(exp)}"></div>
        </div>
        <div class="bl">${wd}</div>
      </div>
    `;
  }).join('');

  $('ov-donut').innerHTML = donutChartHtml(s.expenseByCat, {centerLabel:'spent', emptyText:'No expenses this month yet.'});

  const cats = Object.keys(s.expenseByCat);
  if(cats.length === 0){
    $('ov-top-cats').innerHTML = '<div class="empty">No expenses this month yet.</div>';
  } else {
    const ranked = cats.map(c => ({c, usd:s.expenseByCat[c].USD, lbp:s.expenseByCat[c].LBP, relUSD:s.expenseByCat[c].relUSD}))
      .sort((a,b)=> b.relUSD - a.relUSD)
      .slice(0, 10);
    const max = Math.max(1, ...ranked.map(r=> r.relUSD));
    $('ov-top-cats').innerHTML = ranked.map(r=>{
      const pct = Math.round((r.relUSD / max) * 100);
      return `
        <div class="cat-bar-row">
          <div class="cbl"><span>${escapeHtml(r.c)}</span><span style="color:var(--muted);font-family:'Space Mono',monospace;font-size:11.5px;">${r.usd?fmtUSD(r.usd):''} ${r.lbp?fmtLBP(r.lbp):''}</span></div>
          <div class="track"><div class="fill" style="width:${pct}%;"></div></div>
        </div>
      `;
    }).join('');
  }

  // ---- top income sources ----
  const incCats = Object.keys(s.incomeByCat);
  if(incCats.length === 0){
    $('ov-top-income').innerHTML = '<div class="empty">No income logged this month yet.</div>';
  } else {
    const rankedInc = incCats.map(c => ({c, usd:s.incomeByCat[c].USD, lbp:s.incomeByCat[c].LBP, relUSD:s.incomeByCat[c].relUSD}))
      .sort((a,b)=> b.relUSD - a.relUSD)
      .slice(0, 10);
    const maxInc = Math.max(1, ...rankedInc.map(r=> r.relUSD));
    $('ov-top-income').innerHTML = rankedInc.map(r=>{
      const pct = Math.round((r.relUSD / maxInc) * 100);
      return `
        <div class="cat-bar-row">
          <div class="cbl"><span>${escapeHtml(r.c)}</span><span style="color:var(--muted);font-family:'Space Mono',monospace;font-size:11.5px;">${r.usd?fmtUSD(r.usd):''} ${r.lbp?fmtLBP(r.lbp):''}</span></div>
          <div class="track"><div class="fill" style="width:${pct}%;background:var(--green-ok);"></div></div>
        </div>
      `;
    }).join('');
  }

  // ---- notable days this month ----
  const dayTotals = {};
  thisMonthList.forEach(e=>{
    dayTotals[e.date] = dayTotals[e.date] || {exp:0, inc:0};
    const rel = relUSD(e);
    if(e.type==='expense') dayTotals[e.date].exp += rel;
    else if(e.type==='income' || e.type==='salary') dayTotals[e.date].inc += rel;
  });
  const dayKeys = Object.keys(dayTotals);
  let worstDay = null, bestIncDay = null;
  dayKeys.forEach(k=>{
    if(!worstDay || dayTotals[k].exp > dayTotals[worstDay].exp) worstDay = k;
    if(!bestIncDay || dayTotals[k].inc > dayTotals[bestIncDay].inc) bestIncDay = k;
  });
  const fmtDay = (iso) => iso ? new Date(iso+'T00:00:00').toLocaleDateString('en-US',{month:'short', day:'numeric'}) : '—';
  $('ov-notable-days').innerHTML = `
    <div class="stat-box expense"><div class="lbl">Highest spending day</div><div class="val">${worstDay ? fmtDay(worstDay) + '<br><span style="font-size:11.5px;color:var(--muted);font-weight:500;">≈ '+fmtUSD(dayTotals[worstDay].exp)+'</span>' : '—'}</div></div>
    <div class="stat-box income"><div class="lbl">Highest income day</div><div class="val">${bestIncDay && dayTotals[bestIncDay].inc > 0 ? fmtDay(bestIncDay) + '<br><span style="font-size:11.5px;color:var(--muted);font-weight:500;">≈ '+fmtUSD(dayTotals[bestIncDay].inc)+'</span>' : '—'}</div></div>
  `;

  // ---- momentum ----
  const streak = currentStreakDays();
  const spendingDays = new Set(thisMonthList.filter(e=>e.type==='expense').map(e=>e.date)).size;
  const bigExpHtml = s.biggestExpense
    ? `${s.biggestExpense.currency === 'USD' ? fmtUSD(s.biggestExpense.amount) : fmtLBP(s.biggestExpense.amount)}<br><span style="font-size:11.5px;color:var(--muted);font-weight:500;">${escapeHtml(s.biggestExpense.category)}</span>`
    : '—';
  const bigIncHtml = s.biggestIncome
    ? `${s.biggestIncome.currency === 'USD' ? fmtUSD(s.biggestIncome.amount) : fmtLBP(s.biggestIncome.amount)}<br><span style="font-size:11.5px;color:var(--muted);font-weight:500;">${escapeHtml(s.biggestIncome.category)}</span>`
    : '—';
  $('ov-momentum').innerHTML = `
    <div class="stat-box"><div class="lbl">Logging streak</div><div class="val">${streak} day${streak===1?'':'s'} 🔥</div></div>
    <div class="stat-box"><div class="lbl">Days with spending</div><div class="val">${spendingDays} / ${daysInMonth}</div></div>
    <div class="stat-box expense"><div class="lbl">Biggest expense</div><div class="val">${bigExpHtml}</div></div>
    <div class="stat-box income"><div class="lbl">Biggest income</div><div class="val">${bigIncHtml}</div></div>
  `;

  const recent = state.entries.slice().sort((a,b)=> b.date.localeCompare(a.date) || b.id.localeCompare(a.id)).slice(0,6);
  if(recent.length === 0){
    $('ov-recent').innerHTML = '<div class="empty">Nothing logged yet.</div>';
  } else {
    $('ov-recent').innerHTML = recent.map(e=>`
      <div class="ledger-row">
        <div class="lr-date">${escapeHtml(e.date)}</div>
        <span class="lr-tag ${escapeHtml(e.type)}">${escapeHtml(e.type)}</span>
        <div class="lr-cat"><div class="t">${escapeHtml(e.category)}</div></div>
        <div class="lr-amt ${escapeHtml(e.type)}">${e.currency === 'USD' ? fmtUSD(e.amount) : fmtLBP(e.amount)}</div>
      </div>
    `).join('');
  }
  renderFooterStats();
}

export function setupOverview() {
  // ---------- overview ----------
  document.querySelectorAll('#ov-curr-toggle button').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      state.ovCurrency = btn.dataset.c;
      document.querySelectorAll('#ov-curr-toggle button').forEach(b=>b.classList.toggle('on', b===btn));
      renderOverview();
    });
  });

  document.querySelectorAll('#ov-chart-presets button').forEach(btn=>{
    btn.addEventListener('click', ()=> ovApplyRange(btn.dataset.unit, Number(btn.dataset.count)));
  });
  $('ov-chart-count').addEventListener('change', ()=> ovApplyRange($('ov-chart-unit').value, Number($('ov-chart-count').value)));
  $('ov-chart-unit').addEventListener('change', ()=> ovApplyRange($('ov-chart-unit').value, Number($('ov-chart-count').value)));
}
