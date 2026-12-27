// The bar charts on the Overview page.
import { computeStats, filterEntries } from '../../domain/statistics.js';
import { renderOverview } from './overview.js';
import { state } from '../../state.js';
import { dayGroup, monthGroup, renderBarChart, weekdayGroup, yearGroup } from '../../components/bar-chart.js';
import { $, fmtLBP, fmtUSD, isoLocal } from '../../utils/format.js';

// ---- configurable "Last N" range chart ----
const UNIT_MAX = { day: 90, month: 36, year: 10 };
const UNIT_LABEL = { day: 'days', month: 'months', year: 'years' };
const IN_AND_OUT = [{ kind: 'inc', name: 'Income + Salary' }, { kind: 'exp', name: 'Expenses' }];
let range = { unit: 'month', count: 6, custom: false };

function applyRange(unit, count, custom = false) {
  count = Math.max(2, Math.min(UNIT_MAX[unit], Math.round(count) || 2));
  range = { unit, count, custom };
  $('ov-chart-count').max = UNIT_MAX[unit];
  $('ov-chart-count').value = count;
  $('ov-chart-unit').value = unit;
  $('ov-range-custom').hidden = !custom;
  document.querySelectorAll('#ov-chart-presets button').forEach((b) => {
    const on = b.dataset.unit ? !custom && b.dataset.unit === unit && Number(b.dataset.count) === count : custom;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on);
  });
  renderOverview();
}

// What came in and what went out, in the chosen currency.
function inAndOut(filter) {
  const s = computeStats(filterEntries(filter)), key = state.ovCurrency;
  return [s['income' + key] + s['salary' + key], s['expense' + key]];
}

function rangeGroups(unit, count) {
  const now = new Date();
  return Array.from({ length: count }, (_, i) => {
    const back = count - 1 - i;
    if (unit === 'day') {
      const d = new Date(now);
      d.setDate(d.getDate() - back);
      return { ...dayGroup(d), values: inAndOut({ day: isoLocal(d) }) };
    }
    if (unit === 'year') {
      const year = now.getFullYear() - back;
      return { ...yearGroup(year), values: inAndOut({ year }) };
    }
    const d = new Date(now.getFullYear(), now.getMonth() - back, 1);
    return { ...monthGroup(d), values: inAndOut({ year: d.getFullYear(), month: d.getMonth() }) };
  });
}

export function renderRangeChart() {
  $('ov-chart-title').textContent = `Last ${range.count} ${UNIT_LABEL[range.unit]}`;
  renderBarChart($('ov-bars'), { groups: rangeGroups(range.unit, range.count), series: IN_AND_OUT, currency: state.ovCurrency });
}

export function renderWeekChart(now) {
  const groups = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - 6 + i);
    return { ...weekdayGroup(d), values: inAndOut({ day: isoLocal(d) }) };
  });
  renderBarChart($('ov-week-bars'), { groups, series: IN_AND_OUT, currency: state.ovCurrency, everySub: true });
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
  document.querySelectorAll('#ov-chart-presets button').forEach((btn) => {
    btn.addEventListener('click', () => (btn.dataset.unit
      ? applyRange(btn.dataset.unit, Number(btn.dataset.count))
      : applyRange(range.unit, range.count, true)));
  });
  for (const id of ['ov-chart-count', 'ov-chart-unit']) {
    $(id).addEventListener('change', () => applyRange($('ov-chart-unit').value, Number($('ov-chart-count').value), true));
  }
}
