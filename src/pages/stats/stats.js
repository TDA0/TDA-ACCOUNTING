import { MONTH_NAMES } from '../../state.js';
import { $, CURRENCIES, fmtByCurrency, fmtLBP, fmtUSD, isoLocal, todayISO } from '../../utils/format.js';
import { computeStats, filterEntries, statBoxesHtml } from '../../domain/statistics.js';
import { byAccountToNamed, categoryBarsHtml, categoryTableHtml, changesHtml, eachCurrencyHtml, extraInsightsHtml } from './insights.js';
import { dayGroup, monthGroup, renderBarChart, weekGroup, yearGroup } from '../../components/bar-chart.js';
import { donutChartHtml, renderWeekdayBreakdown } from '../../components/charts.js';

// ---------- stats tab ----------
let statsScope = 'day';
let statsTrendGran = 'daily';

export function renderStats(){
  let list, prevList, label, daysInPeriod, periodStart, periodEnd, yoyS = null;
  if(statsScope === 'day'){
    if(!$('stats-day').value) $('stats-day').value = todayISO();
    const day = $('stats-day').value;
    list = filterEntries({day});
    const d = new Date(day+'T00:00:00');
    label = d.toLocaleDateString('en-US', {weekday:'long', year:'numeric', month:'long', day:'numeric'});
    const prevD = new Date(d); prevD.setDate(prevD.getDate()-1);
    prevList = filterEntries({day: isoLocal(prevD)});
    daysInPeriod = 1;
    periodStart = periodEnd = day;
  } else if(statsScope === 'month'){
    if(!$('stats-month').value) $('stats-month').value = todayISO().slice(0,7);
    const [y,m] = $('stats-month').value.split('-').map(Number);
    list = filterEntries({year:y, month:m-1});
    label = MONTH_NAMES[m-1] + ' ' + y;
    const prevM = m-1===0 ? 11 : m-2, prevY = m-1===0 ? y-1 : y;
    prevList = filterEntries({year:prevY, month:prevM});
    daysInPeriod = new Date(y, m, 0).getDate();
    periodStart = `${y}-${String(m).padStart(2,'0')}-01`;
    periodEnd = `${y}-${String(m).padStart(2,'0')}-${String(daysInPeriod).padStart(2,'0')}`;
    yoyS = computeStats(filterEntries({year:y-1, month:m-1}));
  } else if(statsScope === 'range'){
    if(!$('stats-range-start').value){
      const d = new Date(); d.setDate(d.getDate()-6);
      $('stats-range-start').value = isoLocal(d);
    }
    if(!$('stats-range-end').value) $('stats-range-end').value = todayISO();
    let start = $('stats-range-start').value, end = $('stats-range-end').value;
    if(start > end){ const t = start; start = end; end = t; }
    list = filterEntries({start, end});
    const sD = new Date(start+'T00:00:00'), eD = new Date(end+'T00:00:00');
    label = sD.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}) + ' – ' + eD.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
    daysInPeriod = Math.max(1, Math.round((eD-sD)/86400000)+1);
    // Previous period of equal length, immediately preceding the range,
    // used for the "vs previous period" comparisons.
    const prevEnd = new Date(sD); prevEnd.setDate(prevEnd.getDate()-1);
    const prevStart = new Date(prevEnd); prevStart.setDate(prevStart.getDate()-(daysInPeriod-1));
    prevList = filterEntries({start: isoLocal(prevStart), end: isoLocal(prevEnd)});
    periodStart = start; periodEnd = end;
  } else {
    if(!$('stats-year').value) $('stats-year').value = new Date().getFullYear();
    const y = parseInt($('stats-year').value, 10);
    list = filterEntries({year:y});
    label = 'Year ' + y;
    prevList = filterEntries({year:y-1});
    const isLeap = (y%4===0 && y%100!==0) || y%400===0;
    daysInPeriod = isLeap ? 366 : 365;
    periodStart = `${y}-01-01`; periodEnd = `${y}-12-31`;
  }
  const s = computeStats(list);
  const prevS = computeStats(prevList);
  let html = `<h3>${label} &nbsp;<span class="val-note">(${s.count} ${s.count === 1 ? 'entry' : 'entries'})</span></h3>`;
  html += statBoxesHtml(s);
  if(s.count){
    html += extraInsightsHtml(s, prevS, daysInPeriod, list, {periodStart, periodEnd, yoyS});
    const donuts = (byCat, centerLabel, emptyText) => eachCurrencyHtml(curr => donutChartHtml(byCat, {centerLabel, emptyText, curr}));
    html += '<h4>Expenses by category</h4>' + donuts(s.expenseByCat, 'spent', 'No expenses in this period.');
    html += '<h4>Income by category</h4>' + donuts(s.incomeByCat, 'earned', 'No income in this period.');
    if(s.expenseCount) html += '<h4>Expense breakdown</h4>' + eachCurrencyHtml(curr => categoryBarsHtml(s.expenseByCat, curr));
    html += categoryTableHtml(s.expenseByCat, 'Expense category');
    html += categoryTableHtml(s.incomeByCat, 'Income category');
    const expByAcctNamed = byAccountToNamed(s.expenseByAccount);
    if(Object.keys(expByAcctNamed).length){
      html += '<h4>Spending by account</h4>' + donuts(expByAcctNamed, 'spent', 'No expenses in this period.');
      html += categoryTableHtml(expByAcctNamed, 'Account');
    }
    if(statsScope === 'year'){
      const y = parseInt($('stats-year').value, 10);
      html += monthlyBreakdownTableHtml(y);
    }
  } else {
    html += '<div class="empty">No entries for this period yet.</div>';
  }
  $('stats-output').innerHTML = html;
  renderWeekdayBreakdown(list);
  CURRENCIES.forEach(currency => renderTrendChart(list, currency));
  renderMonthOverMonth();
}

function monthlyBreakdownTableHtml(year){
  const rows = MONTH_NAMES.map((name, i) => {
    const ms = computeStats(filterEntries({year, month:i}));
    const inc = ms.incomeUSD + ms.salaryUSD;
    const incLbp = ms.incomeLBP + ms.salaryLBP;
    return `<tr>
      <td>${name.slice(0,3)}</td>
      <td class="num">${fmtUSD(inc)}<br><span class="val-note">${fmtLBP(incLbp)}</span></td>
      <td class="num">${fmtUSD(ms.expenseUSD)}<br><span class="val-note">${fmtLBP(ms.expenseLBP)}</span></td>
      <td class="num">${fmtUSD(ms.transferNetUSD)}<br><span class="val-note">${fmtLBP(ms.transferNetLBP)}</span></td>
      <td class="num strong">${fmtUSD(ms.netUSD)}<br><span class="val-note">${fmtLBP(ms.netLBP)}</span></td>
    </tr>`;
  }).join('');
  return `
    <h4>Month-by-month — ${year}</h4>
    <div class="table-scroll">
    <table class="report-table">
      <thead><tr><th>Month</th><th class="num">Income</th><th class="num">Expenses</th><th class="num">Transfers</th><th class="num">Net</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    </div>
  `;
}

// ---------- spending-over-time trend chart (daily/weekly/monthly/yearly) ----------
// One chart per currency, each with its own scale: LBP amounts run into the
// millions and would flatten the USD bars.
function renderTrendChart(list, currency){
  const spendable = list.filter(e=> e.type !== 'transfer' && (e.currency === 'USD' ? 'USD' : 'LBP') === currency);
  const buckets = {};
  spendable.forEach(e=>{
    const d = new Date(e.date+'T00:00:00');
    let key, group;
    if(statsTrendGran === 'daily'){
      key = e.date;
      group = dayGroup(d);
    } else if(statsTrendGran === 'weekly'){
      const wkStart = new Date(d); wkStart.setDate(wkStart.getDate() - (wkStart.getDay() + 6) % 7); // Monday, as on the calendars
      key = isoLocal(wkStart);
      group = weekGroup(wkStart);
    } else if(statsTrendGran === 'monthly'){
      key = isoLocal(d).slice(0, 7);
      group = monthGroup(d);
    } else {
      key = String(d.getFullYear());
      group = yearGroup(key);
    }
    buckets[key] = buckets[key] || {...group, inc:0, exp:0};
    buckets[key][e.type === 'expense' ? 'exp' : 'inc'] += e.amount; // income + salary
  });
  const groups = Object.keys(buckets).sort().map(k => buckets[k]).map(b => ({...b, values: [b.inc, b.exp, b.inc - b.exp]}));
  renderBarChart($('stats-trend-' + currency.toLowerCase()), {
    groups,
    series: [{kind:'inc', name:'Income'}, {kind:'exp', name:'Expenses'}, {kind:'net', name:'Net'}],
    currency,
  });
}

// ---------- always-on month-over-month comparison ----------
function renderMonthOverMonth(){
  const wrap = $('stats-mom-output');
  if(!wrap) return;
  const now = new Date();
  const y = now.getFullYear(), m = now.getMonth();
  const prevM = m===0 ? 11 : m-1, prevY = m===0 ? y-1 : y;
  const s = computeStats(filterEntries({year:y, month:m}));
  const p = computeStats(filterEntries({year:prevY, month:prevM}));
  const income = (stats, c) => stats['income'+c] + stats['salary'+c];
  const amounts = (figure) => CURRENCIES.map(c => `${fmtByCurrency(figure(s, c), c)}<br><span class="val-note">vs ${fmtByCurrency(figure(p, c), c)} in ${MONTH_NAMES[prevM]}</span>`).join('<br>');
  const expenses = (stats, c) => stats['expense'+c];
  wrap.innerHTML = `
    <div class="stat-grid">
      <div class="stat-box expense">
        <div class="lbl">${MONTH_NAMES[m]} expenses</div>
        <div class="val">${amounts(expenses)}</div>
      </div>
      <div class="stat-box"><div class="lbl">Change in spending</div><div class="val">${changesHtml(c => [expenses(s, c), expenses(p, c)])}</div></div>
      <div class="stat-box income">
        <div class="lbl">${MONTH_NAMES[m]} income</div>
        <div class="val">${amounts(income)}</div>
      </div>
      <div class="stat-box"><div class="lbl">Change in income</div><div class="val">${changesHtml(c => [income(s, c), income(p, c)], true)}</div></div>
    </div>
  `;
}

export function setupStats() {
  document.querySelectorAll('#stats-scope-toggle button').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      statsScope = btn.dataset.scope;
      document.querySelectorAll('#stats-scope-toggle button').forEach(b=>b.classList.toggle('on', b===btn));
      $('stats-day-wrap').style.display = statsScope==='day' ? '' : 'none';
      $('stats-month-wrap').style.display = statsScope==='month' ? '' : 'none';
      $('stats-year-wrap').style.display = statsScope==='year' ? '' : 'none';
      $('stats-range-start-wrap').style.display = statsScope==='range' ? '' : 'none';
      $('stats-range-end-wrap').style.display = statsScope==='range' ? '' : 'none';
      renderStats();
    });
  });
  document.querySelectorAll('#stats-trend-toggle button').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      statsTrendGran = btn.dataset.gran;
      document.querySelectorAll('#stats-trend-toggle button').forEach(b=>b.classList.toggle('on', b===btn));
      renderStats();
    });
  });
  $('stats-day').addEventListener('change', renderStats);
  $('stats-month').addEventListener('change', renderStats);
  $('stats-year').addEventListener('change', renderStats);
  $('stats-range-start').addEventListener('change', renderStats);
  $('stats-range-end').addEventListener('change', renderStats);
}
