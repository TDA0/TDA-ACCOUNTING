import { setupTurning } from '../../components/swipe.js';
import { showFigure } from '../../components/counting.js';
import { drawCharts, scrollStyle, unfold } from '../../components/motion.js';
import { shortenLists } from '../../components/show-all.js';
import { MONTH_NAMES } from '../../state.js';
import { $, fmtLBP, fmtUSD, todayISO } from '../../utils/format.js';
import { filterEntries } from '../../domain/statistics.js';
import { moneyTotals } from '../../domain/period-totals.js';
import { detailElement } from './calendar-detail.js';

// ---------- statistics: calendar overview ----------
const YEAR_GRID_SIZE = 12;
// open: the title of the day, month or year whose details are shown. It stays open when the page is drawn again.
const calState = { scope:'day', year: new Date().getFullYear(), month: new Date().getMonth(), yearRangeStart: new Date().getFullYear() - 5, open: null };
const HINTS = {
  day: 'Tap any day to see its income and expenses',
  month: 'Tap any month to see its income and expenses',
  year: 'Tap any year to see its income and expenses',
};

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

const WHOLE_BELOW = 1e5; // USD that a month or a year has room to write in full
function calFmt(n, currency, roomy){
  // Compact formatting so large totals still fit inside a small
  // calendar cell (e.g. 1,500,000 LBP -> 1.5M LBP).
  const usd = currency === 'usd';
  if(usd && roomy && n < WHOLE_BELOW) return fmt(n, currency);
  for(const [size, unit] of [[1e9,'B'],[1e6,'M'],[1e3,'K']]){
    // What would be written as 1000 of a unit is 1 of the next.
    if(n < (unit === 'K' ? size : size*0.9995)) continue;
    const digits = usd ? (n >= size*9.95 ? 0 : 1) : n >= size*100 ? 0 : (n >= size*10 || unit === 'K') ? 1 : 2;
    return (usd ? '$' : '') + (n/size).toFixed(digits).replace(/\.0+$/,'') + unit + (usd ? '' : ' LBP');
  }
  return fmt(n, currency);
}

// In a day there is no room for cents and the word LBP (see .cents and .unit),
// but the cents of a small amount always stay: $0.50 would read as $0.
function calAmountHtml(n, currency, sign, roomy){
  if(!n) return '';
  let text = calFmt(n, currency, roomy).replace(' LBP', '<span class="unit"> LBP</span>');
  if(n >= 10) text = text.replace(/\.\d\d(?=<|$)/, '<span class="cents">$&</span>');
  return `<span class="cv" dir="ltr">${sign}${text}</span>`;
}
function calFlowHtml(amounts, sign, kind, roomy){
  const html = CURRENCIES.map(c => calAmountHtml(amounts[c], c, sign, roomy)).join('');
  return html && `<span class="cal-flow cal-flow--${kind}">${html}</span>`;
}
// A dash marks a period that only has transfers.
const calAmountsHtml = (p, roomy) => calFlowHtml(p.income, '+', 'in', roomy) + calFlowHtml(p.expense, '-', 'out', roomy) || '<span class="cv zero">—</span>';

function closeDetail(){
  calState.open = null;
  $('cal-day-detail')?.remove();
  const cell = $('cal-grid-wrap').querySelector('.selected');
  cell?.classList.remove('selected');
  cell?.setAttribute('aria-expanded', 'false');
  return cell;
}

/* The details follow the pressed cell, and the grid puts them below its whole row. */
function openDetail(el, cell, totals){
  closeDetail();
  calState.open = cell.title;
  el.classList.add('selected');
  el.setAttribute('aria-expanded', 'true');
  const { day, year, month } = cell.period;
  const detail = detailElement({
    cell, totals,
    entries: day && filterEntries({ day }),
    inside: day ? '' : month === undefined ? 'See each month' : 'See each day',
  });
  el.after(detail);
  detail.querySelector('[data-cal-close]').addEventListener('click', () => closeDetail()?.focus({ preventScroll: true }));
  detail.querySelector('[data-cal-inside]')?.addEventListener('click', () => {
    calState.year = year;
    if(month !== undefined) calState.month = month;
    chooseScope(month === undefined ? 'month' : 'day');
    $('stats-part-calendar').scrollIntoView({ behavior: scrollStyle(), block: 'start' });
  });
  return detail;
}

function pressCell(el, cell, totals){
  if(calState.open === cell.title){ closeDetail(); return; }
  shortenLists($('cal-grid-wrap'));
  // Closing the one before may pull the page up: the pressed cell stays under the finger.
  const top = el.getBoundingClientRect().top;
  const detail = openDetail(el, cell, totals);
  window.scrollBy({ top: el.getBoundingClientRect().top - top, behavior: 'instant' });
  detail.scrollIntoView({ behavior: scrollStyle(), block: 'nearest' });
  unfold(detail, getComputedStyle(el.parentElement).rowGap);
}

/* Draws the grid and returns the totals of all its periods. Each cell is
   { period, name, title, now }: what to add up, its name in the grid and in full,
   and whether it is the current one. */
function drawCalendar(cells, { gridClass, cellClass, nameClass, nowClass, before = '', after = '' }){
  const periods = cells.map(c => calPeriod(c.period));
  const cellsHtml = cells.map((c, i) => {
    const hasData = periods[i].count > 0;
    return `
      <div class="${cellClass}${hasData ? ' has-data' : ''}${c.now ? ' ' + nowClass : ''}" data-i="${i}"${c.period.day ? ` data-date="${c.period.day}"` : ''}${hasData ? ' role="button" tabindex="0" aria-expanded="false"' : ''}>
        <span class="${nameClass}">${c.name}</span>
        ${hasData ? calAmountsHtml(periods[i], !c.period.day) : ''}
      </div>`;
  }).join('');
  const wrap = $('cal-grid-wrap');
  wrap.innerHTML = `<div class="${gridClass}">${before}${cellsHtml}${after}</div>`;
  let opened = false;
  wrap.querySelectorAll('.has-data').forEach(el => {
    const cell = cells[el.dataset.i], totals = periods[el.dataset.i];
    el.addEventListener('click', () => pressCell(el, cell, totals));
    if(cell.title === calState.open){ openDetail(el, cell, totals); opened = true; }
  });
  if(!opened) calState.open = null;
  const totalOf = (kind) => Object.fromEntries(CURRENCIES.map(c => [c, periods.reduce((sum, p) => sum + p[kind][c], 0)]));
  return { count: periods.reduce((sum, p) => sum + p.count, 0), income: totalOf('income'), expense: totalOf('expense') };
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

const DRAW = { day: renderCalendarDayGrid, month: renderCalendarMonthGrid, year: renderCalendarYearGrid };

export function renderCalendar(){
  const { scope, year, month, yearRangeStart } = calState;
  const total = DRAW[scope]();
  for(const kind of ['income', 'expense']) for(const c of CURRENCIES){
    const el = $(`cal-${kind}-${c}`);
    el.classList.toggle('is-zero', !total[kind][c]);
    showFigure(el, fmt(total[kind][c], c));
  }
  $('cal-count').textContent = `${total.count} ${total.count === 1 ? 'entry' : 'entries'}`;
  const now = new Date(), thisYear = now.getFullYear();
  $('cal-now').textContent = scope === 'day' ? 'This month' : 'This year';
  $('cal-now').hidden = scope === 'day' ? year === thisYear && month === now.getMonth()
    : scope === 'month' ? year === thisYear
    : yearRangeStart <= thisYear && thisYear < yearRangeStart + YEAR_GRID_SIZE;
  $('cal-hint').innerHTML = `<span>${HINTS[scope]}</span>`
    + (scope === 'day' && (total.income.lbp || total.expense.lbp) ? '. <span class="cal-unit-note">Amounts with $ are USD, the others are LBP</span>' : '');
}

function chooseScope(scope){
  calState.scope = scope;
  calState.open = null;
  document.querySelectorAll('#cal-scope-toggle button').forEach(b => {
    b.classList.toggle('on', b.dataset.calscope === scope);
    b.setAttribute('aria-pressed', String(b.dataset.calscope === scope));
  });
  renderCalendar();
  drawCharts($('cal-grid-wrap'));
}

function turn(by){
  calState.open = null;
  if(calState.scope === 'day'){
    const to = new Date(calState.year, calState.month + by, 1);
    calState.year = to.getFullYear();
    calState.month = to.getMonth();
  } else if(calState.scope === 'month') calState.year += by;
  else calState.yearRangeStart += by * YEAR_GRID_SIZE;
  renderCalendar();
}

export function setupCalendarOverview() {
  $('cal-prev').addEventListener('click', () => turn(-1));
  $('cal-next').addEventListener('click', () => turn(1));
  // After the month is drawn, so its new height is known.
  setupTurning($('cal-grid-wrap'), $('cal-prev'), $('cal-next'));
  $('cal-now').addEventListener('click', () => {
    const now = new Date();
    Object.assign(calState, { year: now.getFullYear(), month: now.getMonth(), yearRangeStart: now.getFullYear() - 5 });
    chooseScope(calState.scope);
    $('cal-next').focus({ preventScroll: true }); // the button that was pressed is gone
  });
  document.querySelectorAll('#cal-scope-toggle button').forEach(btn => btn.addEventListener('click', () => chooseScope(btn.dataset.calscope)));
}
