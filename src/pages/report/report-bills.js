// The bills sections of the report.
import { billsActiveAsOf, dailyBillReportStats, monthKeyFor } from '../../domain/bill-periods.js';
import { billReportRow } from '../bills/bills.js';
import { BILL_FREQ_LABEL, state } from '../../state.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { fmtLBP, fmtUSD, todayISO } from '../../utils/format.js';

// The heading used by the bill tables: a part of its own, or inside a month.
const billsTitle = (ownSection, text) => ownSection ? `<h3>${text}</h3>` : `<h5>${text}</h5>`;
// Renders the same paid/unpaid bill list shown live in the Bills tab, but
// as of the reported month rather than today — a bill added after that
// month is filtered out entirely rather than showing up as retroactively
// "unpaid". ownSection makes it a titled part of the report; monthSection
// (above) passes false because it is already inside one.
export function billsReportSectionHtml(y, mZeroIndexed, ownSection){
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
export function billsYearSummaryHtml(y, ownSection){
  const list = state.bills.filter(b => !b.createdAt || b.createdAt.slice(0,4) <= String(y));
  if(list.length === 0) return '';
  const thisMonth = todayISO().slice(0,7);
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
        const paid = !!(b.paidPeriods && b.paidPeriods[mk]);
        if(!paid && mk > thisMonth) continue; // still to come, so not unpaid
        totalCount++;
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
export function billsCurrentStatusHtml(ownSection){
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
