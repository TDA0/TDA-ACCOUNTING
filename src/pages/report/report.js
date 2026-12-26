import { state } from '../../state.js';
import { BILL_FREQ_LABEL, MONTH_NAMES } from '../../state.js';
import { $, fmtLBP, fmtUSD, todayISO } from '../../utils/format.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { billReportRow, billsActiveAsOf, dailyBillReportStats, monthKeyFor } from '../bills/bills.js';
import { computeStats, filterEntries } from '../../domain/statistics.js';
import { categoryTableHtml } from '../stats/insights.js';
import { activityReportHtml, activityYearReportHtml } from './activity-report.js';
import {
  ALL_TIME, balanceTableHtml, comparisonTableHtml, coverHtml, daysAxis, highlightsHtml, monthPeriod, monthsAxis, periodBalance,
  statementHtml, transactionsHtml, transfersHtml, trendChartHtml, yearPeriod, yearsAxis,
} from './report-parts.js';

// ---------- report tab ----------
let reportType = 'financial'; // 'financial' | 'activity' | 'combined'

const monthGrid = $('rep-month-grid');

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
// The heading used by the bill tables: a part of its own, or inside a month.
const billsTitle = (ownSection, text) => ownSection ? `<h3>${text}</h3>` : `<h5>${text}</h5>`;

function categoriesHtml(s, onlyIfAny){
  return (categoryTableHtml(s.expenseByCat, 'Expense category', {share:true}) || (onlyIfAny ? '' : '<p class="rpt-note">No expenses recorded.</p>'))
    + categoryTableHtml(s.incomeByCat, 'Income category', {share:true});
}
// The first part of every financial report: how the balance moved, the key
// figures, the chart, and the balance per month or year.
function summaryHtml(s, list, bal, axis, periods, periodsTitle){
  return statementHtml(s, bal) + highlightsHtml(s, list) + trendChartHtml(list, axis)
    + balanceTableHtml(periods, periodsTitle) + transfersHtml(s);
}

// Renders the same paid/unpaid bill list shown live in the Bills tab, but
// as of the reported month rather than today — a bill added after that
// month is filtered out entirely rather than showing up as retroactively
// "unpaid". ownSection makes it a titled part of the report; monthSection
// (above) passes false because it is already inside one.
function billsReportSectionHtml(y, mZeroIndexed, ownSection){
  const monthKey = monthKeyFor(y, mZeroIndexed);
  const list = state.bills.filter(b => !b.createdAt || b.createdAt.slice(0,7) <= monthKey);
  if(list.length === 0) return '';
  const rows = list.map(b => billReportRow(b, y, mZeroIndexed)).join('');
  const totals = {USD:{paid:0,unpaid:0}, LBP:{paid:0,unpaid:0}};
  list.forEach(b=>{
    const cur = b.currency === 'LBP' ? 'LBP' : 'USD';
    if(b.frequency === 'daily'){
      const stats = dailyBillReportStats(b, y, mZeroIndexed);
      totals[cur].paid += stats.paidDays * (Number(b.amount) || 0);
      totals[cur].unpaid += (stats.totalDays - stats.paidDays) * (Number(b.amount) || 0);
      return;
    }
    const key = b.frequency === 'yearly' ? String(y) : monthKey;
    const bucket = (b.paidPeriods && b.paidPeriods[key]) ? 'paid' : 'unpaid';
    totals[cur][bucket] += Number(b.amount) || 0;
  });
  const heading = billsTitle(ownSection, 'Bills');
  return `
    <div class="${ownSection ? 'report-section' : ''}">
      ${heading}
      <table class="report-table bill-table">
        <thead><tr><th>Bill</th><th>Category</th><th>Due</th><th class="num">Amount</th><th class="center">Status</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="rpt-note">Unpaid: ${fmtUSD(totals.USD.unpaid)} · ${fmtLBP(totals.LBP.unpaid)} | Paid: ${fmtUSD(totals.USD.paid)} · ${fmtLBP(totals.LBP.paid)}</p>
    </div>
  `;
}

// Year-scope counterpart to billsReportSectionHtml — instead of one
// month's paid/unpaid snapshot, this totals each bill's paid vs unpaid
// periods across the whole reported year (days for a daily bill, months
// for a monthly bill, the single year-period for a yearly bill), so an
// annual report shows the full year's bill activity in one table instead
// of needing 12 separate month sections.
function billsYearSummaryHtml(y, ownSection){
  const list = state.bills.filter(b => !b.createdAt || b.createdAt.slice(0,4) <= String(y));
  if(list.length === 0) return '';
  const rows = list.map(b=>{
    const fmt = b.currency === 'USD' ? fmtUSD : fmtLBP;
    let paidAmt = 0, unpaidAmt = 0, paidCount = 0, totalCount = 0;
    if(b.frequency === 'yearly'){
      totalCount = 1;
      const paid = !!(b.paidPeriods && b.paidPeriods[String(y)]);
      if(paid){ paidAmt += Number(b.amount) || 0; paidCount = 1; } else unpaidAmt += Number(b.amount) || 0;
    } else if(b.frequency === 'daily'){
      for(let m=0;m<12;m++){
        const stats = dailyBillReportStats(b, y, m);
        totalCount += stats.totalDays;
        paidCount += stats.paidDays;
        paidAmt += stats.paidDays * (Number(b.amount) || 0);
        unpaidAmt += (stats.totalDays - stats.paidDays) * (Number(b.amount) || 0);
      }
    } else {
      for(let m=0;m<12;m++){
        const mk = monthKeyFor(y, m);
        if(b.createdAt && b.createdAt.slice(0,7) > mk) continue;
        totalCount++;
        const paid = !!(b.paidPeriods && b.paidPeriods[mk]);
        if(paid){ paidAmt += Number(b.amount) || 0; paidCount++; } else unpaidAmt += Number(b.amount) || 0;
      }
    }
    return `
      <tr>
        <td translate="no">${escapeHtml(b.name)}</td>
        <td data-saved>${escapeHtml(b.category || '—')}</td>
        <td>${BILL_FREQ_LABEL[b.frequency] || 'Monthly'}</td>
        <td class="center">${paidCount}/${totalCount || 0}</td>
        <td class="num">${fmt(paidAmt)}</td>
        <td class="num">${fmt(unpaidAmt)}</td>
      </tr>
    `;
  }).join('');
  const heading = billsTitle(ownSection, 'Bills');
  return `
    <div class="${ownSection ? 'report-section' : ''}">
      ${heading}
      <table class="report-table">
        <thead><tr><th>Bill</th><th>Category</th><th>Frequency</th><th class="center">Paid periods</th><th class="num">Paid</th><th class="num">Unpaid</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}
// All-time report has no single "period" to score bills against, so
// instead of a paid/unpaid tally it shows each bill's current live
// status — the same due date + paid/unpaid-for-its-current-period view
// as the live Bills tab — as of today.
function billsCurrentStatusHtml(ownSection){
  const today = todayISO();
  const list = billsActiveAsOf(today);
  if(list.length === 0) return '';
  const now = new Date();
  const rows = list.map(b => billReportRow(b, now.getFullYear(), now.getMonth())).join('');
  const heading = billsTitle(ownSection, 'Bills (current status)');
  return `
    <div class="${ownSection ? 'report-section' : ''}">
      ${heading}
      <table class="report-table bill-table">
        <thead><tr><th>Bill</th><th>Category</th><th>Due</th><th class="num">Amount</th><th class="center">Status</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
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
      activityReportHtml(y, m-1));
  } else if(scope === 'year'){
    const y = parseInt($('rep-year').value, 10);
    if(!y){ alertInline('Enter a year first.'); return null; }
    lastReportName = reportBaseName(y, null, reportType);
    return documentHtml({ title: 'Annual Calendar &amp; Activity Report', period: `Year ${y}`, genDate, asOfDate: yearPeriod(y).end },
      activityYearReportHtml(y));
  }
  alertInline('Calendar &amp; Activity reports support Single month or Full year scope.');
  return null;
}

export function setupReport() {
  document.querySelectorAll('#rep-type-toggle button').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      reportType = btn.dataset.reptype;
      document.querySelectorAll('#rep-type-toggle button').forEach(b=>b.classList.toggle('on', b===btn));
      // Calendar/Activity content is generated per-month (or per-year); a
      // multi-month or all-time financial-style scope doesn't map onto a
      // single printable calendar, so those two options are hidden for it.
      const multiOpt = $('rep-scope').querySelector('option[value="multi"]');
      const allOpt = $('rep-scope').querySelector('option[value="all"]');
      const hideThem = reportType !== 'financial';
      multiOpt.disabled = hideThem;
      allOpt.disabled = hideThem;
      if(hideThem && (['multi','all'].includes($('rep-scope').value))){
        $('rep-scope').value = 'month';
        $('rep-scope').dispatchEvent(new Event('change'));
      }
    });
  });
  $('rep-orientation').addEventListener('change', ()=>{
    const landscape = $('rep-orientation').value === 'landscape';
    $('print-orientation-style').textContent = landscape
      ? '@page{ size:A4 landscape; margin:14mm 14mm 18mm; }'
      : '@page{ size:A4 portrait; margin:14mm 14mm 18mm; }';
  });

  $('rep-scope').addEventListener('change', ()=>{
    const v = $('rep-scope').value;
    $('rep-month-wrap').style.display = v === 'month' ? '' : 'none';
    $('rep-year-wrap').style.display = v === 'year' ? '' : 'none';
    $('rep-multi-wrap').style.display = v === 'multi' ? '' : 'none';
  });

  // Quick period chips: set scope/month/year in one tap, then reuse the normal change handlers.
  (function(){
    const chips = Array.from(document.querySelectorAll('#rep-quick .rep-chip'));
    const setScope = v => { $('rep-scope').value = v; $('rep-scope').dispatchEvent(new Event('change')); };
    const pad = n => String(n).padStart(2, '0');
    function syncChips(){
      const allOpt = $('rep-scope').querySelector('option[value="all"]');
      chips.forEach(c => { if(c.dataset.quick === 'all') c.disabled = !!(allOpt && allOpt.disabled); });
    }
    chips.forEach(c => c.addEventListener('click', () => {
      if(c.disabled) return;
      const now = new Date(), q = c.dataset.quick;
      if(q === 'this-month'){ setScope('month'); $('rep-month').value = now.getFullYear() + '-' + pad(now.getMonth() + 1); }
      else if(q === 'last-month'){ const d = new Date(now.getFullYear(), now.getMonth() - 1, 1); setScope('month'); $('rep-month').value = d.getFullYear() + '-' + pad(d.getMonth() + 1); }
      else if(q === 'this-year'){ setScope('year'); $('rep-year').value = now.getFullYear(); }
      else if(q === 'all'){ setScope('all'); }
      chips.forEach(x => x.classList.toggle('on', x === c));
    }));
    // Changing the controls by hand clears the highlighted chip; type toggle can disable "All time".
    ['rep-scope','rep-month','rep-year'].forEach(id => $(id).addEventListener('input', () => chips.forEach(x => x.classList.remove('on'))));
    document.querySelectorAll('#rep-type-toggle button').forEach(b => b.addEventListener('click', () => { syncChips(); if(b.dataset.reptype !== 'financial') chips.forEach(x => { if(x.dataset.quick === 'all') x.classList.remove('on'); }); }));
    syncChips();
  })();
  MONTH_NAMES.forEach((name, i)=>{
    const chip = document.createElement('label');
    chip.className = 'month-chip';
    chip.innerHTML = `<input type="checkbox" value="${i}"><span>${name.slice(0,3)}</span>`;
    chip.addEventListener('click', (ev)=>{
      ev.preventDefault();
      const cb = chip.querySelector('input');
      cb.checked = !cb.checked;
      chip.classList.toggle('on', cb.checked);
    });
    monthGrid.appendChild(chip);
  });

  // Live "Report to generate" summary + pressed-state for the type toggle and quick chips.
  (function(){
    const TYPE_LABEL = {financial:'Financial', activity:'Calendar & Activity', combined:'Combined'};
    function update(){
      const box = $('rep-summary'), txt = $('rep-summary-text');
      if(!box || !txt) return;
      const scope = $('rep-scope').value;
      let period, warn = false;
      if(scope === 'month'){
        const v = $('rep-month').value;
        if(v){ const [y,m] = v.split('-').map(Number); period = MONTH_NAMES[m-1] + ' ' + y; }
        else { period = 'Pick a month'; warn = true; }
      } else if(scope === 'year'){
        const y = parseInt($('rep-year').value, 10);
        if(y){ period = 'Full year ' + y; } else { period = 'Enter a year'; warn = true; }
      } else if(scope === 'multi'){
        const y = parseInt($('rep-multi-year').value, 10);
        const n = document.querySelectorAll('#rep-month-grid input:checked').length;
        if(!y){ period = 'Enter a year'; warn = true; }
        else if(!n){ period = 'Select at least one month of ' + y; warn = true; }
        else period = n + (n === 1 ? ' month' : ' months') + ' of ' + y;
      } else { period = 'All time'; }
      const orient = $('rep-orientation').value === 'landscape' ? 'A4 Landscape' : 'A4 Portrait';
      txt.textContent = (TYPE_LABEL[reportType] || 'Financial') + ' report · ' + period + ' · ' + orient;
      box.classList.toggle('warn', warn);
      document.querySelectorAll('#rep-type-toggle button').forEach(b => b.setAttribute('aria-pressed', b.classList.contains('on') ? 'true' : 'false'));
      document.querySelectorAll('#rep-quick .rep-chip').forEach(c => c.setAttribute('aria-pressed', c.classList.contains('on') ? 'true' : 'false'));
    }
    ['rep-scope','rep-month','rep-year','rep-multi-year','rep-orientation'].forEach(id => {
      $(id).addEventListener('input', update); $(id).addEventListener('change', update);
    });
    document.querySelectorAll('#rep-type-toggle button, #rep-quick .rep-chip').forEach(b => b.addEventListener('click', () => setTimeout(update, 0)));
    $('rep-month-grid').addEventListener('click', () => setTimeout(update, 0));
    update();
    // init() fills in today's month/year after load — refresh once more then.
    setTimeout(update, 400);
    window.addEventListener('focus', update);
  })();

  $('btn-generate').addEventListener('click', ()=>{
    const scope = $('rep-scope').value;
    let html;
    const genDate = new Date().toLocaleString('en-US', {year:'numeric', month:'long', day:'numeric', hour:'numeric', minute:'2-digit'});
    $('pdf-preview-wrap').style.display = 'none';

    if(reportType === 'activity'){
      html = generateActivityOnlyReport(scope, genDate);
      if(!html) return;
      $('reportOutput').innerHTML = html;
      tagShortReportTables();
      $('reportOutput').style.display = 'block';
      $('btn-print').style.display = 'inline-flex';
      $('btn-pdf').style.display = 'inline-flex';
      $('reportOutput').scrollIntoView({behavior:'smooth', block:'start'});
      return;
    }

    if(scope === 'month'){
      const val = $('rep-month').value;
      if(!val){ alertInline('Pick a month first.'); return; }
      const [y,m] = val.split('-').map(Number);
      const list = filterEntries({year:y, month:m-1}).sort((a,b)=>a.date.localeCompare(b.date));
      const s = computeStats(list);
      const bal = periodBalance(monthPeriod(y, m-1));
      const lastSix = Array.from({length:6}, (_,i)=>{ const d = new Date(y, m-6+i, 1); return monthPeriod(d.getFullYear(), d.getMonth()); });
      lastReportName = reportBaseName(y, m, reportType);
      html = documentHtml({ title: 'Monthly Financial Report', period: `${MONTH_NAMES[m-1]} ${y}`, count: s.count, genDate, asOfDate: monthPeriod(y, m-1).end, rateLabel: periodRateLabel(s), bal },
        section('Financial summary', (list.length ? '' : '<p class="rpt-note">No entries recorded this month.</p>')
          + summaryHtml(s, list, bal, daysAxis(y, m-1), lastSix, 'Last 6 months'))
        + section('By category', categoriesHtml(s))
        + section('All transactions', transactionsHtml(list, s))
        + billsReportSectionHtml(y, m-1, true)
        + (reportType === 'combined' ? activityReportHtml(y, m-1) : ''));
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
      const bal = periodBalance({label: last.label, start: periods[0].start, end: last.end});
      lastReportName = `accounting-${y}-selected-months`;
      html = documentHtml({ title: 'Multi-Month Financial Report', period: `${checked.map(m=>MONTH_NAMES[m]).join(', ')} — ${y}`, count: overall.count, genDate, asOfDate: last.end, rateLabel: periodRateLabel(overall), bal },
        section('Combined summary', summaryHtml(overall, allList, bal, monthsAxis(y, checked), periods, 'Month by month'))
        + section('Statistics by month', comparisonTableHtml(rows, 'Total'))
        + section('Detail per month', checked.map(m => monthSection(y, m)).join('')),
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
      html = documentHtml({ title: 'Annual Financial Report', period: `Year ${y}`, count: yearStats.count, genDate, asOfDate: yearPeriod(y).end, rateLabel: periodRateLabel(yearStats), bal },
        section('Year summary', summaryHtml(yearStats, list, bal, monthsAxis(y, months), soFar.map(m => monthPeriod(y, m)), 'Month by month'))
        + section('Statistics by month', comparisonTableHtml(rows, 'Year total'))
        + section('By category (full year)', categoriesHtml(yearStats))
        + billsYearSummaryHtml(y, true)
        + (reportType === 'combined' ? activityYearReportHtml(y) : ''));
    } else {
      const allStats = computeStats(state.entries);
      const years = Array.from(new Set(state.entries.map(e=> new Date(e.date+'T00:00:00').getFullYear()))).sort();
      const rows = years.map(y => ({label:String(y), s: computeStats(filterEntries({year:y}))}));
      const bal = periodBalance(ALL_TIME);
      lastReportName = 'accounting-all-time';
      html = documentHtml({ title: 'All-Time Financial Report', period: 'Full history', count: allStats.count, genDate, rateLabel: periodRateLabel(allStats), bal },
        section('Overall summary', summaryHtml(allStats, state.entries, bal, yearsAxis(years), years.map(yearPeriod), 'Year by year'))
        + (years.length ? section('Statistics by year', comparisonTableHtml(rows, 'Grand total')) : '')
        + section('By category (all time)', categoriesHtml(allStats))
        + billsCurrentStatusHtml(true));
    }

    $('reportOutput').innerHTML = html;
    tagShortReportTables();
    $('reportOutput').style.display = 'block';
    $('btn-print').style.display = 'inline-flex';
    $('btn-pdf').style.display = 'inline-flex';
    $('reportOutput').scrollIntoView({behavior:'smooth', block:'start'});
  });

  $('btn-print').addEventListener('click', ()=>{ window.print(); });
  $('btn-print-from-preview').addEventListener('click', ()=>{ window.print(); });
}
