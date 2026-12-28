// The period the Statistics page shows: a day, a month, a year or a range of dates.
// The fields at the top of the page hold it; this reads them and moves them along.
import { MONTH_NAMES } from '../../state.js';
import { $, isoLocal, todayISO } from '../../utils/format.js';

const SHORT_DATE = { month: 'short', day: 'numeric', year: 'numeric' };
const LONG_DATE = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
const dateOf = (iso) => new Date(iso + 'T00:00:00');
const plusDays = (iso, days) => { const d = dateOf(iso); d.setDate(d.getDate() + days); return isoLocal(d); };
export const daysBetween = (start, end) => Math.round((dateOf(end) - dateOf(start)) / 86400000) + 1;
const say = (iso, style) => dateOf(iso).toLocaleDateString('en-US', style);
const monthKey = (year, month) => isoLocal(new Date(year, month, 1)).slice(0, 7);

/* An emptied field gets the current period back. */
function fillEmpty() {
  const today = todayISO();
  $('stats-day').value ||= today;
  $('stats-month').value ||= today.slice(0, 7);
  $('stats-year').value ||= today.slice(0, 4);
  $('stats-range-start').value ||= plusDays(today, -6);
  $('stats-range-end').value ||= today;
}

const day = (iso) => ({ filter: { day: iso }, label: say(iso, LONG_DATE), start: iso, end: iso });
const month = (key) => {
  const [y, m] = key.split('-').map(Number);
  return { filter: { year: y, month: m - 1 }, label: `${MONTH_NAMES[m - 1]} ${y}`, start: `${key}-01`, end: `${key}-${new Date(y, m, 0).getDate()}` };
};
const year = (y) => {
  const digits = String(y).padStart(4, '0');
  return { filter: { year: y }, label: `Year ${y}`, start: `${digits}-01-01`, end: `${digits}-12-31` };
};
const chosenYear = () => Math.min(9999, Math.max(1, parseInt($('stats-year').value, 10)));
const range = (start, end) => ({ filter: { start, end }, label: `${say(start, SHORT_DATE)} – ${say(end, SHORT_DATE)}`, start, end });

function chosenRange() {
  const [start, end] = [$('stats-range-start').value, $('stats-range-end').value].sort();
  return { start, end, length: daysBetween(start, end) };
}

/* The period and the one it is compared with, of the same length and right before it.
   A month also has the same month of the year before. */
export function readPeriod(scope) {
  fillEmpty();
  if (scope === 'day') {
    const iso = $('stats-day').value;
    return { ...day(iso), before: day(plusDays(iso, -1)) };
  }
  if (scope === 'month') {
    const key = $('stats-month').value;
    const [y, m] = key.split('-').map(Number);
    return { ...month(key), before: month(monthKey(y, m - 2)), yearBefore: month(monthKey(y - 1, m - 1)) };
  }
  if (scope === 'range') {
    const { start, end, length } = chosenRange();
    return { ...range(start, end), before: range(plusDays(start, -length), plusDays(start, -1)) };
  }
  const y = chosenYear();
  return { ...year(y), before: year(y - 1) };
}

/* Moves to the next period (1) or the one before (-1). */
export function turnPeriod(scope, by) {
  fillEmpty();
  if (scope === 'day') $('stats-day').value = plusDays($('stats-day').value, by);
  else if (scope === 'month') {
    const [y, m] = $('stats-month').value.split('-').map(Number);
    $('stats-month').value = monthKey(y, m - 1 + by);
  } else if (scope === 'year') $('stats-year').value = chosenYear() + by;
  else {
    const { start, end, length } = chosenRange();
    $('stats-range-start').value = plusDays(start, by * length);
    $('stats-range-end').value = plusDays(end, by * length);
  }
}

export function showCurrentPeriod() {
  for (const id of ['stats-day', 'stats-month', 'stats-year', 'stats-range-start', 'stats-range-end']) $(id).value = '';
  fillEmpty();
}
