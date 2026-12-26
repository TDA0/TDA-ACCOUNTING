import { state } from '../../state.js';
import { BILL_FREQ_LABEL, MONTH_NAMES, myProfile } from '../../state.js';
import { $, fmtLBP, fmtUSD, todayISO } from '../../utils/format.js';
import { relUSD } from '../overview/gold-fuel-calculator.js';
import { escapeHtml, safeDataUrl } from '../../utils/amount-input.js';
import { billReportRow, billsActiveAsOf, dailyBillReportStats, monthKeyFor, openingBalances, totalBalance } from '../bills/bills.js';
import { jobTitleAsOf } from '../profile/profile-data.js';
import { computeStats, filterEntries } from '../../domain/statistics.js';
import { categoryTableHtml } from '../stats/insights.js';
import { activityReportHtml, activityYearReportHtml } from './activity-report.js';

// ---------- report tab ----------
let reportType = 'financial'; // 'financial' | 'activity' | 'combined'

const monthGrid = $('rep-month-grid');

function monthSection(y, m, idx){
  const list = filterEntries({year:y, month:m}).sort((a,b)=>a.date.localeCompare(b.date));
  const s = computeStats(list);
  return `
    <div class="month-block">
      <h4>${idx !== null ? `<span class="idx">${idx}</span> ` : ''}${MONTH_NAMES[m]} ${y} <span style="font-family:'Space Mono',monospace;font-size:11.5px;color:var(--muted);font-weight:400;">(${s.count} ${s.count === 1 ? 'entry' : 'entries'})</span></h4>
      ${reportSummaryHtml(s, list, 'daily', {compact:true})}
      ${categoryTableHtml(s.expenseByCat, 'Expense category', {share:true})}
      ${categoryTableHtml(s.incomeByCat, 'Income category', {share:true})}
      ${billsReportSectionHtml(y, m, false)}
    </div>
  `;
}
// Renders the same paid/unpaid bill list shown live in the Bills tab, but
// as of the reported month rather than today — a bill added after that
// month is filtered out entirely rather than showing up as retroactively
// "unpaid". withIdx adds the numbered section badge used by the
// single-month report; monthSection (above) passes false since its
// sub-sections aren't numbered.
function billsReportSectionHtml(y, mZeroIndexed, withIdx, idxLabel){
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
  const heading = withIdx ? `<h3><span class="idx">${idxLabel}</span>Bills</h3>` : `<h5 style="font-family:'Fraunces',serif;color:var(--forest);font-size:13px;margin:14px 0 6px;">Bills</h5>`;
  return `
    <div class="${withIdx ? 'report-section' : ''}">
      ${heading}
      <table class="report-table">
        <thead><tr><th>Bill</th><th>Category</th><th>Due</th><th style="text-align:right;">Amount</th><th style="text-align:center;">Status</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p style="font-size:12px;color:var(--muted);margin-top:6px;">Unpaid: ${fmtUSD(totals.USD.unpaid)} · ${fmtLBP(totals.LBP.unpaid)} &nbsp;|&nbsp; Paid: ${fmtUSD(totals.USD.paid)} · ${fmtLBP(totals.LBP.paid)}</p>
    </div>
  `;
}

// Year-scope counterpart to billsReportSectionHtml — instead of one
// month's paid/unpaid snapshot, this totals each bill's paid vs unpaid
// periods across the whole reported year (days for a daily bill, months
// for a monthly bill, the single year-period for a yearly bill), so an
// annual report shows the full year's bill activity in one table instead
// of needing 12 separate month sections.
function billsYearSummaryHtml(y, withIdx, idxLabel){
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
        <td>${escapeHtml(b.name)}</td>
        <td>${escapeHtml(b.category || '—')}</td>
        <td>${BILL_FREQ_LABEL[b.frequency] || 'Monthly'}</td>
        <td style="text-align:center;">${paidCount}/${totalCount || 0}</td>
        <td style="text-align:right;">${fmt(paidAmt)}</td>
        <td style="text-align:right;">${fmt(unpaidAmt)}</td>
      </tr>
    `;
  }).join('');
  const heading = withIdx ? `<h3><span class="idx">${idxLabel}</span>Bills</h3>` : `<h5 style="font-family:'Fraunces',serif;color:var(--forest);font-size:13px;margin:14px 0 6px;">Bills</h5>`;
  return `
    <div class="${withIdx ? 'report-section' : ''}">
      ${heading}
      <table class="report-table">
        <thead><tr><th>Bill</th><th>Category</th><th>Frequency</th><th style="text-align:center;">Paid periods</th><th style="text-align:right;">Paid</th><th style="text-align:right;">Unpaid</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}
// All-time report has no single "period" to score bills against, so
// instead of a paid/unpaid tally it shows each bill's current live
// status — the same due date + paid/unpaid-for-its-current-period view
// as the live Bills tab — as of today.
function billsCurrentStatusHtml(withIdx, idxLabel){
  const today = todayISO();
  const list = billsActiveAsOf(today);
  if(list.length === 0) return '';
  const now = new Date();
  const rows = list.map(b => billReportRow(b, now.getFullYear(), now.getMonth())).join('');
  const heading = withIdx ? `<h3><span class="idx">${idxLabel}</span>Bills (current status)</h3>` : `<h5 style="font-family:'Fraunces',serif;color:var(--forest);font-size:13px;margin:14px 0 6px;">Bills (current status)</h5>`;
  return `
    <div class="${withIdx ? 'report-section' : ''}">
      ${heading}
      <table class="report-table">
        <thead><tr><th>Bill</th><th>Category</th><th>Due</th><th style="text-align:right;">Amount</th><th style="text-align:center;">Status</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

// Report row cells for one ledger entry. Transfers/exchanges show the
// sent amount as negative in its currency and the received amount as
// positive in its currency, so the columns add up to the Net total.
function reportTxCells(e){
  if(e.type !== 'transfer'){
    return {
      typeLabel: escapeHtml(e.type), catHtml: escapeHtml(e.category),
      usd: e.currency==='USD' ? fmtUSD(e.amount) : '',
      lbp: e.currency==='LBP' ? fmtLBP(e.amount) : ''
    };
  }
  const toCur = e.toCurrency || e.currency;
  const toAmt = e.toAmount != null ? e.toAmount : e.amount;
  const nm = (id, fb) => { const a = state.accounts.find(x=>x.id===id); return a ? a.name : fb; };
  const fmtBy = (cur, v) => cur === 'USD' ? fmtUSD(v) : fmtLBP(v);
  const isExchange = toCur !== e.currency;
  const cells = {USD:'', LBP:''};
  if(isExchange){
    cells[e.currency === 'USD' ? 'USD' : 'LBP'] = '−' + fmtBy(e.currency, e.amount);
    cells[toCur === 'USD' ? 'USD' : 'LBP'] = '+' + fmtBy(toCur, toAmt);
  } else {
    // Same-currency transfer: money just moved, net effect is zero.
    cells[e.currency === 'USD' ? 'USD' : 'LBP'] = '<span style="color:var(--muted);">⇄ ' + fmtBy(e.currency, e.amount) + '</span>';
  }
  return {
    typeLabel: isExchange ? 'exchange' : 'transfer',
    catHtml: escapeHtml(nm(e.accountId, e.currency)) + ' <span class="rpt-arr">→</span> ' + escapeHtml(nm(e.toAccountId, toCur)),
    usd: cells.USD, lbp: cells.LBP
  };
}

// Income / Expenses / Net bar chart for reports. gran: 'daily' | 'monthly' | 'yearly'.
// Values are converted to USD with each entry's own frozen rate; transfers
// and exchanges only move value between currencies, so they don't add bars.
function reportTrendChartHtml(list, gran){
  const flow = (list||[]).filter(e=> e.type === 'expense' || e.type === 'income' || e.type === 'salary');
  if(!flow.length) return '';
  const buckets = {};
  flow.forEach(e=>{
    const d = new Date(e.date+'T00:00:00');
    let key, label;
    if(gran === 'daily'){ key = e.date; label = String(d.getDate()); }
    else if(gran === 'monthly'){ key = d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'); label = MONTH_NAMES[d.getMonth()].slice(0,3); }
    else { key = String(d.getFullYear()); label = key; }
    const b = buckets[key] = buckets[key] || {inc:0, exp:0, label};
    if(e.type === 'expense') b.exp += relUSD(e); else b.inc += relUSD(e);
  });
  const rows = Object.keys(buckets).sort().map(k=>buckets[k]);
  const max = Math.max(1, ...rows.map(b=>Math.max(b.inc, b.exp, Math.abs(b.inc - b.exp))));
  const cols = rows.map(b=>{
    const net = b.inc - b.exp;
    const h = v => Math.max(1, (Math.abs(v)/max)*100);
    return `<div class="bar-col"><div class="bar-pair">
      <div class="bar inc" style="height:${h(b.inc)}%;" title="Income ${fmtUSD(b.inc)}"></div>
      <div class="bar exp" style="height:${h(b.exp)}%;" title="Expenses ${fmtUSD(b.exp)}"></div>
      <div class="bar net${net < 0 ? ' neg' : ''}" style="height:${h(net)}%;" title="Net ${net < 0 ? '−' : ''}${fmtUSD(Math.abs(net))}"></div>
    </div><div class="bl">${b.label}</div></div>`;
  }).join('');
  return `
    <div class="rpt-chart" style="break-inside:avoid;page-break-inside:avoid;">
    <h4 class="rpt-sub">Income, expenses &amp; net over time <small>in USD</small></h4>
    <div class="bars report-trend-bars" style="height:150px;border-bottom:1px solid var(--rule);">${cols}</div>
    <div class="legend" style="justify-content:center;flex-wrap:wrap;"><span><i style="background:var(--green-ok);"></i>Income</span><span><i style="background:var(--brick);"></i>Expenses</span><span><i style="background:var(--teal);"></i>Net</span></div>
    <p style="font-size:11px;color:var(--muted);text-align:center;margin:6px 0 0;">Shown in USD, converted at each entry's own rate. Transfers and exchanges are not included in the bars.</p>
    </div>
  `;
}

// "Balance still available" — the same running balance the Profile tab
// shows (every entry, transfers included, per currency) — cut off at a date
// so each report can show where it stood at the start and end of the period
// and at the end of every month in it. Opening balances carry no date, so
// they count from the very start.
const pad2 = n => String(n).padStart(2, '0');
function balanceBefore(startISO){
  return totalBalance(startISO ? state.entries.filter(e => e.date < startISO) : []);
}
function balanceUpTo(endISO){
  return totalBalance(state.entries.filter(e => e.date <= endISO));
}
function monthPeriod(y, m0){
  return {label: MONTH_NAMES[m0].slice(0,3) + ' ' + y, start: `${y}-${pad2(m0+1)}-01`, end: lastDayOfMonthStr(y, m0+1)};
}
function yearPeriod(y){ return {label: String(y), start: `${y}-01-01`, end: lastDayOfYearStr(y)}; }
// strip = the period the headline card covers; rows = the periods listed
// in the table (months, or years for an all-time report).
function reportBalanceHtml(strip, rows, rowsTitle){
  const neg = v => v < 0 ? ' class="rpt-neg"' : '';
  const m = (v, cur) => `<span${neg(v)}>${cur === 'LBP' ? fmtLBP(v) : fmtUSD(v)}</span>`;
  const two = (o) => `${m(o.usd,'USD')}<br>${m(o.lbp,'LBP')}`;
  const delta = (o, c) => ({usd: c.usd - o.usd, lbp: c.lbp - o.lbp});
  const sgn = (v, cur) => (v > 0 ? '+' : (v < 0 ? '-' : '')) + (cur === 'LBP' ? fmtLBP(Math.abs(v)) : fmtUSD(Math.abs(v)));
  const chCell = d => `<span class="${d.usd < 0 ? 'rpt-neg' : (d.usd > 0 ? 'ra-pos' : '')}">${sgn(d.usd,'USD')}</span><br><span class="${d.lbp < 0 ? 'rpt-neg' : (d.lbp > 0 ? 'ra-pos' : '')}">${sgn(d.lbp,'LBP')}</span>`;
  const open = balanceBefore(strip.start), close = balanceUpTo(strip.end), ch = delta(open, close);
  const endLabel = strip.end === '9999-12-31' ? 'today' : strip.label;
  const card = `
    <div class="rpt-bal">
      <div class="rpt-bal-main">
        <div class="k">Balance still available · end of ${endLabel}</div>
        <div class="v${close.usd < 0 ? ' rpt-neg' : ''}">${fmtUSD(close.usd)}</div>
        <div class="v2${close.lbp < 0 ? ' rpt-neg' : ''}">${fmtLBP(close.lbp)}</div>
      </div>
      <div class="rpt-bal-side">
        <div><span>Start of period</span><b>${two(open)}</b></div>
        <div><span>Change</span><b>${chCell(ch)}</b></div>
      </div>
    </div>`;
  const pack = (tbl) => ({card, table: tbl, open, close, ch, endLabel, toString(){ return card + tbl; }});
  if(!rows || !rows.length) return pack('');
  // Skip the empty stretch before the first entry ever recorded.
  const base = openingBalances();
  const flat = b => b.usd === base.usd && b.lbp === base.lbp;
  let startAt = 0;
  while(startAt < rows.length - 1 && flat(balanceBefore(rows[startAt].start)) && flat(balanceUpTo(rows[startAt].end))) startAt++;
  rows = rows.slice(startAt);
  const body = rows.map(r => {
    const o = balanceBefore(r.start), c = balanceUpTo(r.end);
    return `<tr>
      <td data-l="" class="ra-name">${r.label}</td>
      <td data-l="Opening" style="text-align:right;">${two(o)}</td>
      <td data-l="Change" style="text-align:right;">${chCell(delta(o, c))}</td>
      <td data-l="Closing" class="ra-close" style="text-align:right;">${two(c)}</td>
    </tr>`;
  }).join('');
  return pack(`
    <h4 class="rpt-sub">${rowsTitle} <small>balance still available at the start and end of each</small></h4>
    <table class="report-table keep-together rpt-acct-table rpt-bal-table">
      <thead><tr><th>Period</th><th style="text-align:right;">Opening</th><th style="text-align:right;">Change</th><th style="text-align:right;">Closing</th></tr></thead>
      <tbody>${body}</tbody>
    </table>`);
}

// Headline summary used at the top of every report: the Net position first,
// then the key figures, then (only when there are any) transfers/exchanges,
// then the income/expenses/net chart. opts.compact gives a one-row version
// for the per-month blocks inside multi-month reports.
// Short plain-language takeaways shown under the summary tiles.
function reportInsightsHtml(s, list){
  if(!s || !s.count) return '';
  const items = [];
  const activeDays = new Set((list || []).map(e=>e.date)).size;
  items.push(`${s.count} transaction${s.count === 1 ? '' : 's'} recorded${activeDays ? ' across ' + activeDays + ' active day' + (activeDays === 1 ? '' : 's') : ''}.`);
  if(s.savingsRatePct !== null && s.savingsRatePct !== undefined){
    items.push(s.savingsRatePct < 0
      ? `Spending exceeded income &amp; salary this period (savings rate ${s.savingsRatePct}%).`
      : `Savings rate of ${s.savingsRatePct}% of income &amp; salary.`);
  }
  const top = Object.entries(s.expenseByCat || {}).sort((x,y)=> y[1].relUSD - x[1].relUSD)[0];
  if(top && top[1].relUSD > 0){
    const pct = s.expenseRelUSD > 0 ? ' — ' + Math.round(top[1].relUSD / s.expenseRelUSD * 100) + '% of spending' : '';
    items.push(`Largest spending category: <b>${escapeHtml(top[0])}</b> (≈ ${fmtUSD(top[1].relUSD)}${pct}).`);
  }
  return `<div class="rpt-insights"><h4>Key takeaways</h4><ul>${items.map(t=>`<li>${t}</li>`).join('')}</ul></div>`;
}
function reportSummaryHtml(s, list, gran, opts){
  opts = opts || {};
  const negCls = v => v < 0 ? ' rpt-neg' : '';
  const money = (usd, lbp) => `<span class="${negCls(usd).trim()}">${fmtUSD(usd)}</span><br><span class="${negCls(lbp).trim()}">${fmtLBP(lbp)}</span>`;
  const inUSD = s.incomeUSD + s.salaryUSD, inLBP = s.incomeLBP + s.salaryLBP;
  if(opts.compact){
    return `
      <div class="rpt-kpis five">
        <div class="rpt-kpi inc"><div class="k">Income &amp; salary</div><div class="v">${fmtUSD(inUSD)}<br>${fmtLBP(inLBP)}</div></div>
        <div class="rpt-kpi exp"><div class="k">Expenses</div><div class="v">${fmtUSD(s.expenseUSD)}<br>${fmtLBP(s.expenseLBP)}</div></div>
        <div class="rpt-kpi net"><div class="k">Net · no transfers</div><div class="v">${money(s.opNetUSD, s.opNetLBP)}</div></div>
        <div class="rpt-kpi trf"><div class="k">Transfers (net)</div><div class="v">${fmtUSD(s.transferNetUSD)}<br>${fmtLBP(s.transferNetLBP)}</div></div>
        <div class="rpt-kpi net"><div class="k">Net · with transfers</div><div class="v">${money(s.netUSD, s.netLBP)}</div></div>
      </div>`;
  }
  const exchanges = s.exchangeCount, plain = s.transferCount - s.exchangeCount;
  const detail = [];
  if(s.savingsRatePct !== null) detail.push(`Spent ${Math.max(0, 100 - s.savingsRatePct)}% of income`);
  if(s.expenseCount) detail.push(`Average expense ≈ ${fmtUSD(s.avgExpenseRel)}`);
  if(s.biggestExpense) detail.push(`Largest expense ${s.biggestExpense.currency === 'USD' ? fmtUSD(s.biggestExpense.amount) : fmtLBP(s.biggestExpense.amount)} (${escapeHtml(s.biggestExpense.category)})`);
  if(s.biggestIncome) detail.push(`Largest income ${s.biggestIncome.currency === 'USD' ? fmtUSD(s.biggestIncome.amount) : fmtLBP(s.biggestIncome.amount)} (${escapeHtml(s.biggestIncome.category)})`);
  const transfersBlock = s.transferCount ? `
    <h4 class="rpt-sub">Transfers &amp; exchanges <small>${plain} transfer${plain === 1 ? '' : 's'} · ${exchanges} exchange${exchanges === 1 ? '' : 's'}</small></h4>
    <table class="report-table keep-together rpt-trf-table">
      <thead><tr><th></th><th style="text-align:right;">USD</th><th style="text-align:right;">LBP</th></tr></thead>
      <tbody>
        <tr><td>Total sent</td><td style="text-align:right;">${fmtUSD(s.transferOutUSD)}</td><td style="text-align:right;">${fmtLBP(s.transferOutLBP)}</td></tr>
        <tr><td>Total received</td><td style="text-align:right;">${fmtUSD(s.transferInUSD)}</td><td style="text-align:right;">${fmtLBP(s.transferInLBP)}</td></tr>
        <tr class="total-row"><td>Net effect</td><td style="text-align:right;">${fmtUSD(s.transferNetUSD)}</td><td style="text-align:right;">${fmtLBP(s.transferNetLBP)}</td></tr>
      </tbody>
    </table>` : '';
  const acc = (opts.accountsHtml && typeof opts.accountsHtml === 'object') ? opts.accountsHtml : null;
  const sgnS = (v, cur) => (v > 0 ? '+' : (v < 0 ? '-' : '')) + (cur === 'LBP' ? fmtLBP(Math.abs(v)) : fmtUSD(Math.abs(v)));
  const chCls = v => v < 0 ? 'rpt-neg' : (v > 0 ? 'rpt-pos' : '');
  const kpi = (cls, label, usd, lbp) => `<div class="rpt-kpi ${cls}"><div class="k">${label}</div><div class="v"><span class="u">${fmtUSD(usd)}</span><span class="l">${fmtLBP(lbp)}</span></div></div>`;
  const hero = acc ? `
    <div class="rpt-hero rpt-hero2">
      <div class="rpt-hero-main">
        <div class="rpt-eyebrow">${acc.endLabel === 'today' ? 'Balance still available \u00b7 today' : 'Balance still available \u00b7 end of ' + acc.endLabel}</div>
        <div class="rpt-hero-usd${negCls(acc.close.usd)}">${fmtUSD(acc.close.usd)}</div>
        <div class="rpt-hero-lbp${negCls(acc.close.lbp)}">${fmtLBP(acc.close.lbp)}</div>
      </div>
      <div class="rpt-hero-side">
        <div class="rpt-hero-key"><span>Change over the period &middot; incl. transfers</span><b><em class="${chCls(acc.ch.usd)}">${sgnS(acc.ch.usd,'USD')}</em><em class="${chCls(acc.ch.lbp)}">${sgnS(acc.ch.lbp,'LBP')}</em></b></div>
        <div><span>Start of period</span><b>${money(acc.open.usd, acc.open.lbp)}</b></div>
        <div><span>Net &middot; no transfers</span><b>${money(s.opNetUSD, s.opNetLBP)}</b></div>
      </div>
    </div>` : `
    <div class="rpt-hero">
      <div class="rpt-hero-main">
        <div class="rpt-eyebrow">Net with transfers &amp; exchanges</div>
        <div class="rpt-hero-usd${negCls(s.netUSD)}">${fmtUSD(s.netUSD)}</div>
        <div class="rpt-hero-lbp${negCls(s.netLBP)}">${fmtLBP(s.netLBP)}</div>
      </div>
      <div class="rpt-hero-side">
        <div class="rpt-hero-key"><span>Net without transfers &amp; exchanges</span><b><em class="${s.opNetUSD < 0 ? 'rpt-neg' : ''}">${fmtUSD(s.opNetUSD)}</em><em class="${s.opNetLBP < 0 ? 'rpt-neg' : ''}">${fmtLBP(s.opNetLBP)}</em></b></div>
        <div><span>Transfers &amp; exchanges</span><b>${fmtUSD(s.transferNetUSD)}<br>${fmtLBP(s.transferNetLBP)}</b></div>
      </div>
    </div>`;
  return `
    ${hero}
    <div class="rpt-kpis">
      ${kpi('inc', 'Income &amp; salary', inUSD, inLBP)}
      ${kpi('exp', 'Expenses', s.expenseUSD, s.expenseLBP)}
      <div class="rpt-kpi sav"><div class="k">Savings rate</div><div class="v big${s.savingsRatePct !== null && s.savingsRatePct < 0 ? ' rpt-neg' : ''}">${s.savingsRatePct === null ? '—' : s.savingsRatePct + '%'}</div></div>
      <div class="rpt-kpi trx"><div class="k">Transactions</div><div class="v big">${s.count}</div></div>
    </div>
    ${reportInsightsHtml(s, list)}
    ${acc ? '' : (opts.accountsHtml || '')}
    ${detail.length ? `<div class="rpt-facts">${detail.map(d=>`<span>${d}</span>`).join('')}</div>` : ''}
    ${reportTrendChartHtml(list, gran)}
    ${acc ? acc.table : ''}
    ${transfersBlock}
  `;
}

function combinedTableHtml(rows, totalLabel){
  const totals = rows.reduce((acc, r) => {
    acc.incomeUSD += r.s.incomeUSD; acc.incomeLBP += r.s.incomeLBP;
    acc.salaryUSD += r.s.salaryUSD; acc.salaryLBP += r.s.salaryLBP;
    acc.expenseUSD += r.s.expenseUSD; acc.expenseLBP += r.s.expenseLBP;
    acc.trfUSD += r.s.transferNetUSD; acc.trfLBP += r.s.transferNetLBP;
    acc.netUSD += r.s.netUSD; acc.netLBP += r.s.netLBP;
    acc.opUSD += r.s.opNetUSD; acc.opLBP += r.s.opNetLBP;
    return acc;
  }, {opUSD:0,opLBP:0,incomeUSD:0,incomeLBP:0,salaryUSD:0,salaryLBP:0,expenseUSD:0,expenseLBP:0,trfUSD:0,trfLBP:0,netUSD:0,netLBP:0});
  const two = (u, l) => `<span class="${u < 0 ? 'rpt-neg' : ''}">${fmtUSD(u)}</span><br><span class="rpt-lbp-line ${l < 0 ? 'rpt-neg' : ''}">${fmtLBP(l)}</span>`;
  const R = 'style="text-align:right;"';
  return `
    <table class="report-table rpt-stats-table">
      <thead>
        <tr>
          <th>${totalLabel === 'Grand total' ? 'Year' : 'Month'}</th>
          <th ${R}>Income</th><th ${R}>Salary</th><th ${R}>Expenses</th><th ${R}>Transfers</th><th ${R}>Net</th>
        </tr>
      </thead>
      <tbody>
        ${rows.map(r=>`
          <tr>
            <td class="ra-name">${r.label}</td>
            <td ${R}>${two(r.s.incomeUSD, r.s.incomeLBP)}</td>
            <td ${R}>${two(r.s.salaryUSD, r.s.salaryLBP)}</td>
            <td ${R}>${two(r.s.expenseUSD, r.s.expenseLBP)}</td>
            <td ${R}>${two(r.s.transferNetUSD, r.s.transferNetLBP)}</td>
            <td ${R} class="ra-close">${two(r.s.netUSD, r.s.netLBP)}</td>
          </tr>
        `).join('')}
        <tr class="total-row">
          <td>${totalLabel}</td>
          <td ${R}>${two(totals.incomeUSD, totals.incomeLBP)}</td>
          <td ${R}>${two(totals.salaryUSD, totals.salaryLBP)}</td>
          <td ${R}>${two(totals.expenseUSD, totals.expenseLBP)}</td>
          <td ${R}>${two(totals.trfUSD, totals.trfLBP)}</td>
          <td ${R}>${two(totals.netUSD, totals.netLBP)}</td>
        </tr>
      </tbody>
    </table>
    <h4 class="rpt-sub">Net without transfers &amp; exchanges <small>income &amp; salary − expenses, per period</small></h4>
    <table class="report-table keep-together rpt-opnet-table">
      <thead><tr><th>Period</th><th style="text-align:right;">Net USD</th><th style="text-align:right;">Net LBP</th></tr></thead>
      <tbody>
        ${rows.map(r=>`<tr><td>${r.label}</td><td style="text-align:right;"><span${r.s.opNetUSD<0?' class="rpt-neg"':(r.s.opNetUSD>0?' class="rpt-pos"':'')}>${fmtUSD(r.s.opNetUSD)}</span></td><td style="text-align:right;"><span${r.s.opNetLBP<0?' class="rpt-neg"':(r.s.opNetLBP>0?' class="rpt-pos"':'')}>${fmtLBP(r.s.opNetLBP)}</span></td></tr>`).join('')}
        <tr class="total-row"><td>${totalLabel}</td><td style="text-align:right;"><span${totals.opUSD<0?' class="rpt-neg"':(totals.opUSD>0?' class="rpt-pos"':'')}>${fmtUSD(totals.opUSD)}</span></td><td style="text-align:right;"><span${totals.opLBP<0?' class="rpt-neg"':(totals.opLBP>0?' class="rpt-pos"':'')}>${fmtLBP(totals.opLBP)}</span></td></tr>
      </tbody>
    </table>
  `;
}

function highlightsHtml(list, s){
  if(list.length === 0) return '';
  const expenses = list.filter(e=>e.type==='expense');
  let biggest = null;
  expenses.forEach(e=>{
    const cmpVal = relUSD(e);
    const curVal = biggest ? relUSD(biggest) : -1;
    if(cmpVal > curVal) biggest = e;
  });
  const catCounts = {};
  expenses.forEach(e=> catCounts[e.category] = (catCounts[e.category]||0)+1);
  const topCat = Object.keys(catCounts).sort((a,b)=>catCounts[b]-catCounts[a])[0];
  const activeDays = new Set(list.map(e=>e.date)).size;
  const topSpend = Object.entries(s.expenseByCat || {}).sort((x,y)=>y[1].relUSD - x[1].relUSD)[0] || null;
  return `
    <div class="highlight-grid">
      <div class="highlight-box"><div class="lbl">Days with activity</div><div class="val">${activeDays}</div></div>
      <div class="highlight-box"><div class="lbl">Top spending category</div><div class="val" style="font-family:'Work Sans',sans-serif;">${topSpend ? escapeHtml(topSpend[0]) : '—'}</div><div class="sub">${topSpend ? '≈ ' + fmtUSD(topSpend[1].relUSD) + (s.expenseRelUSD > 0 ? ' · ' + Math.round(topSpend[1].relUSD / s.expenseRelUSD * 100) + '% of spending' : '') : ''}</div></div>
      <div class="highlight-box"><div class="lbl">Most frequent category</div><div class="val" style="font-family:'Work Sans',sans-serif;">${topCat ? escapeHtml(topCat) : '—'}</div><div class="sub">${topCat ? catCounts[topCat] + (catCounts[topCat] === 1 ? ' entry' : ' entries') : ''}</div></div>
    </div>
  `;
}

// Snapshot of the profile as it stood the moment this report was generated.
// reportHead() bakes these values directly into the returned HTML string,
// so a report that's already been generated/printed/downloaded is frozen —
// editing the username, photo, or job title in the Profile tab afterward
// only affects reports generated from that point on. The job title is the
// exception: it's looked up as of the period the report covers (asOfDate),
// using the job title history, so an old report keeps showing the title
// that was actually in effect back then rather than today's title.
function reportUserBlockHtml(asOfDate){
  const name = escapeHtml(myProfile.username) || (state.currentUser && escapeHtml(state.currentUser.email)) || '';
  if(!name) return '';
  const title = escapeHtml(jobTitleAsOf(asOfDate || todayISO()));
  const initial = (myProfile.username || (state.currentUser && state.currentUser.email) || '?').trim().charAt(0).toUpperCase();
  const avatarHtml = safeDataUrl(myProfile.avatar)
    ? `<img src="${escapeHtml(safeDataUrl(myProfile.avatar))}" alt="">`
    : escapeHtml(initial || '?');
  return `
    <div class="report-user-block">
      <div class="ru-avatar">${avatarHtml}</div>
      <div class="ru-text">
        <div class="ru-name">${name}</div>
        ${title ? `<div class="ru-title">${title}</div>` : ''}
      </div>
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
function reportHead(title, sub, count, genDate, asOfDate, rateLabel){
  return `
    <div class="report-letterhead">
      <div class="lh-name">TDA Accounting</div>
      <div class="lh-tagline">Personal Financial Statement</div>
    </div>
    <div class="report-head">
      <div>
        <div class="brandmark">Financial report</div>
        <h1>${title}</h1>
        <div class="sub">${sub}</div>
      </div>
    </div>
    <div class="rpt-meta">
      <span><i>Entries</i><b>${count}</b></span>
      <span><i>Rate</i><b>${rateLabel}</b></span>
      <span><i>Generated</i><b>${genDate}</b></span>
    </div>
    ${reportUserBlockHtml(asOfDate)}
  `;
}
// Helpers to find the "as of" date a report period ends on, so the report
// header can look up the job title that was in effect for that period.
function lastDayOfMonthStr(y, m){ // m is 1-12
  const d = new Date(y, m, 0);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function lastDayOfYearStr(y){ return `${y}-12-31`; }
function reportFoot(genDate, rateLabel){
  return `<div class="report-footer"><p class="rf-note">Prepared from the entries recorded in TDA Accounting for the period shown. This is a personal record and not an audited financial statement.</p><span>TDA Accounting — personal financial statement · <span class="rf-conf">Confidential</span></span><span>Rate used: ${rateLabel || ('1 USD = ' + Math.round(state.currentExchangeRate).toLocaleString('en-US') + ' LBP')} · Generated ${genDate}</span></div>`;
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
    return `
      <div class="report-doc">
        ${reportHead('Calendar &amp; Activity Report', `${MONTH_NAMES[m-1]} ${y}`, 0, genDate, lastDayOfMonthStr(y,m))}
        ${activityReportHtml(y, m-1, genDate)}
        ${reportFoot(genDate)}
      </div>
    `;
  } else if(scope === 'year'){
    const y = parseInt($('rep-year').value, 10);
    if(!y){ alertInline('Enter a year first.'); return null; }
    lastReportName = reportBaseName(y, null, reportType);
    return `
      <div class="report-doc">
        ${reportHead('Annual Calendar &amp; Activity Report', `Year ${y}`, 0, genDate, lastDayOfYearStr(y))}
        ${activityYearReportHtml(y)}
        ${reportFoot(genDate)}
      </div>
    `;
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
      : '@page{ size:A4 portrait; margin:16mm 14mm 20mm; }';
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
      let period = '', warn = false;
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
    let html = '';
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
      // Signed net per currency: income + salary − expenses, plus money
      // received minus money sent through transfers and exchanges.
      const txTotals = {USD: s.netUSD, LBP: s.netLBP};
      lastReportName = reportBaseName(y, m, reportType);
      html = `
        <div class="report-doc">
          ${reportHead('Monthly Financial Report', `${MONTH_NAMES[m-1]} ${y}`, s.count, genDate, lastDayOfMonthStr(y,m), periodRateLabel(s))}
          <div class="report-section"><h3><span class="idx">1</span>Financial summary</h3>${reportSummaryHtml(s, list, 'daily', {accountsHtml: reportBalanceHtml(monthPeriod(y, m-1), Array.from({length:6}, (_,i)=>{ const d = new Date(y, m-1-(5-i), 1); return monthPeriod(d.getFullYear(), d.getMonth()); }), 'Last 6 months')})}</div>
          <div class="report-section"><h3><span class="idx">2</span>Highlights</h3>${highlightsHtml(list, s) || '<p style="font-size:13px;color:var(--muted);">No entries recorded this month.</p>'}</div>
          <div class="report-section"><h3><span class="idx">3</span>By category</h3>
            ${categoryTableHtml(s.expenseByCat, 'Expense category', {share:true}) || '<p style="font-size:13px;color:var(--muted);">No expenses recorded.</p>'}
            ${categoryTableHtml(s.incomeByCat, 'Income category', {share:true})}
          </div>
          <div class="report-section"><h3><span class="idx">4</span>All transactions</h3>
            ${list.length ? `
            <table class="report-table tx-table">
              <thead><tr><th>Date</th><th>Type</th><th>Category</th><th>Note</th><th style="text-align:right;">USD</th><th style="text-align:right;">LBP</th></tr></thead>
              <tbody>
                ${list.map(e=>{ const c = reportTxCells(e); return `<tr><td data-type="${c.typeLabel}${e.note?' · '+escapeHtml(e.note).replace(/"/g,'&quot;'):''}">${escapeHtml(e.date)}</td><td style="text-transform:capitalize;">${c.typeLabel}</td><td>${c.catHtml}</td><td>${e.note?escapeHtml(e.note):''}</td><td style="text-align:right;">${c.usd}</td><td style="text-align:right;">${c.lbp}</td></tr>`; }).join('')}
                <tr class="total-row"><td colspan="4">Net total (incl. transfers)</td><td style="text-align:right;">${fmtUSD(txTotals.USD)}</td><td style="text-align:right;">${fmtLBP(txTotals.LBP)}</td></tr>
                ${s.transferCount ? `<tr class="total-row"><td colspan="4">Total transfers sent (${s.transferCount})</td><td style="text-align:right;">${fmtUSD(s.transferOutUSD)}</td><td style="text-align:right;">${fmtLBP(s.transferOutLBP)}</td></tr><tr class="total-row"><td colspan="4">Total transfers received</td><td style="text-align:right;">${fmtUSD(s.transferInUSD)}</td><td style="text-align:right;">${fmtLBP(s.transferInLBP)}</td></tr>` : ''}
              </tbody>
            </table>` : '<p style="font-size:13px;color:var(--muted);">No transactions.</p>'}
          </div>
          ${billsReportSectionHtml(y, m-1, true, '5')}
          ${reportType === 'combined' ? activityReportHtml(y, m-1, genDate) : ''}
          ${reportFoot(genDate, periodRateLabel(s))}
        </div>
      `;
    } else if(scope === 'multi'){
      const y = parseInt($('rep-multi-year').value, 10);
      const checked = Array.from(monthGrid.querySelectorAll('input:checked')).map(cb=>parseInt(cb.value,10)).sort((a,b)=>a-b);
      if(!y){ alertInline('Enter a year first.'); return; }
      if(checked.length === 0){ alertInline('Select at least one month.'); return; }
      const allList = checked.flatMap(m => filterEntries({year:y, month:m}));
      const overall = computeStats(allList);
      const rows = checked.map(m => ({label: MONTH_NAMES[m].slice(0,3)+' '+y, s: computeStats(filterEntries({year:y, month:m}))}));
      lastReportName = `accounting-${y}-selected-months`;
      html = `
        <div class="report-doc">
          ${reportHead('Multi-Month Financial Report', `${checked.map(m=>MONTH_NAMES[m]).join(', ')} — ${y}`, overall.count, genDate, lastDayOfMonthStr(y, checked[checked.length-1]+1), periodRateLabel(overall))}
          <div class="report-section"><h3><span class="idx">1</span>Combined summary</h3>${reportSummaryHtml(overall, allList, 'monthly', {accountsHtml: (()=>{ const rs = checked.map(mm => monthPeriod(y, mm)); return reportBalanceHtml({label: rs[rs.length-1].label, start: rs[0].start, end: rs[rs.length-1].end}, rs, 'Month by month'); })()})}</div>
          <div class="report-section"><h3><span class="idx">2</span>Statistics by month</h3>${combinedTableHtml(rows, 'Total')}</div>
          <div class="report-section"><h3><span class="idx">3</span>Detail per month</h3>
            ${checked.map((m,i)=> monthSection(y, m, i+1)).join('')}
          </div>
          ${reportFoot(genDate, periodRateLabel(overall))}
        </div>
      `;
    } else if(scope === 'year'){
      const y = parseInt($('rep-year').value, 10);
      if(!y){ alertInline('Enter a year first.'); return; }
      const yearStats = computeStats(filterEntries({year:y}));
      const rows = [];
      for(let m=0;m<12;m++) rows.push({label: MONTH_NAMES[m].slice(0,3), s: computeStats(filterEntries({year:y, month:m}))});
      lastReportName = reportBaseName(y, null, reportType);
      html = `
        <div class="report-doc">
          ${reportHead('Annual Financial Report', `Year ${y}`, yearStats.count, genDate, lastDayOfYearStr(y), periodRateLabel(yearStats))}
          <div class="report-section"><h3><span class="idx">1</span>Year summary</h3>${reportSummaryHtml(yearStats, filterEntries({year:y}), 'monthly', {accountsHtml: (()=>{ const now = new Date(); const last = (y === now.getFullYear()) ? now.getMonth() : 11; const rs = []; for(let mm=0; mm<=last; mm++) rs.push(monthPeriod(y, mm)); return reportBalanceHtml({label: String(y), start: `${y}-01-01`, end: lastDayOfYearStr(y)}, rs, 'Month by month'); })()})}</div>
          <div class="report-section"><h3><span class="idx">2</span>Statistics by month</h3>${combinedTableHtml(rows, 'Year total')}</div>
          <div class="report-section"><h3><span class="idx">3</span>By category (full year)</h3>
            ${categoryTableHtml(yearStats.expenseByCat, 'Expense category', {share:true}) || '<p style="font-size:13px;color:var(--muted);">No expenses recorded.</p>'}
            ${categoryTableHtml(yearStats.incomeByCat, 'Income category', {share:true})}
          </div>
          ${billsYearSummaryHtml(y, true, '4')}
          ${reportType === 'combined' ? activityYearReportHtml(y) : ''}
          ${reportFoot(genDate, periodRateLabel(yearStats))}
        </div>
      `;
    } else {
      const allStats = computeStats(state.entries);
      const years = Array.from(new Set(state.entries.map(e=> new Date(e.date+'T00:00:00').getFullYear()))).sort();
      const rows = years.map(y => ({label:String(y), s: computeStats(filterEntries({year:y}))}));
      lastReportName = 'accounting-all-time';
      html = `
        <div class="report-doc">
          ${reportHead('All-Time Financial Report', 'Full history', allStats.count, genDate, undefined, periodRateLabel(allStats))}
          <div class="report-section"><h3><span class="idx">1</span>Overall summary</h3>${reportSummaryHtml(allStats, state.entries, 'yearly', {accountsHtml: reportBalanceHtml({label:'all time', start:null, end:'9999-12-31'}, years.map(yearPeriod), 'Year by year')})}</div>
          ${years.length ? `<div class="report-section"><h3><span class="idx">2</span>Statistics by year</h3>${combinedTableHtml(rows, 'Grand total')}</div>` : ''}
          <div class="report-section"><h3><span class="idx">3</span>By category (all time)</h3>
            ${categoryTableHtml(allStats.expenseByCat, 'Expense category', {share:true}) || '<p style="font-size:13px;color:var(--muted);">No expenses recorded.</p>'}
            ${categoryTableHtml(allStats.incomeByCat, 'Income category', {share:true})}
          </div>
          ${billsCurrentStatusHtml(true, '4')}
          ${reportFoot(genDate, periodRateLabel(allStats))}
        </div>
      `;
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
