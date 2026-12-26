import { icon } from '../../icons/icons.js';
import { state } from '../../state.js';
import { myProfile } from '../../state.js';
import { $, todayISO } from '../../utils/format.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { askConfirm } from '../../components/confirm.js';
import { closeModal, openModal } from '../../components/dialogs.js';
import { toast } from '../../components/toast.js';
import { formatTimeBetween, isRealDate, jobEntries, overlapsAnother, readJobs } from '../../domain/job-time.js';
import { currentJobTitle, saveProfile } from './profile-data.js';

// ---------- jobs on the Profile page ----------
// Each job is entered once. How long it lasted, when it ended and which title
// a report shows are worked out from that (see readJobs).
const myJobs = () => readJobs(myProfile.jobTitleHistory, myProfile.jobStartDate, todayISO());
const keyOf = (job) => job.titles[0].date; // no two entries share a date

function formatDate(iso){
  if(!isRealDate(iso)) return iso;
  const locale = state.currentLang === 'ar' ? 'ar-u-nu-latn' : state.currentLang;
  return new Date(iso + 'T00:00:00').toLocaleDateString(locale, { day:'numeric', month:'short', year:'numeric' });
}
const dateHtml = (iso) => `<span translate="no">${escapeHtml(formatDate(iso))}</span>`;
const timeText = (job) => job.time ? formatTimeBetween(job.time, state.currentLang) : '';
// The titles of a job without repeats of the same one.
const titleChanges = (job) => job.titles.filter((h, i) => i === 0 || h.title !== job.titles[i-1].title);

function jobRowHtml(job){
  const start = job.start ? dateHtml(job.start) : '<span>Start date not set</span>';
  const end = job.isCurrent ? '<span>today</span>' : job.end ? dateHtml(job.end) : '';
  const earlier = titleChanges(job).slice(0, -1).map(h => escapeHtml(h.title)).reverse().join(' · ');
  const time = timeText(job);
  return `
    <li class="job-row">
      <div class="job-info">
        <div class="job-name"><span translate="no">${escapeHtml(job.title)}</span>${job.isCurrent ? '<span class="sync-badge live">Current</span>' : ''}</div>
        <div class="job-dates-line">${start}${job.start && end ? ' – ' + end : ''}</div>
        ${time ? `<div class="job-time" translate="no">${escapeHtml(time)}</div>` : ''}
        ${earlier ? `<div class="job-earlier"><span>Before that:</span> <span translate="no">${earlier}</span></div>` : ''}
      </div>
      ${job.isCurrent ? `<button class="btn small quiet job-title-changed" data-job="${escapeHtml(keyOf(job))}" type="button">Title changed</button>` : ''}
      <button aria-label="Edit job" class="icon-only job-edit" data-job="${escapeHtml(keyOf(job))}" title="Edit job" type="button">${icon('edit')}</button>
    </li>`;
}
export function renderJobs(){
  const jobs = myJobs();
  const current = jobs.find(job => job.isCurrent);
  $('profile-current-job').hidden = !current;
  $('profile-job-title').textContent = current ? current.title : '';
  $('profile-job-time').textContent = current ? timeText(current) : '';
  $('job-list').innerHTML = jobs.length
    ? `<ul class="job-list">${jobs.reverse().map(jobRowHtml).join('')}</ul>`
    : '<p class="empty">No jobs yet. Add your current job to see how long you have been there.</p>';
}

// ---------- the dialog: a new job, or one being edited ----------
let editing = null; // key of the job being edited, null for a new one
let saving = false;

// With title changes below it, the first field holds the title the job began with.
function labelFirstTitle(){
  $('job-title-label').textContent = $('job-changes').children.length ? 'First job title' : 'Job title';
}
function addChangeRow(title = '', date = ''){
  const row = document.createElement('div');
  row.className = 'job-change';
  row.innerHTML = `
    <label class="field"><span>New title</span><input class="job-change-title" maxlength="60" type="text" value="${escapeHtml(title)}"></label>
    <label class="field"><span>Changed on</span><input class="job-change-date" max="${todayISO()}" type="date" value="${escapeHtml(date)}"></label>
    <button aria-label="Remove this title change" class="icon-only" title="Remove this title change" type="button">${icon('delete')}</button>`;
  row.querySelector('button').addEventListener('click', ()=>{ row.remove(); labelFirstTitle(); $('btn-job-change-add').focus(); });
  $('job-changes').append(row);
  labelFirstTitle();
  return row;
}
function openJobDialog(job){
  editing = job ? keyOf(job) : null;
  const titles = job ? titleChanges(job) : [];
  $('job-dialog-title').textContent = job ? 'Edit job' : 'Add job';
  $('job-dialog-sub').textContent = !job && myJobs().some(j => j.isCurrent)
    ? 'New title in the same job? Use “Title changed” on that job instead, so its time keeps counting.' : '';
  $('job-title').value = job ? titles[0].title : '';
  // A start date saved before there was a job to go with it.
  $('job-start').value = (job ? job.start : !myProfile.jobTitleHistory.length && myProfile.jobStartDate) || '';
  $('job-end').value = (job && job.endDate) || '';
  $('job-start').max = $('job-end').max = todayISO();
  $('job-changes').replaceChildren();
  labelFirstTitle();
  titles.slice(1).forEach(h => addChangeRow(h.title, h.date));
  $('btn-job-delete').hidden = $('btn-job-change-add').hidden = !job;
  openModal('modal-job');
}
const findJob = (key) => myJobs().find(job => keyOf(job) === key);

// Returns the job as entered, or a message saying what is wrong with it.
function readForm(before, others){
  const today = todayISO();
  // A half-typed date reads as blank, which must not pass for "no date".
  if([...$('job-form').querySelectorAll('input[type="date"]')].some(input => input.validity.badInput)) return 'Enter a full date';
  const title = $('job-title').value.trim(), start = $('job-start').value, end = $('job-end').value;
  if(!title) return 'Job title cannot be blank';
  if(!start && !(before && !before.start)) return 'Enter the start date';
  const sameStart = !!before && start === (before.start || '');
  if(!sameStart && start > today) return 'The start date cannot be in the future';
  if(end && end > today) return 'The end date cannot be in the future';
  if(end && end < start) return 'The end date is before the start date';

  const changes = [...$('job-changes').children]
    .map(row => ({ title: row.querySelector('.job-change-title').value.trim(), date: row.querySelector('.job-change-date').value }))
    .filter(h => h.title || h.date);
  if(changes.some(h => !h.title || !h.date)) return 'Fill in the new title and its date, or remove that line';
  if(changes.some(h => h.date > today && !(before && before.titles.some(old => old.date === h.date)))) return 'A title change cannot be in the future';
  if(changes.some((h, i) => h.date <= (i ? changes[i-1].date : start) || (end && h.date > end))) return 'Title changes must be in order, after the start date and before the end date';

  // The first title keeps the date reports have used for it so far, unless
  // the start date is changed or a title change now comes before it.
  const firstDate = before && keyOf(before);
  const keepDate = before && (!start || (sameStart && firstDate > start && changes.every(h => h.date > firstDate)));
  const job = { start: start || null, endDate: end || null, titles: [{ date: keepDate ? firstDate : start, title }, ...changes] };
  if(overlapsAnother(job, others)) return 'These dates overlap another job. Check the start dates';
  // With an unknown start there is no telling which of the two came first.
  if(end && start && others.some(other => other.isCurrent && !other.start)) return 'First enter the start date of your current job';
  return job;
}
async function saveJobs(jobs, message){
  const before = { history: myProfile.jobTitleHistory, start: myProfile.jobStartDate, title: myProfile.jobTitle };
  const history = jobEntries(jobs);
  myProfile.jobTitleHistory = history;
  delete myProfile.jobStartDate; // each job now holds its own
  myProfile.jobTitle = history.length ? currentJobTitle() : '';
  saving = true;
  const ok = await saveProfile(message);
  saving = false;
  // Not saved, and nothing newer came in from another device meanwhile.
  if(!ok && myProfile.jobTitleHistory === history){
    myProfile.jobTitleHistory = before.history;
    myProfile.jobTitle = before.title;
    if(before.start) myProfile.jobStartDate = before.start;
  }
  renderJobs();
  if(ok) closeModal('modal-job');
}
// The job being edited and the others, or null if it is no longer there.
function jobsForDialog(){
  const before = editing === null ? null : findJob(editing);
  if(editing !== null && !before){ toast('This job changed on another device. Open it again', true); return null; }
  return { before, others: myJobs().filter(job => !before || keyOf(job) !== editing) };
}
async function submitJob(){
  if(saving) return;
  const found = jobsForDialog();
  if(!found) return;
  const job = readForm(found.before, found.others);
  if(typeof job === 'string'){ toast(job, true); return; }
  await saveJobs([...found.others, job], 'Job saved');
}
async function deleteJob(){
  if(saving || !(await askConfirm('Delete this job?', 'Its titles and dates will be removed, and reports will no longer show them.', 'Delete'))) return;
  const found = jobsForDialog();
  if(found) await saveJobs(found.others, 'Job deleted');
}

export function setupJobs(){
  $('btn-job-add').addEventListener('click', ()=> openJobDialog(null));
  $('job-list').addEventListener('click', (ev)=>{
    const button = ev.target.closest('[data-job]');
    const job = button && findJob(button.dataset.job);
    if(!job) return;
    openJobDialog(job);
    if(button.classList.contains('job-title-changed')) addChangeRow().querySelector('input').focus();
  });
  $('btn-job-change-add').addEventListener('click', ()=> addChangeRow().querySelector('input').focus());
  $('job-form').addEventListener('submit', (ev)=>{ ev.preventDefault(); submitJob(); });
  $('btn-job-delete').addEventListener('click', deleteJob);
  ['modal-job-close', 'btn-job-cancel'].forEach(id => $(id).addEventListener('click', ()=> closeModal('modal-job')));
}
