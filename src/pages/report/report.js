import { play, scrollStyle } from '../../components/motion.js';
import { MONTH_NAMES, state } from '../../state.js';
import { $, todayISO } from '../../utils/format.js';
import { isRealDate } from '../../domain/job-time.js';
import { feesAfterTransfers } from '../../domain/transfer-fee.js';
import { computeStats, filterEntries } from '../../domain/statistics.js';
import { categoryTableHtml } from '../stats/insights.js';
import { activityReportHtml, activityYearReportHtml } from './activity-report.js';
import { ALL_TIME, balanceTableHtml, comparisonTableHtml, coverHtml, daysAxis, highlightsHtml, monthPeriod, monthsAxis, periodBalance, statementHtml, transactionsHtml, transfersHtml, trendChartHtml, yearPeriod, yearsAxis } from './report-parts.js';
import { accountsHtml, birthdaysHtml } from './report-extras.js';
import { billsCurrentStatusHtml, billsReportSectionHtml, billsYearSummaryHtml } from './report-bills.js';
import { monthGrid, reportShown, reportType, setPrintPage } from './report-controls.js';

// ---------- report tab ----------

function monthSection(y, m){
  const s = computeStats(filterEntries({year:y, month:m}));
  return `
    <div class="month-block">
      <h4>${MONTH_NAMES[m]} ${y} <small>(${s.count} ${s.count === 1 ? 'entry' : 'entries'})</small></h4>
      ${statementHtml(s)}
      ${categoriesHtml(s, true)}
      ${billsReportSectionHtml(y, m, false)}
    </div>
  `;
}
// One titled part of the report.
const section = (title, body) => `<div class="report-section"><h3>${title}</h3>${body}</div>`;

function categoriesHtml(s, onlyIfAny){
  return (categoryTableHtml(s.expenseByCat, 'Expense category', {share:true}) || (onlyIfAny ? '' : '<p class="rpt-note">No expenses recorded.</p>'))
    + categoryTableHtml(s.incomeByCat, 'Income category', {share:true});
}
// The first part of every financial report: how the balance moved, the key
// figures, the chart, and the balance per month or year.
function summaryHtml(s, list, bal, axis, periods, periodsTitle){
  return statementHtml(s, bal) + highlightsHtml(s, list) + trendChartHtml(list, axis)
    + balanceTableHtml(periods, periodsTitle) + transfersHtml(s, list);
}

// Turns a stats object's rate range into a display string for report
// headers/footers — a single figure when every entry in the period used
// the same rate, a range when the rate changed during the period (which
// is normal over months/years in Lebanon), and a fallback to today's
// rate only when the period has no rate-bearing entries at all (e.g. an
// empty month, or a period containing only transfers).
function periodRateLabel(s){
  const fmtRate = (r) => Math.round(r).toLocaleString('en-US');
  if(s.rateMin == null){
    return `1 USD = ${fmtRate(state.currentExchangeRate)} LBP (current rate — no rate-bearing entries this period)`;
  }
  if(s.rateMin === s.rateMax){
    return `1 USD = ${fmtRate(s.rateMin)} LBP`;
  }
  return `${fmtRate(s.rateMin)}–${fmtRate(s.rateMax)} LBP per $1 (avg ${fmtRate(s.rateAvg)}) — varied during this period`;
}
function reportFoot(){
  return `<div class="report-footer">Prepared from the entries recorded in TDA Accounting for the period shown. This is a personal record and not an audited financial statement.</div>`;
}
// The whole sheet. The title and a short period are repeated at the top of
// every page of the PDF (see makePdfSheet).
function documentHtml(cover, body, shortPeriod){
  return `
    <div class="report-doc" data-run-title="${cover.title}" data-run-period="${shortPeriod || cover.period}">
      ${coverHtml(cover)}
      ${body}
      ${reportFoot()}
    </div>
  `;
}

function alertInline(msg){
  const out = $('reportOutput');
  out.style.display = 'block';
  out.innerHTML = `<div class="card"><div class="empty">${msg}</div></div>`;
  $('btn-print').style.display = 'none';
  $('btn-pdf').style.display = 'none';
  $('pdf-preview-wrap').style.display = 'none';
  reportShown(false);
}
// Puts the finished report on the page. The sheet arrives as a whole: nothing on
// it moves, because the PDF is a picture of it.
function showReport(html){
  const out = $('reportOutput'), buttons = ['btn-pdf', 'btn-print'].map($);
  out.innerHTML = html;
  tagShortReportTables();
  out.style.display = 'block';
  buttons.filter(b => b.style.display === 'none').forEach((b, i) => {
    b.style.display = 'inline-flex';
    play(b, [{ opacity: 0, scale: 0.9 }, {}], { delay: 80 + i * 60 });
  });
  play(out, [{ opacity: 0, translate: '0 36px' }, {}], { duration: 520 });
  reportShown(true);
  // The buttons stay in sight above the sheet, for what comes next.
  $('rep-actions').scrollIntoView({behavior:scrollStyle(), block:'start'});
}

export let lastReportName = 'accounting-report';

// Download filename convention:
//   single month -> "<month#>-<monabbr><yy>-<type>"  e.g. "7-jun26-combined"
//   full year    -> "<year>-<type>"                  e.g. "2026-combined"
function reportBaseName(y, m, type){ // m: 1-12, or falsy for a full-year name
  if(m){
    const yy = String(y).slice(-2);
    const mon = MONTH_NAMES[m-1].slice(0,3).toLowerCase();
    return `${m}-${mon}${yy}-${type}`;
  }
  return `${y}-${type}`;
}

// A table this short (header + rows + total) is kept on one page; longer
// ones flow across pages with the header row repeated. Used by the CSS
// class below (native print) and by paginateReportClone (PDF export).
export const SHORT_TABLE_ROWS = 16;
function tagShortReportTables(){
  document.querySelectorAll('#reportOutput table.report-table').forEach(t=>{
    t.classList.toggle('keep-together', t.rows.length <= SHORT_TABLE_ROWS);
    t.classList.toggle('wide-table', !!(t.tHead && t.tHead.rows[0] && t.tHead.rows[0].cells.length >= 8));
  });
}

function generateActivityOnlyReport(scope, genDate){
  if(scope === 'month'){
    const val = $('rep-month').value;
    if(!val){ alertInline('Pick a month first.'); return null; }
    const [y,m] = val.split('-').map(Number);
    lastReportName = reportBaseName(y, m, reportType);
    return documentHtml({ title: 'Calendar &amp; Activity Report', period: `${MONTH_NAMES[m-1]} ${y}`, genDate, asOfDate: monthPeriod(y, m-1).end },
      activityReportHtml(y, m-1) + birthdaysHtml([monthPeriod(y, m-1)]));
  } else if(scope === 'year'){
    const y = parseInt($('rep-year').value, 10);
    if(!y){ alertInline('Enter a year first.'); return null; }
    lastReportName = reportBaseName(y, null, reportType);
    return documentHtml({ title: 'Annual Calendar &amp; Activity Report', period: `Year ${y}`, genDate, asOfDate: yearPeriod(y).end },
      activityYearReportHtml(y) + birthdaysHtml([yearPeriod(y)]));
  }
  alertInline('Calendar &amp; Activity reports support Single month or Full year scope.');
  return null;
}

export function setupReport() {
  $('btn-generate').addEventListener('click', ()=>{
    const scope = $('rep-scope').value;
    let html;
    const genDate = new Date().toLocaleString('en-US', {year:'numeric', month:'long', day:'numeric', hour:'numeric', minute:'2-digit'});
    $('pdf-preview-wrap').style.display = 'none';

    if(reportType === 'activity'){
      html = generateActivityOnlyReport(scope, genDate);
      if(!html) return;
      showReport(html);
      return;
    }

    if(scope === 'month'){
      const val = $('rep-month').value;
      if(!val){ alertInline('Pick a month first.'); return; }
      const [y,m] = val.split('-').map(Number);
      const list = feesAfterTransfers(filterEntries({year:y, month:m-1}).sort((a,b)=>a.date.localeCompare(b.date)));
      const s = computeStats(list);
      const bal = periodBalance(monthPeriod(y, m-1));
      const lastSix = Array.from({length:6}, (_,i)=>{ const d = new Date(y, m-6+i, 1); return monthPeriod(d.getFullYear(), d.getMonth()); });
      lastReportName = reportBaseName(y, m, reportType);
      html = documentHtml({ title: reportType === 'combined' ? 'Monthly Financial &amp; Activity Report' : 'Monthly Financial Report', period: `${MONTH_NAMES[m-1]} ${y}`, count: s.count, genDate, asOfDate: monthPeriod(y, m-1).end, rateLabel: periodRateLabel(s), bal },
        section('Financial summary', (list.length ? '' : '<p class="rpt-note">No entries recorded this month.</p>')
          + summaryHtml(s, list, bal, daysAxis(y, m-1), lastSix, 'Last 6 months'))
        + accountsHtml(monthPeriod(y, m-1))
        + section('By category', categoriesHtml(s))
        + section('All transactions', transactionsHtml(list, s))
        + billsReportSectionHtml(y, m-1, true)
        + (reportType === 'combined' ? activityReportHtml(y, m-1) : '')
        + birthdaysHtml([monthPeriod(y, m-1)]));
    } else if(scope === 'multi'){
      const y = parseInt($('rep-multi-year').value, 10);
      const checked = Array.from(monthGrid.querySelectorAll('input:checked')).map(cb=>parseInt(cb.value,10)).sort((a,b)=>a-b);
      if(!y){ alertInline('Enter a year first.'); return; }
      if(checked.length === 0){ alertInline('Select at least one month.'); return; }
      const allList = checked.flatMap(m => filterEntries({year:y, month:m}));
      const overall = computeStats(allList);
      const rows = checked.map(m => ({label: monthPeriod(y, m).label, s: computeStats(filterEntries({year:y, month:m}))}));
      const periods = checked.map(m => monthPeriod(y, m));
      const last = periods[periods.length-1];
      const whole = {label: last.label, start: periods[0].start, end: last.end};
      const bal = periodBalance(whole);
      lastReportName = `accounting-${y}-selected-months`;
      html = documentHtml({ title: 'Multi-Month Financial Report', period: `${checked.map(m=>MONTH_NAMES[m]).join(', ')} — ${y}`, count: overall.count, genDate, asOfDate: last.end, rateLabel: periodRateLabel(overall), bal },
        section('Combined summary', summaryHtml(overall, allList, bal, monthsAxis(y, checked), periods, 'Month by month'))
        + accountsHtml(whole)
        + section('Statistics by month', comparisonTableHtml(rows, 'Total'))
        + section('Detail per month', checked.map(m => monthSection(y, m)).join(''))
        + birthdaysHtml(periods),
        `${checked.length} ${checked.length === 1 ? 'month' : 'months'} of ${y}`);
    } else if(scope === 'year'){
      const y = parseInt($('rep-year').value, 10);
      if(!y){ alertInline('Enter a year first.'); return; }
      const list = filterEntries({year:y});
      const yearStats = computeStats(list);
      const months = Array.from({length:12}, (_,m)=>m);
      const rows = months.map(m => ({label: MONTH_NAMES[m].slice(0,3), s: computeStats(filterEntries({year:y, month:m}))}));
      const now = new Date();
      const soFar = months.slice(0, y === now.getFullYear() ? now.getMonth() + 1 : 12);
      const bal = periodBalance(yearPeriod(y));
      lastReportName = reportBaseName(y, null, reportType);
      html = documentHtml({ title: reportType === 'combined' ? 'Annual Financial &amp; Activity Report' : 'Annual Financial Report', period: `Year ${y}`, count: yearStats.count, genDate, asOfDate: yearPeriod(y).end, rateLabel: periodRateLabel(yearStats), bal },
        section('Year summary', summaryHtml(yearStats, list, bal, monthsAxis(y, months), soFar.map(m => monthPeriod(y, m)), 'Month by month'))
        + accountsHtml(yearPeriod(y))
        + section('Statistics by month', comparisonTableHtml(rows, 'Year total'))
        + section('By category (full year)', categoriesHtml(yearStats))
        + billsYearSummaryHtml(y, true)
        + (reportType === 'combined' ? activityYearReportHtml(y) : '')
        + birthdaysHtml([yearPeriod(y)]));
    } else {
      const allStats = computeStats(state.entries);
      const years = Array.from(new Set(state.entries.map(e=> new Date(e.date+'T00:00:00').getFullYear()))).sort();
      const rows = years.map(y => ({label:String(y), s: computeStats(filterEntries({year:y}))}));
      const bal = periodBalance(ALL_TIME);
      // "All time" has no dates of its own, so birthdays count from the first entry to today.
      const today = todayISO(), first = state.entries.reduce((min, e) => isRealDate(e.date) && e.date < min ? e.date : min, today);
      const recorded = state.entries.length ? [{start: first, end: today}] : [];
      lastReportName = 'accounting-all-time';
      html = documentHtml({ title: 'All-Time Financial Report', period: 'Full history', count: allStats.count, genDate, rateLabel: periodRateLabel(allStats), bal },
        section('Overall summary', summaryHtml(allStats, state.entries, bal, yearsAxis(years), years.map(yearPeriod), 'Year by year'))
        + accountsHtml(ALL_TIME)
        + (years.length ? section('Statistics by year', comparisonTableHtml(rows, 'Grand total')) : '')
        + section('By category (all time)', categoriesHtml(allStats))
        + billsCurrentStatusHtml(true)
        + birthdaysHtml(recorded));
    }

    showReport(html);
  });

  $('btn-print').addEventListener('click', ()=>{ setPrintPage(); window.print(); });
}
