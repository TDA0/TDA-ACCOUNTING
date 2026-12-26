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
