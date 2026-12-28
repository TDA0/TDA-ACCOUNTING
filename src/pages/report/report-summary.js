// The green card beside the settings: the report to generate, a drawing of its
// paper and the parts it will have.
import { showFigure } from '../../components/counting.js';
import { drawCharts, play } from '../../components/motion.js';
import { billInPeriod, billsActiveAsOf } from '../../domain/bill-periods.js';
import { filterEntries } from '../../domain/statistics.js';
import { icon } from '../../icons/icons.js';
import { MONTH_NAMES, state } from '../../state.js';
import { $, todayISO } from '../../utils/format.js';

const NAMES = { financial: 'Financial report', activity: 'Calendar & Activity report', combined: 'Combined report' };

const isComplete = ({ scope, year, month, months }) => scope === 'all' || (scope === 'month' ? month !== undefined : !!year && (scope === 'year' || months.length > 0));

function periodWords({ scope, year, month, months }){
  if(scope === 'all') return 'All time';
  if(scope === 'month') return month === undefined ? 'Pick a month' : MONTH_NAMES[month] + ' ' + year;
  if(!year) return 'Enter a year';
  if(scope === 'year') return 'Full year ' + year;
  if(!months.length) return 'Select at least one month of ' + year;
  return months.length + (months.length === 1 ? ' month' : ' months') + ' of ' + year;
}

function countEntries({ scope, year, month, months }){
  if(scope === 'all') return state.entries.length;
  if(scope === 'multi') return months.reduce((n, m) => n + filterEntries({ year, month: m }).length, 0);
  return filterEntries({ year, month: scope === 'month' ? month : null }).length;
}

/* The titles of the parts, in the order report.js puts them together. */
export function partsOfReport(period){
  const { type, scope, year, month } = period;
  const money = type !== 'activity', activity = type !== 'financial';
  const byMonth = scope === 'multi' || scope === 'year';
  const reported = scope === 'month' ? `${year}-${String(month + 1).padStart(2, '0')}` : String(year);
  const hasBills = scope === 'all' ? billsActiveAsOf(todayISO()).length > 0
    : scope !== 'multi' && state.bills.some(b => billInPeriod(b, reported));
  return [
    [money, 'Financial summary'],
    [money && state.accounts.length > 0, 'Accounts'],
    [money && byMonth, 'Statistics by month'],
    [money && scope === 'all' && state.entries.length > 0, 'Statistics by year'],
    [scope === 'multi', 'Detail per month'],
    [money && scope !== 'multi', 'By category'],
    [money && scope === 'month', 'All transactions'],
    [money && hasBills, 'Bills'],
    [activity && scope === 'month', 'Monthly calendar'],
    [activity, 'Activity summary'],
    [state.birthdays.length > 0 && (scope !== 'all' || state.entries.length > 0), 'Birthdays'],
  ].filter(([isIn]) => isIn).map(([, title]) => title);
}

// ---------- the drawing of the paper ----------
const times = (n, html) => Array.from({ length: n }, (_, i) => html(i)).join('');
const TILES = `<div class="rep-sheet__tiles">${times(3, () => '<i></i>')}</div>`;
const CHART = `<div class="rep-sheet__chart">${[45, 70, 38, 86, 60, 100, 74, 52].map(h => `<i style="--h: ${h}%"></i>`).join('')}</div>`;
const ROWS = `<div class="rep-sheet__rows">${times(4, () => '<i></i>')}</div>`;
const CALENDAR = `<div class="rep-sheet__days">${times(35, i => `<i${[3, 8, 12, 17, 24, 26, 31].includes(i) ? ' class="has"' : ''}></i>`)}</div>`;
const DRAWING = { financial: TILES + CHART + ROWS, activity: CALENDAR + TILES + ROWS, combined: TILES + CHART + CALENDAR };

function drawSheet({ type, landscape }){
  const sheet = $('rep-sheet'), body = $('rep-sheet-body');
  const isTurned = sheet.classList.contains('is-wide') !== landscape;
  if(isTurned){
    const { width, height } = getComputedStyle(sheet);
    sheet.classList.toggle('is-wide', landscape);
    const side = landscape ? -1 : 1;
    play(sheet, [{ width, height, rotate: `${side * 8}deg` }, { rotate: `${side * -3}deg`, offset: 0.7 }, {}], { duration: 620 });
  }
  if(body.dataset.type === type) return;
  body.dataset.type = type;
  body.innerHTML = DRAWING[type];
  drawCharts(sheet);
}

// ---------- the words ----------
/* Writes new words, which rise into place. */
function say(el, words){
  if(el.dataset.words === words) return;
  el.dataset.words = words;
  el.textContent = words;
  if(el.getClientRects().length) play(el, [{ opacity: 0, translate: '0 8px' }, {}], { duration: 300 });
}

export function showSummary(period){
  const isReady = isComplete(period);
  say($('rep-name'), NAMES[period.type]);
  say($('rep-period'), periodWords(period));
  const hasCount = isReady && period.type !== 'activity';
  $('rep-count').hidden = !hasCount;
  if(hasCount){
    const n = countEntries(period);
    showFigure($('rep-count'), n + (n === 1 ? ' entry' : ' entries'));
  }
  $('rep-paper-words').textContent = period.landscape ? 'A4 Landscape' : 'A4 Portrait';
  drawSheet(period);

  const parts = isReady ? partsOfReport(period) : [], list = $('rep-contents');
  $('rep-inside').hidden = !parts.length;
  if(list.dataset.parts === parts.join()) return;
  const before = (list.dataset.parts || '').split(',');
  list.dataset.parts = parts.join();
  list.innerHTML = parts.map(title => `<li>${icon('check')}<span>${title}</span></li>`).join('');
  if(!list.getClientRects().length) return;
  // Only the parts that are new pop in.
  [...list.children].filter((_, i) => !before.includes(parts[i])).forEach((li, i) => {
    play(li, [{ opacity: 0, scale: 0.85 }, {}], { delay: Math.min(i, 8) * 35, duration: 300 });
  });
}
