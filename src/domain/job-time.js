// How long someone has been in their job, from the start date in the profile.

const DAY_MS = 86400000;
const utcDay = (y, m, d) => Date.UTC(y, m, d);
function parseDate(iso){
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if(!m) return null;
  const [y, month, d] = [+m[1], +m[2] - 1, +m[3]];
  const date = new Date(utcDay(y, month, d));
  return date.getUTCMonth() === month && date.getUTCDate() === d ? { y, m: month, d } : null;
}
export const isRealDate = (iso) => typeof iso === 'string' && parseDate(iso) !== null;

// Calendar years, months and days between two YYYY-MM-DD dates, or null if
// `to` is before `from`. A month is complete on the same day of the next
// month, or on its last day when that month is shorter.
export function timeBetween(from, to){
  const a = parseDate(from), b = parseDate(to);
  if(!a || !b || to < from) return null;
  const monthsLater = (n) => {
    const lastDay = new Date(utcDay(a.y, a.m + n + 1, 0)).getUTCDate();
    return utcDay(a.y, a.m + n, Math.min(a.d, lastDay));
  };
  const end = utcDay(b.y, b.m, b.d);
  let months = (b.y - a.y) * 12 + b.m - a.m;
  if(monthsLater(months) > end) months--;
  return { years: Math.floor(months / 12), months: months % 12, days: Math.round((end - monthsLater(months)) / DAY_MS) };
}

// "3 years, 2 months, 5 days" in the given language. Intl knows the plural
// forms, which Arabic has six of. Parts that are zero are left out.
export function formatTimeBetween({ years, months, days }, lang){
  const locale = lang === 'ar' ? 'ar-u-nu-latn' : lang;
  const parts = [[years, 'year'], [months, 'month'], [days, 'day']].filter(([n]) => n > 0);
  if(!parts.length) parts.push([0, 'day']);
  return new Intl.ListFormat(locale, { type: 'unit', style: 'long' }).format(
    parts.map(([n, unit]) => new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'long' }).format(n)));
}

// Title history entries from before dates were kept carry this date.
export const UNKNOWN_START = '1900-01-01';

// When each job in the title history started and ended: a list of
// { from, to } matching `history` (sorted by date), or null where the start
// is not known. A job ends on its own end date, or else when the next one
// starts; the entry at `current` runs until today. The start date of the
// current job counts for the first title held in it.
export function jobPeriods(history, current, jobStartDate, today){
  const starts = history.map(h => h.date === UNKNOWN_START ? null : h.date);
  if(jobStartDate){
    const first = history.findIndex((h, i) => i <= current && h.date >= jobStartDate);
    starts[first === -1 ? current : first] = jobStartDate;
  }
  return history.map((h, i) => {
    const from = starts[i];
    const to = i === current ? today : h.endDate || starts[i + 1];
    return isRealDate(from) && isRealDate(to) && from <= today && from <= to ? { from, to } : null;
  });
}
