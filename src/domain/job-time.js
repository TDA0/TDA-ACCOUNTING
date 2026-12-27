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

/* The profile keeps one entry per job title: { date, title }, sorted by date.
   Reports look titles up there. readJobs groups the entries into jobs:

     sameJob: true    a new title within the job of the entry before it
     sameJob: false   a new job
     endDate          the job ended that day; otherwise it ends when the next
                      one starts, and the last one is still going
     jobStart         the job started before its first title in the list

   Entries saved before this grouping existed have no sameJob. For those,
   jobStartDate (the start of the current job, saved on its own back then)
   says which titles belong to the current job, and a repeated title is the
   same job. */
export function readJobs(history, jobStartDate, today){
  const newest = Math.max(0, history.findLastIndex(h => h.date <= today));
  let oldest = newest; // first entry of the current job, going by jobStartDate
  if(jobStartDate && history.length && history[newest].sameJob === undefined){
    const joins = (i) => i > 0 && history[i].sameJob !== false && !history[i-1].endDate
      && (history[i-1].date >= jobStartDate || history[i-1].title === history[i].title);
    while(joins(oldest)) oldest--;
  } else jobStartDate = null;

  const jobs = [];
  history.forEach((h, i) => {
    const before = history[i-1];
    const same = h.sameJob ?? (jobStartDate && i >= oldest && i <= newest ? i > oldest : before && before.title === h.title && !before.endDate);
    if(same && before){ jobs.at(-1).titles.push(h); return; }
    const start = jobStartDate && i === oldest ? jobStartDate : h.jobStart || h.date;
    jobs.push({ start: start === UNKNOWN_START ? null : start, titles: [h] });
  });
  jobs.forEach((job, i) => {
    const next = jobs[i+1];
    job.title = job.titles.at(-1).title;
    job.endDate = job.titles.at(-1).endDate || null; // as entered
    job.isCurrent = i === jobs.length - 1 && !job.endDate && !(job.start > today)
      || !!next && !job.endDate && next.start > today && !(job.start > today);
    job.end = job.endDate || (job.isCurrent ? today : next ? next.start : null);
    job.time = job.start && job.end && job.start <= today ? timeBetween(job.start, job.end) : null;
  });
  return jobs;
}

// The jobs held in the given periods ({ start, end }, start null for "from the
// beginning"), as they stood when the last one ended, or today if it hasn't:
// { title, start, end, time, until }. `end` is null for a job still going then.
export function jobsDuring(jobs, periods, today){
  const last = periods.at(-1).end, until = last < today ? last : today;
  return jobs.flatMap(job => {
    const start = job.start || '';
    const left = job.isCurrent ? null : job.end;
    // The day the next job starts belongs to that job; an entered end date is a day worked.
    const heldIn = (p) => p.start === null || !left || (job.endDate ? left >= p.start : left > p.start);
    if(start > until || !periods.some(p => start <= p.end && (p.start || '') <= until && heldIn(p))) return [];
    const end = left && left <= until ? left : null;
    const title = (job.titles.findLast(h => h.date <= until) || job.titles[0]).title;
    return [{ title, start: job.start, end, time: job.start ? timeBetween(job.start, end || until) : null, until }];
  });
}

// The entries to save for these jobs. The grouping is written down, so later
// changes cannot move a title to another job. No title is dated before the
// start of its job.
export function jobEntries(jobs){
  return jobs.flatMap(job => titlesFromStart(job).map((h, i, titles) => {
    const entry = { date: h.date, title: h.title, sameJob: i > 0 };
    if(i === 0 && job.start && job.start !== h.date) entry.jobStart = job.start;
    if(i === titles.length - 1 && job.endDate) entry.endDate = job.endDate;
    return entry;
  })).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
}

function titlesFromStart({ start, titles }){
  if(!start || titles[0].date >= start) return titles;
  const first = titles.findLast(h => h.date <= start);
  return [{ ...first, date: start }, ...titles.filter(h => h.date > start)];
}
const span = (job) => [job.start || job.titles[0].date, titlesFromStart(job).at(-1).date];
// The other job that this one's start or title dates fall within, if any.
export function overlappedJob(job, others){
  const [from, to] = span(job);
  return others.find(other => { const [a, b] = span(other); return from <= b && a <= to; });
}
// The other job that changing `before` into `job` would move it past, if any.
// Letting that happen would quietly make a different job the current one.
export function passedJob(before, job, others){
  const [was] = span(before), [is] = span(job);
  return others.find(other => { const [start] = span(other); return (was < start) !== (is < start); });
}
