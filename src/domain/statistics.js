import { state } from '../state.js';
import { CURRENCIES, fmtByCurrency, fmtLBP, fmtUSD } from '../utils/format.js';
import { entryRate } from './exchange-rate.js';
import { escapeHtml } from '../utils/amount-input.js';
import { relLBP, relUSD } from './entry-amounts.js';

// ---------- filtering & stats computation ----------
export function filterEntries({year=null, month=null, day=null, start=null, end=null}={}){
  // Entry dates are stored as ISO 'YYYY-MM-DD' strings, so plain text comparison
  // is enough, and much faster than reading thousands of dates.
  const inYear = year === null ? '' : String(year).padStart(4, '0') + '-';
  const inMonth = month === null ? '' : String(month + 1).padStart(2, '0');
  return state.entries.filter(e=>{
    if(day) return e.date === day;
    if(start || end){
      if(start && e.date < start) return false;
      if(end && e.date > end) return false;
      return true;
    }
    return e.date.startsWith(inYear) && (!inMonth || e.date.slice(5, 7) === inMonth);
  });
}

export function computeStats(list){
  const s = {
    count: list.length,
    incomeUSD:0, incomeLBP:0,
    expenseUSD:0, expenseLBP:0,
    salaryUSD:0, salaryLBP:0,
    expenseCount:0, incomeCount:0, salaryCount:0, transferCount:0,
    // No prototype, so a category may be called "constructor" or "__proto__".
    expenseByCat:Object.create(null), incomeByCat:Object.create(null),
    expenseByAccount:Object.create(null), incomeByAccount:Object.create(null),
    // *RelUSD/*RelLBP totals are the mixed-currency-accurate figures: each
    // entry is converted using its OWN frozen rate (see relUSD()/relLBP())
    // and then summed, rather than summing raw USD+LBP first and applying
    // one rate at the end. This is what keeps combined totals correct
    // when entries were recorded at different exchange rates, in either
    // display currency.
    expenseRelUSD:0, incomeRelUSD:0, salaryRelUSD:0,
    expenseRelLBP:0, incomeRelLBP:0, salaryRelLBP:0,
    // Transfer flow per currency, tracked separately from income/expense
    // so the existing "Net" figure (used in Overview/Reports/footer)
    // keeps meaning exactly what it always has: income+salary-expense
    // for the period. transferOut/In are only consumed by the Profile
    // "balance still available" card below, where a USD⇄LBP exchange
    // SHOULD move money out of one currency's balance and into the
    // other's — that's the whole point of tracking exchanges.
    transferOutUSD:0, transferOutLBP:0, transferInUSD:0, transferInLBP:0,
    exchangeCount:0, // transfers that change currency (USD⇄LBP)
    // Every expense/income/salary entry carries its own frozen rate (the
    // rate typed into the form at the time it was recorded — see
    // entryRate() below). rateSamples collects those so a report can
    // show the rate(s) that were actually in effect for its period,
    // instead of today's rate.
    rateSamples:[],
    biggestExpense:null, biggestIncome:null,
    // The same per currency, in the amounts as entered, for pages that show USD and LBP apart.
    expenseCountIn:{USD:0, LBP:0},
    biggestExpenseIn:{USD:null, LBP:null}, biggestIncomeIn:{USD:null, LBP:null}
  };
  const keepBiggest = (byCurrency, key, e) => {
    if(!byCurrency[key] || e.amount > byCurrency[key].amount) byCurrency[key] = e;
  };
  list.forEach(e=>{
    const key = e.currency === 'USD' ? 'USD' : 'LBP';
    // Transfers move money between the user's own accounts — they're
    // neither income nor an expense, so they're tallied separately here
    // and never added to any income/expense/salary total or category/
    // account breakdown above.
    if(e.type === 'transfer'){
      s.transferCount++;
      s['transferOut'+key] += e.amount;
      const toKey = (e.toCurrency || e.currency) === 'USD' ? 'USD' : 'LBP';
      if(toKey !== key) s.exchangeCount++;
      s['transferIn'+toKey] += (e.toAmount != null ? e.toAmount : e.amount);
    } else if(e.type === 'expense'){
      s.rateSamples.push(entryRate(e));
      s['expense'+key] += e.amount;
      s.expenseRelUSD += relUSD(e);
      s.expenseRelLBP += relLBP(e);
      s.expenseCount++;
      s.expenseCountIn[key]++;
      keepBiggest(s.biggestExpenseIn, key, e);
      s.expenseByCat[e.category] = s.expenseByCat[e.category] || {USD:0,LBP:0,relUSD:0,relLBP:0};
      s.expenseByCat[e.category][key] += e.amount;
      s.expenseByCat[e.category].relUSD += relUSD(e);
      s.expenseByCat[e.category].relLBP += relLBP(e);
      const eAcc = e.accountId || '_none';
      s.expenseByAccount[eAcc] = s.expenseByAccount[eAcc] || {USD:0,LBP:0,relUSD:0,relLBP:0};
      s.expenseByAccount[eAcc][key] += e.amount;
      s.expenseByAccount[eAcc].relUSD += relUSD(e);
      s.expenseByAccount[eAcc].relLBP += relLBP(e);
      if(!s.biggestExpense || relUSD(e) > relUSD(s.biggestExpense)) s.biggestExpense = e;
    } else if(e.type === 'income'){
      s.rateSamples.push(entryRate(e));
      s['income'+key] += e.amount;
      s.incomeRelUSD += relUSD(e);
      s.incomeRelLBP += relLBP(e);
      s.incomeCount++;
      keepBiggest(s.biggestIncomeIn, key, e);
      s.incomeByCat[e.category] = s.incomeByCat[e.category] || {USD:0,LBP:0,relUSD:0,relLBP:0};
      s.incomeByCat[e.category][key] += e.amount;
      s.incomeByCat[e.category].relUSD += relUSD(e);
      s.incomeByCat[e.category].relLBP += relLBP(e);
      const iAcc = e.accountId || '_none';
      s.incomeByAccount[iAcc] = s.incomeByAccount[iAcc] || {USD:0,LBP:0,relUSD:0,relLBP:0};
      s.incomeByAccount[iAcc][key] += e.amount;
      s.incomeByAccount[iAcc].relUSD += relUSD(e);
      s.incomeByAccount[iAcc].relLBP += relLBP(e);
      if(!s.biggestIncome || relUSD(e) > relUSD(s.biggestIncome)) s.biggestIncome = e;
    } else if(e.type === 'salary'){
      s.rateSamples.push(entryRate(e));
      s['salary'+key] += e.amount;
      s.salaryRelUSD += relUSD(e);
      s.salaryRelLBP += relLBP(e);
      s.salaryCount++;
      keepBiggest(s.biggestIncomeIn, key, e);
      // Salary is income too: give it its own category row so "Top income
      // sources" and the income-by-category charts/tables don't report
      // "no income" for a period that only has salary.
      const salCat = e.category || 'Salary';
      s.incomeByCat[salCat] = s.incomeByCat[salCat] || {USD:0,LBP:0,relUSD:0,relLBP:0};
      s.incomeByCat[salCat][key] += e.amount;
      s.incomeByCat[salCat].relUSD += relUSD(e);
      s.incomeByCat[salCat].relLBP += relLBP(e);
      const sAcc = e.accountId || '_none';
      s.incomeByAccount[sAcc] = s.incomeByAccount[sAcc] || {USD:0,LBP:0,relUSD:0,relLBP:0};
      s.incomeByAccount[sAcc][key] += e.amount;
      s.incomeByAccount[sAcc].relUSD += relUSD(e);
      s.incomeByAccount[sAcc].relLBP += relLBP(e);
      if(!s.biggestIncome || relUSD(e) > relUSD(s.biggestIncome)) s.biggestIncome = e;
    }
  });
  // opNet* = income + salary − expenses only (no transfers).
  // transferNet* = money received minus money sent through transfers and
  // exchanges. Same-currency transfers cancel to zero; a USD⇄LBP exchange
  // moves value out of one currency and into the other.
  // net* now INCLUDES transfers/exchanges, so it matches real balances.
  s.opNetUSD = s.incomeUSD + s.salaryUSD - s.expenseUSD;
  s.opNetLBP = s.incomeLBP + s.salaryLBP - s.expenseLBP;
  s.transferNetUSD = s.transferInUSD - s.transferOutUSD;
  s.transferNetLBP = s.transferInLBP - s.transferOutLBP;
  s.netUSD = s.opNetUSD + s.transferNetUSD;
  s.netLBP = s.opNetLBP + s.transferNetLBP;
  // Balance including transfers/exchanges: same as Net, but also moves
  // money out of the sent currency and into the received currency for
  // every transfer — so converting USD to LBP (at whatever real rate you
  // got) shows up as less USD and more LBP left, exactly like it would
  // in real life. Same-currency transfers cancel out to zero, same as
  // before.
  s.balanceUSD = s.netUSD;
  s.balanceLBP = s.netLBP;
  // Rate range actually used across this period's entries — min/max/avg,
  // computed fresh from rateSamples so it always reflects real entries,
  // never today's default.
  if(s.rateSamples.length){
    s.rateMin = s.rateSamples.reduce((a,b)=> Math.min(a,b));
    s.rateMax = s.rateSamples.reduce((a,b)=> Math.max(a,b));
    s.rateAvg = s.rateSamples.reduce((a,b)=>a+b,0) / s.rateSamples.length;
  } else {
    s.rateMin = s.rateMax = s.rateAvg = null;
  }
  // Avg expense per transaction, and a rough combined savings rate — both
  // computed from the per-entry relUSD sums above, so mixed-currency
  // entries recorded at different rates are still averaged/compared
  // accurately.
  const relExpenseTotal = s.expenseRelUSD;
  const relInflowTotal = s.incomeRelUSD + s.salaryRelUSD;
  s.avgExpenseRel = s.expenseCount ? relExpenseTotal / s.expenseCount : 0;
  s.savingsRatePct = relInflowTotal > 0 ? Math.round(((relInflowTotal - relExpenseTotal) / relInflowTotal) * 100) : null;
  return s;
}

export function statBoxesHtml(s){
  const averageExpense = CURRENCIES.map(c => fmtByCurrency(s.expenseCountIn[c] ? s['expense'+c] / s.expenseCountIn[c] : 0, c)).join('<br>');
  const biggestHtml = (byCurrency) => CURRENCIES.map(c => byCurrency[c]).filter(Boolean)
    .map(e => `${fmtByCurrency(e.amount, e.currency)}<br><span class="val-note" data-saved>${escapeHtml(e.category)}</span>`)
    .join('<br>') || '—';
  return `
    <div class="stat-grid">
      <div class="stat-box income"><div class="lbl">Income</div><div class="val">${fmtUSD(s.incomeUSD)}<br>${fmtLBP(s.incomeLBP)}</div></div>
      <div class="stat-box salary"><div class="lbl">Salary</div><div class="val">${fmtUSD(s.salaryUSD)}<br>${fmtLBP(s.salaryLBP)}</div></div>
      <div class="stat-box expense"><div class="lbl">Expenses</div><div class="val">${fmtUSD(s.expenseUSD)}<br>${fmtLBP(s.expenseLBP)}</div></div>
      <div class="stat-box"><div class="lbl">Net (incl. transfers)</div><div class="val">${fmtUSD(s.netUSD)}<br>${fmtLBP(s.netLBP)}</div></div>
    </div>
    <div class="stat-grid">
      <div class="stat-box transfer"><div class="lbl">Transfers &amp; exchanges</div><div class="val">${s.transferCount} <span class="val-note">(${s.transferCount - s.exchangeCount} transfer${s.transferCount - s.exchangeCount === 1 ? '' : 's'} · ${s.exchangeCount} exchange${s.exchangeCount === 1 ? '' : 's'})</span></div></div>
      <div class="stat-box transfer"><div class="lbl">Total sent</div><div class="val">${fmtUSD(s.transferOutUSD)}<br>${fmtLBP(s.transferOutLBP)}</div></div>
      <div class="stat-box transfer"><div class="lbl">Total received</div><div class="val">${fmtUSD(s.transferInUSD)}<br>${fmtLBP(s.transferInLBP)}</div></div>
      <div class="stat-box transfer"><div class="lbl">Transfer net</div><div class="val">${fmtUSD(s.transferNetUSD)}<br>${fmtLBP(s.transferNetLBP)}</div></div>
    </div>
    <div class="stat-grid">
      <div class="stat-box"><div class="lbl">Transactions</div><div class="val">${s.count} <span class="val-note">(${s.expenseCount} exp · ${s.incomeCount} inc · ${s.salaryCount} sal${s.transferCount ? ' · ' + s.transferCount + ' trf' : ''})</span></div></div>
      <div class="stat-box expense"><div class="lbl">Avg expense</div><div class="val">${averageExpense}</div></div>
      <div class="stat-box expense"><div class="lbl">Biggest expense</div><div class="val">${biggestHtml(s.biggestExpenseIn)}</div></div>
      <div class="stat-box income"><div class="lbl">Biggest income</div><div class="val">${biggestHtml(s.biggestIncomeIn)}</div></div>
      <div class="stat-box"><div class="lbl">Savings rate</div><div class="val">${s.savingsRatePct === null ? '—' : s.savingsRatePct + '%'}</div></div>
    </div>
  `;
}
