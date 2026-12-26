// The bar charts on the Overview page.
import { computeStats, filterEntries } from '../../domain/statistics.js';
import { renderOverview } from './overview.js';
import { MONTH_NAMES, state } from '../../state.js';
import { $, fmtLBP, fmtUSD, isoLocal } from '../../utils/format.js';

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

export function renderRangeChart(){
  const key = state.ovCurrency;
  const rangePoints = buildOverviewRangePoints(ovChartUnit, ovChartCount);
  $('ov-chart-title').textContent = `Last ${ovChartCount} ${OV_UNIT_LABEL[ovChartUnit]}`;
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
}

export function renderWeekChart(now){
  const key = state.ovCurrency;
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
}

// This month's income against expenses, one pair of bars per currency in use.
export function renderIncomeExpenseBars(s){
  const wrap = $('ov-vs-bars');
  const incUSD = s.incomeUSD + s.salaryUSD, expUSD = s.expenseUSD;
  const incLBP = s.incomeLBP + s.salaryLBP, expLBP = s.expenseLBP;
  const rows = [];
  if(incUSD || expUSD){
    const max = Math.max(incUSD, expUSD, 1);
    rows.push(`
      <div class="vs-bar-wrap">
        <div class="cbl"><span>USD</span><span class="cbl-amount">${fmtUSD(incUSD)} in / ${fmtUSD(expUSD)} out</span></div>
        <div class="vs-track"><div class="vs-fill inc" style="width:${Math.round((incUSD/max)*100)}%;"></div></div>
        <div class="vs-track"><div class="vs-fill exp" style="width:${Math.round((expUSD/max)*100)}%;"></div></div>
      </div>
    `);
  }
  if(incLBP || expLBP){
    const max = Math.max(incLBP, expLBP, 1);
    rows.push(`
      <div class="vs-bar-wrap">
        <div class="cbl"><span>LBP</span><span class="cbl-amount">${fmtLBP(incLBP)} in / ${fmtLBP(expLBP)} out</span></div>
        <div class="vs-track"><div class="vs-fill inc" style="width:${Math.round((incLBP/max)*100)}%;"></div></div>
        <div class="vs-track"><div class="vs-fill exp" style="width:${Math.round((expLBP/max)*100)}%;"></div></div>
      </div>
    `);
  }
  wrap.innerHTML = rows.length ? rows.join('') + '<div class="legend"><span><i class="in"></i>Income + Salary</span><span><i class="out"></i>Expenses</span></div>'
    : '<div class="empty">No entries yet this month.</div>';
}

export function setupOverviewCharts() {
  document.querySelectorAll('#ov-chart-presets button').forEach(btn=>{
    btn.addEventListener('click', ()=> ovApplyRange(btn.dataset.unit, Number(btn.dataset.count)));
  });
  $('ov-chart-count').addEventListener('change', ()=> ovApplyRange($('ov-chart-unit').value, Number($('ov-chart-count').value)));
  $('ov-chart-unit').addEventListener('change', ()=> ovApplyRange($('ov-chart-unit').value, Number($('ov-chart-count').value)));
}
