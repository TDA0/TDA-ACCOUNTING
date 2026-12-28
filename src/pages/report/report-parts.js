import { MONTH_NAMES, myProfile, state } from '../../state.js';
import { fmtLBP, fmtUSD, todayISO } from '../../utils/format.js';
import { escapeHtml, safeDataUrl } from '../../utils/amount-input.js';
import { formatTimeBetween, jobTimeAsOf } from '../../domain/job-time.js';
import { myJobs } from '../profile/jobs.js';
import { jobTitleAsOf } from '../profile/profile-data.js';
import { logoMark } from '../../icons/logo.js';
import { relUSD } from '../../domain/entry-amounts.js';
import { isFee } from '../../domain/transfer-fee.js';
import { openingBalances, totalBalance, unlinkedBalance } from '../../domain/balances.js';

// The building blocks of the report. Their styles are in styles/report/.

const pad2 = n => String(n).padStart(2, '0');

// ---------- amounts ----------
const tone = v => v < -0.004 ? 'neg' : (v > 0.004 ? 'pos' : 'zero');
const fmtBy = (cur, v) => cur === 'LBP' ? fmtLBP(v) : fmtUSD(v);
export const signed = (cur, v) => (tone(v) === 'pos' ? '+' : (tone(v) === 'neg' ? '-' : '')) + fmtBy(cur, Math.abs(v));
// A balance is only coloured when it is below zero; a change is coloured both ways.
export const balance = (cur, v) => `<span class="${v < 0 ? 'neg' : ''}">${fmtBy(cur, v)}</span>`;
export const change = (cur, v) => `<span class="${tone(v)}">${signed(cur, v)}</span>`;
// USD with LBP under it, for tables with a column per figure.
const stacked = (cell, usd, lbp) => `${cell('USD', usd)}<br>${cell('LBP', lbp)}`;

// ---------- cover ----------
// Snapshot of the profile as it stood the moment this report was generated.
// The values are baked into the returned HTML, so a report that's already
// been generated/printed/downloaded is frozen. The job title and the time in
// that job are looked up as of the end of the period the report covers
// (asOfDate), so an old report keeps showing what was true back then.
function holderHtml(asOfDate){
  const name = myProfile.username || (state.currentUser && state.currentUser.email) || '';
  if(!name) return '';
  const today = todayISO(), date = asOfDate || today;
  const title = jobTitleAsOf(date), time = jobTimeAsOf(myJobs(), date, today);
  const photo = safeDataUrl(myProfile.avatar);
  return `
    <div class="rpt-holder">
      <div class="rpt-avatar" translate="no">${photo ? `<img src="${escapeHtml(photo)}" alt="">` : escapeHtml(name.trim().charAt(0).toUpperCase() || '?')}</div>
      <div>
        <div class="rpt-holder-name" translate="no">${escapeHtml(name)}</div>
        ${title ? `<div class="rpt-holder-job" translate="no">${escapeHtml(title)}</div>` : ''}
        ${time ? `<div class="rpt-holder-job">Time in this job: ${escapeHtml(formatTimeBetween(time, state.currentLang))}</div>` : ''}
      </div>
    </div>`;
}
export function coverHtml({ title, period, count, genDate, asOfDate, rateLabel, bal }){
  return `
    <header class="rpt-cover">
      <div class="rpt-brand" translate="no"><span class="lh-logo">${logoMark()}</span>TDA Accounting</div>
      <div class="rpt-cover-row">
        <div>
          <p class="rpt-kind">${title}</p>
          <h1${period.length > 24 ? ' class="long"' : ''}>${period}</h1>
        </div>
        ${holderHtml(asOfDate)}
      </div>
      ${bal ? `
      <div class="rpt-close">
        <p>${bal.closeLabel}</p>
        <div class="rpt-hero-usd${bal.close.usd < 0 ? ' neg' : ''}">${fmtUSD(bal.close.usd)}</div>
        <div class="rpt-hero-lbp${bal.close.lbp < 0 ? ' neg' : ''}">${fmtLBP(bal.close.lbp)}</div>
      </div>` : ''}
    </header>
    <div class="rpt-meta">
      ${rateLabel ? `<span><i>Entries</i> <b>${count}</b></span>
      <span><i>Rate</i> <b>${rateLabel}</b></span>` : ''}
      <span><i>Generated</i> <b>${genDate}</b></span>
    </div>`;
}

// ---------- balance ----------
// "Balance still available": the same running balance the Profile page shows
// (the total of all accounts, per currency), cut off at a date. Opening
// balances carry no date, so they count from the very start.
export const entriesBefore = startISO => startISO ? state.entries.filter(e => e.date < startISO) : [];
export const entriesUpTo = endISO => state.entries.filter(e => e.date <= endISO);
const balanceBefore = startISO => totalBalance(entriesBefore(startISO));
const balanceUpTo = endISO => totalBalance(entriesUpTo(endISO));
const minus = (a, b) => ({ usd: a.usd - b.usd, lbp: a.lbp - b.lbp });

export function monthPeriod(y, m0){
  const lastDay = new Date(y, m0 + 1, 0).getDate();
  return { label: `${MONTH_NAMES[m0].slice(0,3)} ${y}`, start: `${y}-${pad2(m0+1)}-01`, end: `${y}-${pad2(m0+1)}-${pad2(lastDay)}` };
}
export const yearPeriod = y => ({ label: String(y), start: `${y}-01-01`, end: `${y}-12-31` });
export const ALL_TIME = { label: 'all time', start: null, end: '9999-12-31' };

export function periodBalance(period){
  const open = balanceBefore(period.start), close = balanceUpTo(period.end);
  return {
    open, close, change: minus(close, open),
    unlinked: unlinkedBalance(state.entries.filter(e => e.date >= (period.start || '') && e.date <= period.end)),
    closeLabel: period === ALL_TIME ? 'Balance still available · today' : `Balance still available · end of ${period.label}`,
  };
}

const moneyRow = (cls, label, cell, usd, lbp) =>
  `<tr${cls ? ` class="${cls}"` : ''}><td>${label}</td><td class="num">${cell('USD', usd)}</td><td class="num">${cell('LBP', lbp)}</td></tr>`;

// How the opening balance became the closing one. Without `bal` it is only
// the movement of the period, used for each month of a multi-month report.
export function statementHtml(s, bal){
  const none = { usd: 0, lbp: 0 }, some = (v) => Math.abs(v.usd) > 0.004 || Math.abs(v.lbp) > 0.004;
  // Entries without an account are listed above, but are not in the balance.
  const left = bal ? minus(none, bal.unlinked) : none;
  const rest = bal ? { usd: bal.change.usd - left.usd - s.netUSD, lbp: bal.change.lbp - left.lbp - s.netLBP } : none;
  return `
    <table class="report-table rpt-money rpt-flow">
      <thead><tr><th></th><th class="num">USD</th><th class="num">LBP</th></tr></thead>
      <tbody>
        ${bal ? moneyRow('', 'Start of period', balance, bal.open.usd, bal.open.lbp) : ''}
        ${moneyRow('', 'Income &amp; salary', change, s.incomeUSD + s.salaryUSD, s.incomeLBP + s.salaryLBP)}
        ${moneyRow('', 'Expenses', change, -s.expenseUSD, -s.expenseLBP)}
        ${moneyRow('sub-row', 'Net · no transfers', change, s.opNetUSD, s.opNetLBP)}
        ${moneyRow('', 'Transfers &amp; exchanges', change, s.transferNetUSD, s.transferNetLBP)}
        ${some(rest) ? moneyRow('', 'Months not selected', change, rest.usd, rest.lbp) : ''}
        ${some(left) ? moneyRow('', 'Not in any account', change, left.usd, left.lbp) : ''}
        ${bal
          ? moneyRow('sub-row', 'Change over the period · incl. transfers', change, bal.change.usd, bal.change.lbp)
            + moneyRow('total-row', bal.closeLabel, balance, bal.close.usd, bal.close.lbp)
          : moneyRow('total-row', 'Net · with transfers', change, s.netUSD, s.netLBP)}
      </tbody>
    </table>`;
}

// Opening, change and closing balance of each month (or year).
export function balanceTableHtml(periods, title){
  if(!periods.length) return '';
  // Skip the empty stretch before the first entry ever recorded.
  const base = openingBalances();
  const flat = b => b.usd === base.usd && b.lbp === base.lbp;
  let startAt = 0;
  while(startAt < periods.length - 1 && flat(balanceBefore(periods[startAt].start)) && flat(balanceUpTo(periods[startAt].end))) startAt++;
  const rows = periods.slice(startAt).map(p => {
    const b = periodBalance(p);
    return `<tr>
      <td class="ra-name">${p.label}</td>
      <td class="num" data-l="Opening">${stacked(balance, b.open.usd, b.open.lbp)}</td>
      <td class="num" data-l="Change">${stacked(change, b.change.usd, b.change.lbp)}</td>
      <td class="num strong" data-l="Closing">${stacked(balance, b.close.usd, b.close.lbp)}</td>
    </tr>`;
  }).join('');
  return `
    <h4>${title} <small>balance still available at the start and end of each</small></h4>
    <table class="report-table rpt-bal-table">
      <thead><tr><th>Period</th><th class="num">Opening</th><th class="num">Change</th><th class="num">Closing</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
}

// Fees are expenses, so they are shown below the net effect and not taken off twice.
export function transfersHtml(s, list){
  if(!s.transferCount) return '';
  const fees = { USD: 0, LBP: 0 };
  list.filter(isFee).forEach(e => { fees[e.currency === 'USD' ? 'USD' : 'LBP'] += e.amount; });
  const exchanges = s.exchangeCount, plain = s.transferCount - s.exchangeCount;
  return `
    <h4>Transfers &amp; exchanges <small>${plain} transfer${plain === 1 ? '' : 's'} · ${exchanges} exchange${exchanges === 1 ? '' : 's'}</small></h4>
    <table class="report-table rpt-money">
      <thead><tr><th></th><th class="num">USD</th><th class="num">LBP</th></tr></thead>
      <tbody>
        ${moneyRow('', 'Total sent', balance, s.transferOutUSD, s.transferOutLBP)}
        ${moneyRow('', 'Total received', balance, s.transferInUSD, s.transferInLBP)}
        ${moneyRow('total-row', 'Net effect', change, s.transferNetUSD, s.transferNetLBP)}
        ${fees.USD || fees.LBP ? moneyRow('sub-row', 'Fees paid · counted in expenses', change, -fees.USD, -fees.LBP) : ''}
      </tbody>
    </table>`;
}

// ---------- key figures ----------
// Tiles of a label, a value and an optional line below. All three are HTML.
export function tilesHtml(tiles){
  return `<div class="rpt-tiles">${tiles.map(t => `
    <div class="rpt-tile">
      <div class="k"${t.saved ? ' data-saved' : ''}>${t.color ? `<i style="background:${t.color};"></i>` : ''}${t.label}</div>
      <div class="v ${t.cls || ''}">${t.value}</div>
      ${t.sub ? `<div class="s">${t.sub}</div>` : ''}
    </div>`).join('')}</div>`;
}
export function highlightsHtml(s, list){
  if(!list.length) return '';
  const name = c => `<span data-saved>${escapeHtml(c)}</span>`;
  const counts = Object.create(null);
  list.forEach(e => { if(e.type === 'expense') counts[e.category] = (counts[e.category] || 0) + 1; });
  const frequent = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
  const top = Object.entries(s.expenseByCat || {}).sort((a, b) => b[1].relUSD - a[1].relUSD)[0];
  const share = top && s.expenseRelUSD > 0 ? ` · ${Math.round(top[1].relUSD / s.expenseRelUSD * 100)}% of spending` : '';
  const entryTile = (label, e) => ({ label, value: e ? fmtBy(e.currency, e.amount) : '—', sub: e ? name(e.category) : '' });
  return `
    <h4>Highlights</h4>
    ${tilesHtml([
      { label: 'Savings rate', value: s.savingsRatePct === null ? '—' : s.savingsRatePct + '%', cls: s.savingsRatePct < 0 ? 'neg' : '',
        sub: s.savingsRatePct === null ? '' : `Spent ${Math.max(0, 100 - s.savingsRatePct)}% of income` },
      { label: 'Transactions', value: s.count },
      { label: 'Days with activity', value: new Set(list.map(e => e.date)).size },
      { label: 'Average expense', value: s.expenseCount ? '≈ ' + fmtUSD(s.avgExpenseRel) : '—' },
      entryTile('Largest expense', s.biggestExpense),
      entryTile('Largest income', s.biggestIncome),
      { label: 'Top spending category', value: top ? name(top[0]) : '—', sub: top ? `≈ ${fmtUSD(top[1].relUSD)}${share}` : '' },
      { label: 'Most frequent category', value: frequent ? name(frequent) : '—', sub: frequent ? counts[frequent] + (counts[frequent] === 1 ? ' entry' : ' entries') : '' },
    ])}`;
}

// ---------- chart ----------
// Income above the line, expenses below it, and a mark for the net, all on
// one scale in USD at each entry's own rate. Every period in `axis` gets a
// column, also the empty ones, so the spacing always shows real time.
export const daysAxis = (y, m0) => Array.from({ length: new Date(y, m0 + 1, 0).getDate() },
  (_, i) => ({ key: `${y}-${pad2(m0+1)}-${pad2(i+1)}`, label: String(i + 1) }));
export const monthsAxis = (y, months) => months.map(m => ({ key: `${y}-${pad2(m+1)}`, label: MONTH_NAMES[m].slice(0,3)}));
export const yearsAxis = years => years.map(y => ({ key: String(y), label: String(y) }));

export function trendChartHtml(list, axis){
  if(!axis.length) return '';
  const columns = new Map(axis.map(a => [a.key, { ...a, inc: 0, exp: 0 }]));
  const keyLength = axis[0].key.length;
  let any = false;
  list.forEach(e => {
    const column = columns.get(String(e.date).slice(0, keyLength));
    if(!column || !['expense', 'income', 'salary'].includes(e.type)) return;
    any = true;
    column[e.type === 'expense' ? 'exp' : 'inc'] += relUSD(e);
  });
  if(!any) return '';
  const all = [...columns.values()];
  const up = Math.max(0, ...all.map(c => c.inc)), down = Math.max(0, ...all.map(c => c.exp));
  const raw = Math.max(up + down, 1) / 4, power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].find(n => n * power >= raw) * power;
  const upSteps = Math.ceil(up / step), downSteps = Math.ceil(down / step), steps = upSteps + downSteps;
  const pct = v => (v / (steps * step) * 100).toFixed(2) + '%';
  const yOf = v => pct(upSteps * step - v);
  const grid = Array.from({ length: steps + 1 }, (_, i) => {
    const v = (upSteps - i) * step;
    const label = (v < 0 ? '-' : '') + '$' + Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 2 });
    return `<div class="rpt-grid${v === 0 ? ' zero' : ''}" style="top:${yOf(v)};"><span>${label}</span></div>`;
  }).join('');
  const bars = all.map(c => `<div class="rpt-col">
      ${c.inc ? `<i class="inc" style="top:${yOf(c.inc)};height:${pct(c.inc)};" title="Income ${fmtUSD(c.inc)}"></i>` : ''}
      ${c.exp ? `<i class="exp" style="top:${yOf(0)};height:${pct(c.exp)};" title="Expenses ${fmtUSD(c.exp)}"></i>` : ''}
      ${c.inc || c.exp ? `<i class="net" style="top:${yOf(c.inc - c.exp)};" title="Net ${c.inc < c.exp ? '−' : ''}${fmtUSD(Math.abs(c.inc - c.exp))}"></i>` : ''}
    </div>`).join('');
  return `
    <div class="rpt-chart">
      <h4>Income, expenses &amp; net over time <small>in USD</small></h4>
      <div class="rpt-legend"><span><i class="inc"></i>Income</span><span><i class="exp"></i>Expenses</span><span><i class="net"></i>Net</span></div>
      <div class="rpt-scroll"${all.length > 7 && all.length <= 12 ? ' data-months' : ''}><div>
        <div class="rpt-plot">${grid}<div class="rpt-cols">${bars}</div></div>
        <div class="rpt-labels">${all.map(c => `<span>${c.label}</span>`).join('')}</div>
      </div></div>
      <p class="rpt-note">Shown in USD, converted at each entry's own rate. Transfers and exchanges are not included in the bars.</p>
    </div>`;
}

// ---------- statistics per month or year ----------
export function comparisonTableHtml(rows, totalLabel){
  const fields = [
    ['Income', 'incomeUSD', 'incomeLBP'], ['Salary', 'salaryUSD', 'salaryLBP'], ['Expenses', 'expenseUSD', 'expenseLBP'],
    ['Transfers', 'transferNetUSD', 'transferNetLBP'], ['Net', 'netUSD', 'netLBP'],
  ];
  const sum = key => rows.reduce((total, r) => total + r.s[key], 0);
  // Five amounts side by side: the unit is said once above the table.
  const cell = (cur, v) => `<span class="${tone(v) === 'pos' ? '' : tone(v)}">${fmtBy(cur, v).replace(/ LBP$/, '')}</span>`;
  const two = (usd, lbp) => `<td class="num">${stacked(cell, usd, lbp)}</td>`;
  // A month without anything in a column takes one quiet line, not two of zeros.
  const twoOrNone = (usd, lbp) => usd || lbp ? two(usd, lbp) : '<td class="num"><span class="zero">—</span></td>';
  return `
    <p class="rpt-note">Each cell shows USD first, then LBP.</p>
    <table class="report-table rpt-stats-table">
      <thead><tr><th>${totalLabel === 'Grand total' ? 'Year' : 'Month'}</th>${fields.map(f => `<th class="num">${f[0]}</th>`).join('')}</tr></thead>
      <tbody>
        ${rows.map(r => `<tr><td>${r.label}</td>${fields.map(f => twoOrNone(r.s[f[1]], r.s[f[2]])).join('')}</tr>`).join('')}
        <tr class="total-row"><td>${totalLabel}</td>${fields.map(f => two(sum(f[1]), sum(f[2]))).join('')}</tr>
      </tbody>
    </table>
    <h4>Net without transfers &amp; exchanges <small>income &amp; salary − expenses, per period</small></h4>
    <table class="report-table rpt-money">
      <thead><tr><th>Period</th><th class="num">Net USD</th><th class="num">Net LBP</th></tr></thead>
      <tbody>
        ${rows.map(r => moneyRow('', r.label, change, r.s.opNetUSD, r.s.opNetLBP)).join('')}
        ${moneyRow('total-row', totalLabel, change, sum('opNetUSD'), sum('opNetLBP'))}
      </tbody>
    </table>`;
}

// ---------- transactions ----------
// "Dec 24": the year is on the cover. Anything that isn't a date stays as saved.
function shortDate(iso){
  const found = /^\d{4}-(\d{2})-(\d{2})$/.exec(iso);
  return found && MONTH_NAMES[found[1] - 1] ? `${MONTH_NAMES[found[1] - 1].slice(0,3)} ${Number(found[2])}` : escapeHtml(iso);
}
// Amounts are signed, so each column adds up to the net total below it. An
// exchange leaves one currency and arrives in the other; a transfer within one
// currency only moves money, so it shows the amount without a sign.
function transactionCells(e){
  const cells = { USD: '', LBP: '' };
  const named = t => escapeHtml(t.charAt(0).toUpperCase() + t.slice(1));
  if(e.type !== 'transfer'){
    cells[e.currency === 'USD' ? 'USD' : 'LBP'] = change(e.currency, e.type === 'expense' ? -e.amount : +e.amount);
    return { type: isFee(e) ? 'Fee' : named(String(e.type)), what: `<span data-saved>${escapeHtml(e.category)}</span>`, ...cells };
  }
  const toCur = e.toCurrency || e.currency;
  const toAmt = e.toAmount != null ? e.toAmount : e.amount;
  const account = (id, fallback) => { const a = state.accounts.find(x => x.id === id); return `<bdi data-saved>${escapeHtml(a ? a.name : fallback)}</bdi>`; };
  const isExchange = toCur !== e.currency;
  if(isExchange){
    cells[e.currency === 'USD' ? 'USD' : 'LBP'] = change(e.currency, -e.amount);
    cells[toCur === 'USD' ? 'USD' : 'LBP'] = change(toCur, +toAmt);
  } else {
    cells[e.currency === 'USD' ? 'USD' : 'LBP'] = `<span class="zero">⇄ ${fmtBy(e.currency, e.amount)}</span>`;
  }
  return { type: isExchange ? 'Exchange' : 'Transfer', what: `<span dir="ltr">${account(e.accountId, e.currency)} → ${account(e.toAccountId, toCur)}</span>`, ...cells };
}
export function transactionsHtml(list, s){
  if(!list.length) return '<p class="rpt-note">No transactions.</p>';
  const total = (cls, label, cell, usd, lbp) =>
    `<tr class="${cls}"><td colspan="3">${label}</td><td class="num">${cell('USD', usd)}</td><td class="num">${cell('LBP', lbp)}</td></tr>`;
  return `
    <table class="report-table tx-table">
      <thead><tr><th>Date</th><th>Type</th><th>Category</th><th class="num">USD</th><th class="num">LBP</th></tr></thead>
      <tbody>
        ${list.map(e => {
          const c = transactionCells(e);
          return `<tr>
            <td class="date">${shortDate(e.date)}</td>
            <td class="type">${c.type}</td>
            <td>${c.what}${e.note ? `<div class="memo" translate="no">${escapeHtml(e.note)}</div>` : ''}</td>
            <td class="num">${c.USD}</td><td class="num">${c.LBP}</td>
          </tr>`;
        }).join('')}
        ${total('total-row', 'Net total (incl. transfers)', balance, s.netUSD, s.netLBP)}
        ${s.transferCount
          ? total('sub-row', `Total transfers sent (${s.transferCount})`, balance, s.transferOutUSD, s.transferOutLBP)
            + total('sub-row', 'Total transfers received', balance, s.transferInUSD, s.transferInLBP)
          : ''}
      </tbody>
    </table>`;
}
