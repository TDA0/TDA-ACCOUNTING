import { setupTurning } from '../../components/swipe.js';
import { MONTH_NAMES } from '../../state.js';
import { $, fmtLBP, fmtUSD, todayISO } from '../../utils/format.js';
import { filterEntries } from '../../domain/statistics.js';
import { moneyTotals } from '../../domain/period-totals.js';

// ---------- statistics: calendar overview ----------
const YEAR_GRID_SIZE = 12;
const calState = { scope:'day', year: new Date().getFullYear(), month: new Date().getMonth(), yearRangeStart: new Date().getFullYear() - 5 };

// Both currencies stand next to each other as they were recorded. Nothing here
// is converted, and dollars and pounds are never added together.
const CURRENCIES = ['usd', 'lbp'];
const fmt = (n, currency) => currency === 'usd' ? fmtUSD(n) : fmtLBP(n);

/* What came in and went out in a period. The two are never taken from each
   other, and transfers only move the user's own money, so they are in neither. */
function calPeriod(period){
  const list = filterEntries(period);
  return { count: list.length, ...moneyTotals(list) };
}

function calFmt(n, currency){
  // Compact formatting so large totals still fit inside a small
  // calendar cell (e.g. 1,500,000 LBP -> 1.5M LBP).
  const usd = currency === 'usd';
  for(const [size, unit] of [[1e9,'B'],[1e6,'M'],[1e3,'K']]){
    // What would be written as 1000 of a unit is 1 of the next.
    if(n < (unit === 'K' ? size : size*0.9995)) continue;
    const digits = usd ? (n >= size*9.95 ? 0 : 1) : n >= size*100 ? 0 : (n >= size*10 || unit === 'K') ? 1 : 2;
    return (usd ? '$' : '') + (n/size).toFixed(digits).replace(/\.0+$/,'') + unit + (usd ? '' : ' LBP');
  }
  return fmt(n, currency);
}

// Where there is no room, cents and the word LBP are left out (see .cents and
// .unit), but never the cents of a small amount: $0.50 would read as $0.
function calAmountHtml(n, currency, sign, kind){
  if(!n) return '';
  let text = calFmt(n, currency).replace(' LBP', '<span class="unit"> LBP</span>');
  if(n >= 10) text = text.replace(/\.\d\d(?=<|$)/, '<span class="cents">$&</span>');
  return `<span class="cv ${kind}" dir="ltr">${sign}${text}</span>`;
}
// A dash marks a period that only has transfers.
const calAmountsHtml = (p) => CURRENCIES.map(c => calAmountHtml(p.income[c], c, '+', 'pos')).join('')
  + CURRENCIES.map(c => calAmountHtml(p.expense[c], c, '-', 'neg')).join('') || '<span class="cv zero">—</span>';

function calLineHtml(label, amounts, kind){
  const amountsHtml = CURRENCIES.map(c => `<span class="cal-sum-amt${amounts[c] ? ' ' + kind : ''}">${fmt(amounts[c], c)}</span>`).join('');
  return `<div class="cal-sum"><span>${label}</span><span class="cal-sum-amts">${amountsHtml}</span></div>`;
}

function showCalendarDetail(title, p){
  const detail = $('cal-day-detail');
  detail.classList.add('filled');
  detail.innerHTML = `
    <div>
      <div class="cdd-date">${title}</div>
      <div class="cdd-meta">${p.count} ${p.count === 1 ? 'entry' : 'entries'}</div>
    </div>
    <div class="cal-sums">${calLineHtml('Income', p.income, 'pos')}${calLineHtml('Expenses', p.expense, 'neg')}</div>
    ${p.transfers ? `<div class="cdd-meta cdd-note">${p.transfers} ${p.transfers === 1 ? 'transfer' : 'transfers'}, not counted as income or expense</div>` : ''}
  `;
}

/* Draws the grid and returns the totals of all its periods. Each cell is
   { period, name, title, now }: what to add up, its name in the grid and in full,
   and whether it is the current one. */
function drawCalendar(cells, { gridClass, cellClass, nameClass, nowClass, before = '', after = '' }){
  const periods = cells.map(c => calPeriod(c.period));
  const cellsHtml = cells.map((c, i) => {
    const hasData = periods[i].count > 0;
    return `
      <div class="${cellClass}${hasData ? ' has-data' : ''}${c.now ? ' ' + nowClass : ''}" data-i="${i}"${c.period.day ? ` data-date="${c.period.day}"` : ''}${hasData ? ' role="button" tabindex="0"' : ''}>
        <span class="${nameClass}">${c.name}</span>
        ${hasData ? calAmountsHtml(periods[i]) : ''}
      </div>`;
  }).join('');
  const wrap = $('cal-grid-wrap');
  const hasLBP = periods.some(p => p.income.lbp || p.expense.lbp);
  wrap.innerHTML = `<div class="${gridClass}">${before}${cellsHtml}${after}</div>
    ${hasLBP ? '<p class="cal-unit-note">Amounts with $ are USD, the others are LBP</p>' : ''}`;
  wrap.querySelectorAll('.has-data').forEach(cell=>{
    cell.addEventListener('click', ()=>{
      wrap.querySelectorAll('.selected').forEach(c=>c.classList.remove('selected'));
      cell.classList.add('selected');
      showCalendarDetail(cells[cell.dataset.i].title, periods[cell.dataset.i]);
    });
  });
  const totalOf = (kind) => Object.fromEntries(CURRENCIES.map(c => [c, periods.reduce((sum, p) => sum + p[kind][c], 0)]));
  return { income: totalOf('income'), expense: totalOf('expense') };
}

function renderCalendarDayGrid(){
  const y = calState.year, m = calState.month;
  const startOffset = (new Date(y, m, 1).getDay() + 6) % 7; // Monday first, like the activity calendar
  const daysInMonth = new Date(y, m+1, 0).getDate();
  const todayStr = todayISO();
  const empty = (n) => '<div class="cal-cell empty"></div>'.repeat(n);
  $('cal-title').textContent = MONTH_NAMES[m] + ' ' + y;
  const days = Array.from({length: daysInMonth}, (_, i) => {
    const day = `${y}-${String(m+1).padStart(2,'0')}-${String(i+1).padStart(2,'0')}`;
    const title = new Date(day + 'T00:00:00').toLocaleDateString('en-US', {weekday:'long', month:'long', day:'numeric', year:'numeric'});
    return { period: {day}, name: i+1, title, now: day === todayStr };
  });
  return drawCalendar(days, {
    gridClass: 'cal-grid', cellClass: 'cal-cell', nameClass: 'cn', nowClass: 'today',
    before: ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(w=>`<div class="cal-weekday">${w}</div>`).join('') + empty(startOffset),
    after: empty((7 - (startOffset + daysInMonth) % 7) % 7),
  });
}

const PERIOD_CELLS = { gridClass: 'cal-month-grid', cellClass: 'cal-month-cell', nameClass: 'cmn', nowClass: 'current' };

function renderCalendarMonthGrid(){
  const y = calState.year, now = new Date();
  $('cal-title').textContent = 'Year ' + y;
  return drawCalendar(MONTH_NAMES.map((name, m) => ({
    period: {year:y, month:m}, name: name.slice(0,3), title: `${name} ${y}`, now: y === now.getFullYear() && m === now.getMonth(),
  })), PERIOD_CELLS);
}

function renderCalendarYearGrid(){
  const startY = calState.yearRangeStart, thisYear = new Date().getFullYear();
  $('cal-title').textContent = startY + '–' + (startY + YEAR_GRID_SIZE - 1);
  return drawCalendar(Array.from({length: YEAR_GRID_SIZE}, (_, i) => startY + i).map(y => ({
    period: {year:y}, name: y, title: 'Year ' + y, now: y === thisYear,
  })), PERIOD_CELLS);
}

export function renderCalendar(){
  const detail = $('cal-day-detail');
  detail.classList.remove('filled');
  const hint = calState.scope === 'day' ? 'Tap any day to see its income and expenses'
    : calState.scope === 'month' ? 'Tap any month to see its income and expenses'
    : 'Tap any year to see its income and expenses';
  detail.innerHTML = `<span class="cdd-label">${hint}</span>`;
  const total = calState.scope === 'day' ? renderCalendarDayGrid()
    : calState.scope === 'month' ? renderCalendarMonthGrid()
    : renderCalendarYearGrid();
  $('cal-totals').innerHTML = calLineHtml('Total income', total.income, 'pos') + calLineHtml('Total expenses', total.expense, 'neg');
}

export function setupCalendarOverview() {
  $('cal-prev').addEventListener('click', ()=>{
    if(calState.scope === 'day'){
      calState.month -= 1;
      if(calState.month < 0){ calState.month = 11; calState.year -= 1; }
    } else if(calState.scope === 'month'){
      calState.year -= 1;
    } else {
      calState.yearRangeStart -= YEAR_GRID_SIZE;
    }
    renderCalendar();
  });
  $('cal-next').addEventListener('click', ()=>{
    if(calState.scope === 'day'){
      calState.month += 1;
      if(calState.month > 11){ calState.month = 0; calState.year += 1; }
    } else if(calState.scope === 'month'){
      calState.year += 1;
    } else {
      calState.yearRangeStart += YEAR_GRID_SIZE;
    }
    renderCalendar();
  });
  // After the month is drawn, so its new height is known.
  setupTurning($('cal-grid-wrap'), $('cal-prev'), $('cal-next'));
  document.querySelectorAll('#cal-scope-toggle button').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      calState.scope = btn.dataset.calscope;
      document.querySelectorAll('#cal-scope-toggle button').forEach(b=>b.classList.toggle('on', b===btn));
      renderCalendar();
    });
  });
}
