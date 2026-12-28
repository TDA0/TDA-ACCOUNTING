import { showNewRows } from '../../components/new-rows.js';
import { icon } from '../../icons/icons.js';
import { myProfile, state } from '../../state.js';
import { $, todayISO } from '../../utils/format.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { formatTimeBetween, isRealDate, readJobs } from '../../domain/job-time.js';

// ---------- jobs on the Profile page ----------
// Each job is entered once. How long it lasted, when it ended and which title
// a report shows are worked out from that (see readJobs).
export const myJobs = () => readJobs(myProfile.jobTitleHistory, myProfile.jobStartDate, todayISO());
export const keyOf = (job) => job.titles[0].date; // no two entries share a date

export function formatDate(iso){
  if(!isRealDate(iso)) return iso;
  const locale = state.currentLang === 'ar' ? 'ar-u-nu-latn' : state.currentLang;
  return new Date(iso + 'T00:00:00').toLocaleDateString(locale, { day:'numeric', month:'short', year:'numeric' });
}
const dateHtml = (iso) => `<span translate="no">${escapeHtml(formatDate(iso))}</span>`;
export const timeText = (job) => job.time ? formatTimeBetween(job.time, state.currentLang) : '';
// The titles of a job without repeats of the same one.
export const titleChanges = (job) => job.titles.filter((h, i) => i === 0 || h.title !== job.titles[i-1].title);

// Close enough to compare how long two jobs lasted.
const daysIn = ({ time }) => time ? time.years * 365 + time.months * 30.4 + time.days : 0;

function jobRowHtml(job, longest){
  const start = job.start ? dateHtml(job.start) : '<span>Start date not set</span>';
  const end = job.isCurrent ? '<span>today</span>' : job.end ? dateHtml(job.end) : '';
  const earlier = titleChanges(job).slice(0, -1).map(h => escapeHtml(h.title)).reverse().join(' · ');
  const time = timeText(job);
  return `
    <li class="job-row${job.isCurrent ? ' is-current' : ''}" data-id="${escapeHtml(keyOf(job))}">
      <div class="job-info">
        <div class="job-name"><span translate="no">${escapeHtml(job.title)}</span>${job.isCurrent ? '<span class="sync-badge live">Current</span>' : ''}</div>
        <div class="job-dates-line">${start}${job.start && end ? ' – ' + end : ''}</div>
        ${time ? `<div class="job-time" translate="no">${escapeHtml(time)}</div>` : ''}
        ${time && longest ? `<div aria-hidden="true" class="track"><div class="fill" style="width:${Math.max(2, daysIn(job) / longest * 100).toFixed(1)}%"></div></div>` : ''}
        ${earlier ? `<div class="job-earlier"><span>Before that:</span> <span translate="no">${earlier}</span></div>` : ''}
      </div>
      ${job.isCurrent ? `<button class="btn small quiet job-change-title-btn" data-job="${escapeHtml(keyOf(job))}" type="button">Change title</button>` : ''}
      <button aria-label="Edit job" class="icon-only job-edit" data-job="${escapeHtml(keyOf(job))}" title="Edit job" type="button">${icon('edit')}</button>
    </li>`;
}
export function renderJobs(){
  const jobs = myJobs();
  const current = jobs.find(job => job.isCurrent);
  $('profile-current-job').hidden = !current;
  $('profile-job-title').textContent = current ? current.title : '';
  $('profile-job-time').textContent = current ? timeText(current) : '';
  $('job-count').textContent = jobs.length === 0 ? 'No jobs yet' : jobs.length === 1 ? '1 job' : `${jobs.length} jobs`;
  // With one job there is nothing to compare its length with.
  const longest = jobs.length > 1 ? Math.max(...jobs.map(daysIn)) : 0;
  $('job-list').innerHTML = jobs.length
    ? `<ul class="job-list cascade">${jobs.toReversed().map(job => jobRowHtml(job, longest)).join('')}</ul>`
    : '<p class="empty">Add your current job to see how long you have been there.</p>';
  showNewRows($('job-list'), jobs.map(keyOf));
}
