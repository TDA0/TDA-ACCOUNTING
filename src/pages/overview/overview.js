import { MONTH_NAMES, state } from '../../state.js';
import { $, fmtLBP, fmtUSD, isoLocal } from '../../utils/format.js';
import { renderDefaultRateCard } from './default-rate.js';
import { renderConverter } from './converter.js';
import { renderFuelKpis } from './fuel-prices.js';
import { computeStats, filterEntries } from '../../domain/statistics.js';
import { pctChangeHtml } from '../stats/insights.js';
import { showFigure } from '../../components/motion.js';
import { donutChartHtml } from '../../components/charts.js';
import { renderFooterStats } from '../../layout/footer.js';
import { renderOverviewActivities } from './activities-card.js';
import { renderIncomeExpenseBars, renderRangeChart, renderWeekChart } from './charts.js';
import { renderMomentum, renderNotableDays, renderRecentEntries, renderTopCategories } from './highlights.js';
import { totalBalance, unlinkedBalance } from '../../domain/balances.js';
import { renderDashboardBudgets } from './budgets-card.js';
import { renderDailyQuote } from './daily-quote.js';

export function renderOverview(){
  const now = new Date();
  const y = now.getFullYear(), m = now.getMonth();
  const thisMonthList = filterEntries({year:y, month:m});
  const s = computeStats(thisMonthList);
  $('ov-month-label').textContent = '' + MONTH_NAMES[m] + ' ' + y;
  const ovDateEl = $('ov-page-date');
  if(ovDateEl) ovDateEl.textContent = now.toLocaleDateString('en-US', {weekday:'short', month:'short', day:'numeric'});
  $('ov-net-usd').textContent = fmtUSD(s.netUSD);
  $('ov-net-lbp').textContent = fmtLBP(s.netLBP) + ' net this month';
  renderDailyQuote(now);
  renderDashboardBudgets();
  renderOverviewActivities(y, m);
  renderConverter();
  renderDefaultRateCard();
  renderFuelKpis();

  // ---- top KPI row: balance, this month's income, this month's expenses ----
  const total = totalBalance(state.entries);
  showFigure($('ov-kpi-balance-usd'), fmtUSD(total.usd));
  showFigure($('ov-kpi-balance-lbp'), fmtLBP(total.lbp));
  const unlinked = unlinkedBalance(state.entries);
  const unlinkedParts = [];
  if(Math.abs(unlinked.usd) >= 0.005) unlinkedParts.push(fmtUSD(unlinked.usd));
  if(Math.abs(unlinked.lbp) >= 0.005) unlinkedParts.push(fmtLBP(unlinked.lbp));
  $('ov-kpi-balance-unlinked-text').textContent = unlinkedParts.length ? `Not counted: ${unlinkedParts.join(' and ')} without an account` : '';
  $('ov-kpi-balance-unlinked').style.display = unlinkedParts.length ? '' : 'none';
  showFigure($('ov-kpi-income'), `${fmtUSD(s.incomeUSD + s.salaryUSD)}<br>${fmtLBP(s.incomeLBP + s.salaryLBP)}`);
  showFigure($('ov-kpi-expense'), `${fmtUSD(s.expenseUSD)}<br>${fmtLBP(s.expenseLBP)}`);

  renderIncomeExpenseBars(s);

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
    <div class="stat-box"><div class="lbl">Spend vs last month</div><div class="val">${pctChangeHtml(relExpense, relExpensePrev)}</div></div>
    <div class="stat-box"><div class="lbl">Savings rate (this month)</div><div class="val">${s.savingsRatePct === null ? '—' : s.savingsRatePct + '%'}</div></div>
    <div class="stat-box expense"><div class="lbl">Projected month-end spend</div><div class="val">≈ ${fmtUSD(projected)}</div></div>
    <div class="stat-box expense"><div class="lbl">Avg daily spend (this month)</div><div class="val">≈ ${fmtUSD(avgDailySpend)}</div></div>
    <div class="stat-box"><div class="lbl">${y} net so far</div><div class="val">${fmtUSD(yearS.netUSD)}<br>${fmtLBP(yearS.netLBP)}</div></div>
  `;

  renderRangeChart();
  renderWeekChart(now);

  $('ov-donut').innerHTML = donutChartHtml(s.expenseByCat, {centerLabel:'spent', emptyText:'No expenses this month yet.'});
  renderTopCategories('ov-top-cats', s.expenseByCat, 'No expenses this month yet.');
  renderTopCategories('ov-top-income', s.incomeByCat, 'No income logged this month yet.', ' data-kind="in"');
  renderNotableDays(thisMonthList);
  renderMomentum(s, thisMonthList, daysInMonth);
  renderRecentEntries();
  renderFooterStats();
}

export function setupOverview() {
  document.querySelectorAll('#ov-curr-toggle button').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      state.ovCurrency = btn.dataset.c;
      document.querySelectorAll('#ov-curr-toggle button').forEach(b=>b.classList.toggle('on', b===btn));
      renderOverview();
    });
  });
}
