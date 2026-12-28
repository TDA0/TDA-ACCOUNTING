// The lists and highlights of the month on the Overview page.
import { showFirst } from '../../components/show-all.js';
import { relUSD } from '../../domain/entry-amounts.js';
import { computeStats, filterEntries } from '../../domain/statistics.js';
import { icon } from '../../icons/icons.js';
import { state } from '../../state.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { $, fmtLBP, fmtUSD, isoLocal } from '../../utils/format.js';
import { pctChangeHtml } from '../stats/insights.js';
import { emptyCardHtml } from './card-empty.js';
import { amountsHtml } from './spending-card.js';

function currentStreakDays(){
  const datesWithEntries = new Set(state.entries.map(e=>e.date));
  let streak = 0;
  const d = new Date();
  // Nothing entered yet today doesn't break a streak that was alive yesterday.
  if(!datesWithEntries.has(isoLocal(d))) d.setDate(d.getDate()-1);
  while(true){
    const iso = isoLocal(d);
    if(datesWithEntries.has(iso)){ streak++; d.setDate(d.getDate()-1); } else break;
  }
  return streak;
}

// The largest sources of income, each with a bar relative to the largest.
export function renderIncomeSources(byCat){
  const list = $('ov-top-income');
  const ranked = Object.keys(byCat).map(name => ({ name, ...byCat[name] })).sort((a,b)=> b.relUSD - a.relUSD);
  if(!ranked.length){
    list.innerHTML = '<div class="empty">No income logged this month yet.</div>';
    return;
  }
  const max = Math.max(1, ranked[0].relUSD);
  list.innerHTML = ranked.map(r => `
    <div class="cat-bar-row">
      <div class="cbl"><span data-saved>${escapeHtml(r.name)}</span><span class="cbl-amount">${amountsHtml(r)}</span></div>
      <div class="track"><div class="fill" data-kind="in" style="width:${Math.round((r.relUSD / max) * 100)}%;"></div></div>
    </div>`).join('');
  showFirst(list, [...list.children], 5);
}

const fact = (label, value, kind = '') => `<div class="fact${kind && ` fact--${kind}`}"><dt>${label}</dt><dd>${value}</dd></div>`;
const amountOf = (e) => (e.currency === 'USD' ? fmtUSD(e.amount) : fmtLBP(e.amount));
const bothAmounts = (usd, lbp) => `<span>${fmtUSD(usd)}</span> <span>${fmtLBP(lbp)}</span>`;
const biggest = (e) => (e ? `<span>${amountOf(e)}</span> <small data-saved>${escapeHtml(e.category)}</small>` : '—');

// The days of the month with the most spending and the most income: [ISO date, amount in USD].
function notableDays(list){
  const out = new Map(), into = new Map();
  for(const e of list){
    const days = e.type === 'expense' ? out : e.type === 'transfer' ? null : into;
    days?.set(e.date, (days.get(e.date) || 0) + relUSD(e));
  }
  return [out, into].map(days => [...days].sort((a, b) => b[1] - a[1])[0]);
}
function dayHtml(day){
  if(!day || day[1] <= 0) return '—';
  const name = new Date(day[0] + 'T00:00:00').toLocaleDateString('en-US', {month:'short', day:'numeric'});
  return `<span>${name}</span> <small>≈ ${fmtUSD(day[1])}</small>`;
}

/* The two lists of facts of the month. month and before are the statistics of this month
   and the one before it, year those of this year. */
export function renderMonthFacts({ now, list, month, before, year }){
  const today = isoLocal(now);
  const weekStart = isoLocal(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6));
  const todayS = computeStats(filterEntries({day: today}));
  const weekS = computeStats(filterEntries({start: weekStart, end: today}));
  const spent = month.expenseRelUSD;
  const daily = spent / now.getDate();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const spendingDays = new Set(list.filter(e => e.type === 'expense').map(e => e.date)).size;
  const streak = currentStreakDays();
  const [dearest, richest] = notableDays(list);
  $('ov-insights').innerHTML = [
    fact('Spent today', bothAmounts(todayS.expenseUSD, todayS.expenseLBP), 'out'),
    fact('Last 7 days', `≈ ${fmtUSD(weekS.expenseRelUSD)}`, 'out'),
    fact('Avg daily spend (this month)', `≈ ${fmtUSD(daily)}`, 'out'),
    fact('Projected month-end spend', `≈ ${fmtUSD(daily * daysInMonth)}`, 'out'),
    fact('Spend vs last month', pctChangeHtml(spent, before.expenseRelUSD)),
    fact('Biggest expense', biggest(month.biggestExpense), 'out'),
    fact('Highest spending day', dayHtml(dearest), 'out'),
  ].join('');
  $('ov-momentum').innerHTML = [
    fact('Savings rate (this month)', month.savingsRatePct === null ? '—' : month.savingsRatePct + '%'),
    fact('Biggest income', biggest(month.biggestIncome), 'in'),
    fact('Highest income day', dayHtml(richest), 'in'),
    fact(`${now.getFullYear()} net so far`, bothAmounts(year.netUSD, year.netLBP)),
    fact('Days with spending', `<bdi dir="ltr">${spendingDays} / ${daysInMonth}</bdi>`),
    fact('Logging streak', `${streak} day${streak === 1 ? '' : 's'}`),
  ].join('');
}

const ENTRY_ICON = { expense: 'out', transfer: 'move' };
function dayName(iso, now){
  const day = new Date(iso + 'T00:00:00');
  if(iso === isoLocal(now)) return 'Today';
  if(iso === isoLocal(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return 'Yesterday';
  if(Number.isNaN(day.getTime())) return iso;
  return day.toLocaleDateString('en-US', {month:'short', day:'numeric', ...(day.getFullYear() === now.getFullYear() ? {weekday:'short'} : {year:'numeric'})});
}
export function renderRecentEntries(now){
  const recent = state.entries.slice().sort((a,b)=> b.date.localeCompare(a.date) || b.id.localeCompare(a.id)).slice(0,6);
  $('ov-recent').innerHTML = recent.length === 0
    ? emptyCardHtml({ icon: 'entries', title: 'Nothing logged yet.', text: 'Your latest income and expenses will be listed here.', button: 'New entry', goto: 'add' })
    : recent.map(e => {
      const kind = e.type === 'expense' ? 'out' : e.type === 'transfer' ? 'move' : 'in';
      return `
      <div class="ov-entry ov-entry--${kind}">
        <span class="ov-entry__icon">${icon(ENTRY_ICON[e.type] || 'in')}</span>
        <div class="ov-entry__what">
          <strong data-saved>${escapeHtml(e.category)}</strong>
          <b class="ov-entry__amount">${kind === 'out' ? '-' : kind === 'in' ? '+' : ''}${amountOf(e)}</b>
          <span class="ov-entry__sub"><span>${escapeHtml(e.type)}</span> · <span>${escapeHtml(dayName(e.date, now))}</span></span>
        </div>
      </div>`;
    }).join('');
}
