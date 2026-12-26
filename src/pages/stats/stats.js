import { MONTH_NAMES } from '../../state.js';
import { $, fmtLBP, fmtUSD, isoLocal, todayISO } from '../../utils/format.js';
import { relLBP, relUSD } from '../overview/gold-fuel-calculator.js';
import { computeStats, filterEntries, statBoxesHtml } from '../../domain/statistics.js';
import { byAccountToNamed, categoryBarsHtml, categoryTableHtml, extraInsightsHtml, pctChangeHtml } from './insights.js';
import { donutChartHtml, renderWeekdayBreakdown } from '../../components/charts.js';

// ---------- stats tab ----------
let statsScope = 'day';
let statsCurrency = 'USD';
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
  const curr = statsCurrency;
  const s = computeStats(list);
  const prevS = computeStats(prevList);
  let html = `<h3 style="font-family:'Fraunces',serif;color:var(--forest);margin:4px 0 14px;">${label} &nbsp;<span style="font-size:12px;color:var(--muted);font-family:'Space Mono',monospace;">(${s.count} entries)</span></h3>`;
  html += statBoxesHtml(s);
  if(s.count){
    html += extraInsightsHtml(s, prevS, daysInPeriod, list, curr, {periodStart, periodEnd, yoyS});
    html += `
      <h4 style="font-family:'Fraunces',serif;color:var(--forest);font-size:14px;margin:16px 0 8px;">🍩 Where it went</h4>
      <div class="donut-row">
        <div class="donut-col">
          <h4>Expenses by category</h4>
          ${donutChartHtml(s.expenseByCat, {centerLabel:'spent', emptyText:'No expenses in this period.', curr})}
        </div>
        <div class="donut-col">
          <h4>Income by category</h4>
          ${donutChartHtml(s.incomeByCat, {centerLabel:'earned', emptyText:'No income in this period.', curr})}
        </div>
      </div>
    `;
    html += categoryBarsHtml(s.expenseByCat, '📊 Expense breakdown', curr);
    html += categoryTableHtml(s.expenseByCat, 'Expense category');
    html += categoryTableHtml(s.incomeByCat, 'Income category');
    const expByAcctNamed = byAccountToNamed(s.expenseByAccount);
    if(Object.keys(expByAcctNamed).length){
      html += `
        <h4 style="font-family:'Fraunces',serif;color:var(--forest);font-size:14px;margin:16px 0 8px;">🏦 Spending by account</h4>
        <div class="donut-row">
          <div class="donut-col">
            ${donutChartHtml(expByAcctNamed, {centerLabel:'spent', emptyText:'No expenses in this period.', curr})}
          </div>
        </div>
      `;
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
  renderTrendChart(list, curr);
  renderMonthOverMonth(curr);
}

function monthlyBreakdownTableHtml(year){
  const rows = MONTH_NAMES.map((name, i) => {
    const ms = computeStats(filterEntries({year, month:i}));
    const inc = ms.incomeUSD + ms.salaryUSD;
    const incLbp = ms.incomeLBP + ms.salaryLBP;
    return `<tr>
      <td style="white-space:nowrap;">${name.slice(0,3)}</td>
      <td style="text-align:right;">${fmtUSD(inc)}<br><span style="color:var(--muted);font-size:10.5px;">${fmtLBP(incLbp)}</span></td>
      <td style="text-align:right;">${fmtUSD(ms.expenseUSD)}<br><span style="color:var(--muted);font-size:10.5px;">${fmtLBP(ms.expenseLBP)}</span></td>
      <td style="text-align:right;">${fmtUSD(ms.transferNetUSD)}<br><span style="color:var(--muted);font-size:10.5px;">${fmtLBP(ms.transferNetLBP)}</span></td>
      <td style="text-align:right;font-weight:700;">${fmtUSD(ms.netUSD)}<br><span style="color:var(--muted);font-size:10.5px;font-weight:500;">${fmtLBP(ms.netLBP)}</span></td>
    </tr>`;
  }).join('');
  return `
    <h4 style="font-family:'Fraunces',serif;color:var(--forest);font-size:14px;margin:16px 0 8px;">📋 Month-by-month — ${year}</h4>
    <div style="overflow-x:auto;max-width:100%;">
    <table class="report-table">
      <thead><tr><th>Month</th><th style="text-align:right;">Income</th><th style="text-align:right;">Expenses</th><th style="text-align:right;">Transfers</th><th style="text-align:right;">Net</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    </div>
  `;
}

// ---------- spending-over-time trend chart (daily/weekly/monthly/yearly) ----------
function renderTrendChart(list, curr){
  const wrap = $('stats-trend-chart');
  if(!wrap) return;
  const spendable = (list||[]).filter(e=> e.type !== 'transfer');
  if(!spendable.length){
    wrap.innerHTML = '<div class="empty">No entries for this period yet.</div>';
    return;
  }
  const relFn = curr === 'USD' ? relUSD : relLBP;
  const fmt = curr === 'USD' ? fmtUSD : fmtLBP;
  const buckets = {};
  spendable.forEach(e=>{
    const d = new Date(e.date+'T00:00:00');
    let key, label;
    if(statsTrendGran === 'daily'){
      key = e.date;
      label = d.toLocaleDateString('en-US',{month:'short',day:'numeric'});
    } else if(statsTrendGran === 'weekly'){
      const wkStart = new Date(d); wkStart.setDate(wkStart.getDate() - wkStart.getDay());
      key = isoLocal(wkStart);
      label = wkStart.toLocaleDateString('en-US',{month:'short',day:'numeric'});
    } else if(statsTrendGran === 'monthly'){
      key = d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0');
      label = MONTH_NAMES[d.getMonth()].slice(0,3) + " '" + String(d.getFullYear()).slice(2);
    } else {
      key = String(d.getFullYear());
      label = key;
    }
    buckets[key] = buckets[key] || {inc:0, exp:0, label};
    const val = relFn(e);
    if(e.type === 'expense') buckets[key].exp += val;
    else buckets[key].inc += val; // income + salary
  });
  const sorted = Object.keys(buckets).sort().map(k=>buckets[k]);
  const max = Math.max(1, ...sorted.map(b=>Math.max(b.inc, b.exp, Math.abs(b.inc - b.exp))));
  const scrollClass = sorted.length > 14 ? ' chart-scroll' : '';
  wrap.innerHTML = `
    <div class="bars${scrollClass}">
      ${sorted.map(b=>{
        const incH = Math.max(1, (b.inc/max)*100);
        const expH = Math.max(1, (b.exp/max)*100);
        const net = b.inc - b.exp;
        const netH = Math.max(1, (Math.abs(net)/max)*100);
        return `
          <div class="bar-col">
            <div class="bar-pair">
              <div class="bar inc" style="height:${incH}%;" title="Income ${fmt(b.inc)}"></div>
              <div class="bar exp" style="height:${expH}%;" title="Expenses ${fmt(b.exp)}"></div>
              <div class="bar net${net < 0 ? ' neg' : ''}" style="height:${netH}%;" title="Net ${net < 0 ? '−' : ''}${fmt(Math.abs(net))}"></div>
            </div>
            <div class="bl">${b.label}</div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

// ---------- always-on month-over-month comparison ----------
function renderMonthOverMonth(curr){
  const wrap = $('stats-mom-output');
  if(!wrap) return;
  const now = new Date();
  const y = now.getFullYear(), m = now.getMonth();
  const prevM = m===0 ? 11 : m-1, prevY = m===0 ? y-1 : y;
  const s = computeStats(filterEntries({year:y, month:m}));
  const p = computeStats(filterEntries({year:prevY, month:prevM}));
  const fmt = curr === 'USD' ? fmtUSD : fmtLBP;
  const expKey = curr === 'USD' ? 'expenseRelUSD' : 'expenseRelLBP';
  const incKeyBase = curr === 'USD' ? ['incomeRelUSD','salaryRelUSD'] : ['incomeRelLBP','salaryRelLBP'];
  const curExp = s[expKey], prevExp = p[expKey];
  const curInc = s[incKeyBase[0]] + s[incKeyBase[1]];
  const prevInc = p[incKeyBase[0]] + p[incKeyBase[1]];
  wrap.innerHTML = `
    <div class="stat-grid">
      <div class="stat-box expense">
        <div class="lbl">${MONTH_NAMES[m]} expenses</div>
        <div class="val">${fmt(curExp)}<br><span style="font-size:11.5px;color:var(--muted);font-weight:500;">vs ${fmt(prevExp)} in ${MONTH_NAMES[prevM]}</span></div>
      </div>
      <div class="stat-box"><div class="lbl">Change in spending</div><div class="val" style="font-size:16px;">${pctChangeHtml(curExp, prevExp)}</div></div>
      <div class="stat-box income">
        <div class="lbl">${MONTH_NAMES[m]} income</div>
        <div class="val">${fmt(curInc)}<br><span style="font-size:11.5px;color:var(--muted);font-weight:500;">vs ${fmt(prevInc)} in ${MONTH_NAMES[prevM]}</span></div>
      </div>
      <div class="stat-box"><div class="lbl">Change in income</div><div class="val" style="font-size:16px;">${pctChangeHtml(curInc, prevInc, true)}</div></div>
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
  document.querySelectorAll('#stats-curr-toggle button').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      statsCurrency = btn.dataset.c;
      document.querySelectorAll('#stats-curr-toggle button').forEach(b=>b.classList.toggle('on', b===btn));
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
