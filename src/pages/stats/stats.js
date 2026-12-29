import { MONTH_NAMES } from '../../state.js';
import { $, CURRENCIES, fmtByCurrency, fmtLBP, fmtUSD, isoLocal, todayISO } from '../../utils/format.js';
import { computeStats, filterEntries } from '../../domain/statistics.js';
import { icon } from '../../icons/icons.js';
import { emptyCardHtml } from '../overview/card-empty.js';
import { renderBreakdown } from './breakdown.js';
import { byAccountToNamed, changeHtml, habitsHtml, movedHtml } from './insights.js';
import { daysBetween, readPeriod, showCurrentPeriod, turnPeriod } from './period.js';
import { renderSummary } from './summary.js';
import { dayGroup, monthGroup, renderBarChart, weekGroup, yearGroup } from '../../components/bar-chart.js';
import { renderWeekdayBreakdown } from '../../components/charts.js';
import { setupJumpBar } from '../../components/jump-bar.js';
import { drawCharts } from '../../components/motion.js';
import { showFirst } from '../../components/show-all.js';
import { setupTurning } from '../../components/swipe.js';

// ---------- the Statistics page ----------
let scope = 'month';
let chosenStep = null; // how the money flow is grouped, once the person chose it

export function renderStats(){
  const period = readPeriod(scope);
  const statsOf = ({filter}) => computeStats(filterEntries(filter));
  const list = filterEntries(period.filter);
  const s = computeStats(list), before = statsOf(period.before);
  const today = todayISO();
  $('stats-now').hidden = period.start <= today && today <= period.end;
  renderSummary(period, s, before);

  const empty = !s.count;
  $('panel-stats').classList.toggle('is-empty', empty);
  $('stats-empty').hidden = !empty;
  $('stats-empty').innerHTML = !empty ? '' : emptyCardHtml({
    icon: 'stats', title: 'No entries for this period yet.', text: 'Choose another period above, or add an entry.', button: 'New entry', goto: 'add',
  });
  renderBreakdown($('stats-expenses'), s.expenseByCat, { word: 'spent', empty: 'No expenses in this period.' });
  renderBreakdown($('stats-income'), s.incomeByCat, { word: 'earned', empty: 'No income in this period.' });
  renderBreakdown($('stats-accounts'), byAccountToNamed(s.expenseByAccount), { word: 'spent', empty: 'No expenses in this period.' });
  renderFacts($('stats-habits'), habitsHtml(s, before, period.yearBefore && statsOf(period.yearBefore), list, period));
  renderFacts($('stats-moved'), movedHtml(s));
  $('stats-months-card').hidden = scope !== 'year' || empty;
  $('stats-months-card').innerHTML = scope === 'year' && !empty ? monthlyBreakdownTableHtml(period.filter.year) : '';

  const step = chosenStep || fittingStep(period);
  document.querySelectorAll('#stats-trend-toggle button').forEach(b=>b.classList.toggle('on', b.dataset.gran === step));
  CURRENCIES.forEach(currency => renderTrendChart(list, currency, step));
  renderWeekdayBreakdown(list);
  renderMonthOverMonth();
}

/* The first facts, and the rest behind a "Show all" button. */
function renderFacts(el, html){
  el.innerHTML = `<dl class="pairs cascade">${html}</dl>`;
  showFirst(el, [...el.firstElementChild.children], 6);
}

/* Another period: the rings and bars draw themselves again. */
function showPeriod(){
  renderStats();
  ['stats-expenses', 'stats-income', 'stats-accounts', 'stats-habits', 'stats-moved'].forEach(id => drawCharts($(id).parentElement));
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
    <div class="ov-head">
      <span class="ov-head__icon">${icon('entries')}</span>
      <div class="ov-head__words"><h2>Month-by-month — ${year}</h2></div>
    </div>
    <div class="table-scroll">
    <table class="report-table">
      <thead><tr><th>Month</th><th class="num">Income + Salary</th><th class="num">Expenses</th><th class="num">Transfers</th><th class="num">Net</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    </div>
  `;
}

// ---------- money flow (daily/weekly/monthly/yearly) ----------
/* Bars that suit the length of the period, until the person chooses. */
function fittingStep({start, end}){
  const days = daysBetween(start, end);
  return days <= 62 ? 'daily' : days <= 186 ? 'weekly' : 'monthly';
}
// One chart per currency, each with its own scale: LBP amounts run into the
// millions and would flatten the USD bars.
function renderTrendChart(list, currency, step){
  const spendable = list.filter(e=> e.type !== 'transfer' && (e.currency === 'USD' ? 'USD' : 'LBP') === currency);
  const buckets = {};
  spendable.forEach(e=>{
    const d = new Date(e.date+'T00:00:00');
    if(isNaN(d)) return; // a damaged date must not stop the page
    let key, group;
    if(step === 'daily'){
      key = e.date;
      group = dayGroup(d);
    } else if(step === 'weekly'){
      const wkStart = new Date(d); wkStart.setDate(wkStart.getDate() - (wkStart.getDay() + 6) % 7); // Monday, as on the calendars
      key = isoLocal(wkStart);
      group = weekGroup(wkStart);
    } else if(step === 'monthly'){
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
    series: [{kind:'inc', name:'Income + Salary'}, {kind:'exp', name:'Expenses'}, {kind:'net', name:'Net'}],
    currency,
  });
}

// ---------- this month beside last month, whatever period is chosen ----------
function renderMonthOverMonth(){
  const now = new Date(), last = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const statsOf = (d) => computeStats(filterEntries({year: d.getFullYear(), month: d.getMonth()}));
  const months = [now, last].map(d => ({ name: MONTH_NAMES[d.getMonth()], s: statsOf(d) }));
  const flows = [
    { kind: 'out', title: 'expenses', of: (s, c) => s['expense'+c] },
    { kind: 'in', title: 'income', of: (s, c) => s['income'+c] + s['salary'+c] },
  ];
  $('stats-mom-output').innerHTML = flows.map(({kind, title, of}) => `
    <section>
      <h3>${months[0].name} ${title}</h3>
      ${CURRENCIES.map(c => {
        const [current, previous] = months.map(m => of(m.s, c));
        const larger = Math.max(current, previous) || 1;
        return `<div class="versus__one">
          <div class="versus__head"><span class="stats-chip" translate="no">${c}</span>${changeHtml(current, previous, c, kind === 'in')}</div>
          ${months.map((m, i) => `
            <div class="versus__line${i ? ' versus__line--before' : ''}">
              <span>${m.name}</span><b>${fmtByCurrency(of(m.s, c), c)}</b>
              <span aria-hidden="true" class="track"><span class="fill" data-kind="${kind}" style="width:${(of(m.s, c) / larger * 100).toFixed(1)}%"></span></span>
            </div>`).join('')}
        </div>`;
      }).join('')}
    </section>`).join('');
}

const FIELDS = { day: ['stats-day'], month: ['stats-month'], year: ['stats-year'], range: ['stats-range-start', 'stats-range-end'] };

export function setupStats() {
  setupJumpBar($('stats-jump'));
  document.querySelectorAll('#stats-scope-toggle button').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      scope = btn.dataset.scope;
      chosenStep = null;
      btn.closest('.stats-period').dataset.scope = scope;
      document.querySelectorAll('#stats-scope-toggle button').forEach(b=>b.classList.toggle('on', b===btn));
      for(const [name, ids] of Object.entries(FIELDS)) ids.forEach(id => { $(id + '-wrap').style.display = name === scope ? '' : 'none'; });
      showPeriod();
    });
  });
  document.querySelectorAll('#stats-trend-toggle button').forEach(btn=>{
    btn.addEventListener('click', ()=>{ chosenStep = btn.dataset.gran; renderStats(); });
  });
  Object.values(FIELDS).flat().forEach(id => $(id).addEventListener('change', showPeriod));
  $('stats-prev').addEventListener('click', ()=>{ turnPeriod(scope, -1); showPeriod(); });
  $('stats-next').addEventListener('click', ()=>{ turnPeriod(scope, 1); showPeriod(); });
  $('stats-now').addEventListener('click', ()=>{ showCurrentPeriod(); showPeriod(); });
  setupTurning($('stats-sum'), $('stats-prev'), $('stats-next'));
}
