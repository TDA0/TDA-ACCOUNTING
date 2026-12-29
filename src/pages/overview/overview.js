import { MONTH_NAMES, state } from '../../state.js';
import { $, fmtLBP, fmtUSD } from '../../utils/format.js';
import { renderDefaultRateCard } from './default-rate.js';
import { renderConverter } from './converter.js';
import { renderFuelKpis } from './fuel-prices.js';
import { renderGoldPrices } from './gold-price.js';
import { renderCryptoRates } from './crypto-rates.js';
import { computeStats, filterEntries } from '../../domain/statistics.js';
import { showFigure } from '../../components/counting.js';
import { renderFooterStats } from '../../layout/footer.js';
import { renderOverviewActivities } from './activities-card.js';
import { renderRangeChart, renderWeekChart } from './charts.js';
import { renderIncomeSources, renderMonthFacts, renderRecentEntries } from './highlights.js';
import { renderBalanceLine, setupBalanceLine } from './balance-line.js';
import { renderSpending } from './spending-card.js';
import { setupJumpBar } from '../../components/jump-bar.js';
import { totalBalance, unlinkedBalance } from '../../domain/balances.js';
import { renderDashboardBudgets } from './budgets-card.js';
import { renderDailyQuote } from './daily-quote.js';

export function renderOverview(){
  const now = new Date();
  const y = now.getFullYear(), m = now.getMonth();
  const thisMonthList = filterEntries({year:y, month:m});
  const s = computeStats(thisMonthList);
  $('ov-month-title').textContent = MONTH_NAMES[m] + ' ' + y;
  const ovDateEl = $('ov-page-date');
  if(ovDateEl) ovDateEl.textContent = now.toLocaleDateString('en-US', {weekday:'short', month:'short', day:'numeric'});
  showFigure($('ov-net-usd'), fmtUSD(s.netUSD));
  showFigure($('ov-net-lbp'), fmtLBP(s.netLBP));
  renderDailyQuote(now);
  renderDashboardBudgets();
  renderOverviewActivities(y, m);
  renderConverter();
  renderDefaultRateCard();
  renderFuelKpis();
  renderGoldPrices();
  renderCryptoRates();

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

  // Income and expenses side by side, both currencies together, as a share of the larger one.
  const inflow = s.incomeRelUSD + s.salaryRelUSD, larger = Math.max(inflow, s.expenseRelUSD) || 1;
  $('ov-share-in').style.width = `${(inflow / larger * 100).toFixed(1)}%`;
  $('ov-share-out').style.width = `${(s.expenseRelUSD / larger * 100).toFixed(1)}%`;
  renderBalanceLine(now);

  renderRangeChart();
  renderWeekChart(now);
  renderSpending(s.expenseByCat);
  renderIncomeSources(s.incomeByCat);
  renderMonthFacts({
    now, list: thisMonthList, month: s,
    before: computeStats(filterEntries(m === 0 ? {year:y-1, month:11} : {year:y, month:m-1})),
    year: computeStats(filterEntries({year:y})),
  });
  renderRecentEntries(now);
  renderFooterStats();
}

export function setupOverview() {
  setupBalanceLine();
  setupJumpBar($('ov-jump'));
  document.querySelectorAll('#ov-curr-toggle button').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      state.ovCurrency = btn.dataset.c;
      document.querySelectorAll('#ov-curr-toggle button').forEach(b=>b.classList.toggle('on', b===btn));
      renderOverview();
    });
  });
}
