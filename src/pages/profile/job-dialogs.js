// The windows of the Jobs section: add or edit a job, and a new title in the current one.
import { waitOn } from '../../components/loading.js';
import { askConfirm } from '../../components/confirm.js';
import { closeModal, openModal } from '../../components/dialogs.js';
import { toast } from '../../components/toast.js';
import { jobEntries, overlappedJob, passedJob, readJobs } from '../../domain/job-time.js';
import { icon } from '../../icons/icons.js';
import { myProfile } from '../../state.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { $, todayISO } from '../../utils/format.js';
import { formatDate, keyOf, myJobs, renderJobs, timeText, titleChanges } from './jobs.js';
import { currentJobTitle, saveProfile } from './profile-data.js';

let editing = null; // key of the job the open window is about, null for a new one
let saving = false;
const findJob = (key) => myJobs().find(job => keyOf(job) === key);

// ---------- messages, shown in the window next to what they are about ----------
function showError(errorId, error){
  const box = $(errorId), form = box.closest('form');
  form.querySelectorAll('[aria-invalid]').forEach(field => field.removeAttribute('aria-invalid'));
  box.hidden = !error;
  box.textContent = error ? error.text : '';
  if(!error) return;
  error.field?.setAttribute('aria-invalid', 'true');
  error.field?.focus();
  box.scrollIntoView({ block:'nearest' });
}
const wrong = (text, field) => ({ error: { text, field } });
// A half-typed date reads as blank, which must not pass for "no date".
const halfTyped = (form) => [...form.querySelectorAll('input[type="date"]')].find(input => input.validity.badInput);

// ---------- working out a job from what was entered ----------
// changes: later titles, [{ title, date }]. Returns { job } or { error }.
function buildJob(before, others, { title, start, end, changes }){
  const sameStart = !!before && start === (before.start || '');
  // The first title keeps the date reports have used for it so far, unless
  // the start date is changed or a title change now comes before it.
  const firstDate = before && keyOf(before);
  const keepDate = before && (!start || (sameStart && firstDate > start && changes.every(h => h.date > firstDate)));
  const job = { start: start || null, endDate: end || null, titles: [{ date: keepDate ? firstDate : start, title }, ...changes] };
  const passed = before && passedJob(before, job, others);
  if(passed){
    const later = keyOf(passed) < firstDate;
    return wrong(`“${passed.title}” started on ${formatDate(passed.start || keyOf(passed))}. Choose ${later ? 'a later' : 'an earlier'} start date`, $('job-start'));
  }
  const overlapped = overlappedJob(job, others);
  if(overlapped) return wrong(`This overlaps “${overlapped.title}”. Choose another start date`, $('job-start'));
  // With an unknown start there is no telling which of the two came first.
  if(end && start && others.some(other => other.isCurrent && !other.start)) return wrong('First enter the start date of your current job', $('job-start'));
  return { job };
}
function readForm(before, others){
  const today = todayISO();
  const half = halfTyped($('job-form'));
  if(half) return wrong('Enter a full date', half);
  const title = $('job-title').value.trim(), start = $('job-start').value, end = $('job-end').value;
  if(!title) return wrong('Job title cannot be blank', $('job-title'));
  if(!start && !(before && !before.start)) return wrong('Enter the start date', $('job-start'));
  if(start > today && !(before && start === before.start)) return wrong('The start date cannot be in the future', $('job-start'));
  if(end && end > today) return wrong('The end date cannot be in the future', $('job-end'));
  if(end && end < start) return wrong('The end date is before the start date', $('job-end'));

  const changes = [];
  for(const row of $('job-changes').children){
    const titleField = row.querySelector('.job-change-title'), dateField = row.querySelector('.job-change-date');
    const change = { title: titleField.value.trim(), date: dateField.value };
    if(!change.title && !change.date) continue;
    if(!change.title || !change.date) return wrong('Fill in the new title and its date, or remove that line', change.title ? dateField : titleField);
    if(change.date > today && !(before && before.titles.some(old => old.date === change.date))) return wrong('A title change cannot be in the future', dateField);
    const last = changes.length ? changes.at(-1).date : start;
    if(change.date <= last || (end && change.date > end)) return wrong('Title changes must be in order, after the start date and before the end date', dateField);
    changes.push(change);
  }
  return buildJob(before, others, { title, start, end, changes });
}

// ---------- saving ----------
async function saveJobs(jobs, message, modal, button){
  const before = { history: myProfile.jobTitleHistory, start: myProfile.jobStartDate, title: myProfile.jobTitle };
  const history = jobEntries(jobs);
  myProfile.jobTitleHistory = history;
  delete myProfile.jobStartDate; // each job now holds its own
  myProfile.jobTitle = history.length ? currentJobTitle() : '';
  saving = true;
  const done = waitOn(button, 'Saving…');
  const ok = await saveProfile(message);
  done();
  saving = false;
  // Not saved, and nothing newer came in from another device meanwhile.
  if(!ok && myProfile.jobTitleHistory === history){
    myProfile.jobTitleHistory = before.history;
    myProfile.jobTitle = before.title;
    if(before.start) myProfile.jobStartDate = before.start;
  }
  renderJobs();
  if(ok) closeModal(modal);
}
// The job being edited and the others, or null if it is no longer there.
function jobsForDialog(){
  const before = editing === null ? null : findJob(editing);
  if(editing !== null && !before){ toast('This job changed on another device. Open it again', true); return null; }
  return { before, others: myJobs().filter(job => !before || keyOf(job) !== editing) };
}

// ---------- add or edit a job ----------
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
  row.querySelector('button').addEventListener('click', ()=>{ row.remove(); labelFirstTitle(); formChanged(); $('btn-job-change-add').focus(); });
  $('job-changes').append(row);
  labelFirstTitle();
  return row;
}
// Says what saving will do: the time in this job, and any other job it ends.
function renderPreview(){
  const now = myJobs(), before = editing === null ? null : now.find(job => keyOf(job) === editing);
  const others = now.filter(job => job !== before);
  const { job } = readForm(before, others);
  const lines = [];
  if(job){
    const after = readJobs(jobEntries([...others, job]), undefined, todayISO());
    const mine = after.find(j => keyOf(j) === keyOf(job));
    if(mine && mine.time) lines.push(`Time in this job: ${timeText(mine)}`);
    after.filter(j => j !== mine && j.end && !j.isCurrent).forEach(j => {
      const was = others.find(o => keyOf(o) === keyOf(j));
      if(was && was.end !== j.end) lines.push(`“${j.title}” ends on ${formatDate(j.end)}.`);
    });
  }
  $('job-preview').replaceChildren(...lines.map(line => { const el = document.createElement('span'); el.textContent = line; return el; }));
}
function formChanged(){
  showError('job-error', null);
  renderPreview();
}
function openJobDialog(job){
  editing = job ? keyOf(job) : null;
  const titles = job ? titleChanges(job) : [];
  $('job-dialog-title').textContent = job ? 'Edit job' : 'Add job';
  $('job-dialog-sub').textContent = !job && myJobs().some(j => j.isCurrent)
    ? 'New title in the same job? Close this and press “Change title” instead, so the time keeps counting.' : '';
  $('job-title').value = job ? titles[0].title : '';
  // A start date saved before there was a job to go with it.
  $('job-start').value = (job ? job.start : !myProfile.jobTitleHistory.length && myProfile.jobStartDate) || '';
  $('job-end').value = (job && job.endDate) || '';
  $('job-start').max = $('job-end').max = todayISO();
  $('job-changes').replaceChildren();
  labelFirstTitle();
  titles.slice(1).forEach(h => addChangeRow(h.title, h.date));
  $('btn-job-delete').hidden = $('btn-job-change-add').hidden = !job;
  formChanged();
  openModal('modal-job');
}
async function submitJob(){
  if(saving) return;
  const found = jobsForDialog();
  if(!found) return;
  const { job, error } = readForm(found.before, found.others);
  showError('job-error', error);
  if(job) await saveJobs([...found.others, job], 'Job saved', 'modal-job', $('btn-job-save'));
}
async function deleteJob(){
  if(saving || !(await askConfirm('Delete this job?', 'Its titles and dates will be removed, and reports will no longer show them.', 'Delete'))) return;
  const found = jobsForDialog();
  if(found) await saveJobs(found.others, 'Job deleted', 'modal-job', $('btn-job-delete'));
}

// ---------- a new title in the current job ----------
function openTitleDialog(job){
  editing = keyOf(job);
  $('job-title-now').textContent = job.title;
  $('job-new-title').value = $('job-new-title-date').value = '';
  $('job-new-title-date').max = todayISO();
  showError('job-title-error', null);
  openModal('modal-job-title');
  $('job-new-title').focus();
}
function readTitleForm({ before, others }){
  const titleField = $('job-new-title'), dateField = $('job-new-title-date');
  const title = titleField.value.trim(), date = dateField.value;
  if(!title) return wrong('Enter the new title', titleField);
  if(title === before.title) return wrong('This is already your title', titleField);
  if(halfTyped($('job-title-form'))) return wrong('Enter a full date', dateField);
  if(!date) return wrong('Enter the day the new title began', dateField);
  if(date > todayISO()) return wrong('A title change cannot be in the future', dateField);
  const [first, ...changes] = titleChanges(before);
  const began = changes.length ? changes.at(-1).date : before.start;
  if(began && date <= began) return wrong(`Choose a day after ${formatDate(began)}, when your title now began`, dateField);
  return buildJob(before, others, {
    title: first.title, start: before.start || '', end: before.endDate || '',
    changes: [...changes.map(h => ({ title: h.title, date: h.date })), { title, date }],
  });
}
async function submitTitle(){
  if(saving) return;
  const found = jobsForDialog();
  if(!found) return;
  const { job, error } = readTitleForm(found);
  showError('job-title-error', error && { ...error, field: error.field?.closest('#job-title-form') ? error.field : null });
  if(job) await saveJobs([...found.others, job], 'Title saved', 'modal-job-title', $('btn-job-title-save'));
}

export function setupJobDialogs(){
  $('btn-job-add').addEventListener('click', ()=> openJobDialog(null));
  $('job-list').addEventListener('click', (ev)=>{
    const button = ev.target.closest('[data-job]');
    const job = button && findJob(button.dataset.job);
    if(!job) return;
    (button.classList.contains('job-edit') ? openJobDialog : openTitleDialog)(job);
  });
  $('btn-job-change-add').addEventListener('click', ()=> addChangeRow().querySelector('input').focus());
  $('job-form').addEventListener('input', formChanged);
  $('job-form').addEventListener('submit', (ev)=>{ ev.preventDefault(); submitJob(); });
  $('btn-job-delete').addEventListener('click', deleteJob);
  $('job-title-form').addEventListener('input', ()=> showError('job-title-error', null));
  $('job-title-form').addEventListener('submit', (ev)=>{ ev.preventDefault(); submitTitle(); });
  [['modal-job-close', 'modal-job'], ['btn-job-cancel', 'modal-job'], ['modal-job-title-close', 'modal-job-title'], ['btn-job-title-cancel', 'modal-job-title']]
    .forEach(([id, modal]) => $(id).addEventListener('click', ()=> closeModal(modal)));
}
