// Job title, start date and job history on the Profile page.
import { closeModal, openModal } from '../../components/dialogs.js';
import { toast } from '../../components/toast.js';
import { UNKNOWN_START, formatTimeBetween, isRealDate, jobPeriods, timeBetween } from '../../domain/job-time.js';
import { icon } from '../../icons/icons.js';
import { currentJobTitle, saveProfile, upsertJobTitleHistory } from './profile-data.js';
import { myProfile, state } from '../../state.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { $, todayISO } from '../../utils/format.js';

function renderCurrentJobTitleDisplay(){
  const el = $('profile-jobtitle-current-display');
  if(!el) return;
  const title = currentJobTitle();
  el.textContent = title || '—';
}

export function renderJobTime(){
  const time = myProfile.jobStartDate ? timeBetween(myProfile.jobStartDate, todayISO()) : null;
  $('profile-jobtime').hidden = !time;
  $('profile-jobtime-value').textContent = time ? formatTimeBetween(time, state.currentLang) : '';
}

async function saveJobStartDate(){
  const input = $('profile-jobstart');
  const date = input.value;
  // A half-typed date reads as blank, which must not remove the saved one.
  if(input.validity.badInput || (date && !isRealDate(date))){ toast('Enter a full date', true); return; }
  if(date > todayISO()){ toast('The start date cannot be in the future', true); return; }
  if(date) myProfile.jobStartDate = date;
  else delete myProfile.jobStartDate;
  renderJobTime();
  renderJobTitleHistory();
  await saveProfile(date ? 'Job start date saved' : 'Job start date removed');
}

export function renderJobTitleHistory(){
  const wrap = $('jobtitle-history');
  if(!wrap) return;
  renderCurrentJobTitleDisplay();
  const hist = myProfile.jobTitleHistory;
  if(!hist || hist.length === 0){
    wrap.innerHTML = '<p class="jth-empty">No job title history yet.</p>';
    return;
  }
  const todayStr = todayISO();
  const current = Math.max(0, hist.findLastIndex(x=> x.date <= todayStr)); // hist is kept sorted by date
  const currentEntry = hist[current];
  const periods = new Map(jobPeriods(hist, current, myProfile.jobStartDate, todayStr).map((period, i)=> [hist[i], period]));
  const sorted = hist.slice().reverse();
  wrap.innerHTML = `<ul class="jth-list">${sorted.map(h=>{
    const isCurrent = h === currentEntry;
    if(h.date === state.jthEditingDate){
      return `
        <li class="jth-row jth-row-edit" data-date="${escapeHtml(h.date)}">
          <label class="field jth-field-title"><span>Job title</span>
            <input type="text" class="jth-edit-title" maxlength="60" value="${escapeHtml(h.title)}"></label>
          <label class="field"><span>Start date</span>
            <input type="date" class="jth-edit-date" value="${escapeHtml(h.date === UNKNOWN_START ? '' : h.date)}"></label>
          ${isCurrent ? '' : `<label class="field"><span>End date (optional)</span>
            <input type="date" class="jth-edit-end" value="${escapeHtml(h.endDate || '')}"></label>
          <p class="hint">Without an end date, a job ends when the next one starts.</p>`}
          <div class="jth-edit-actions">
          <button aria-label="Save changes" class="jth-save" type="button" title="Save changes" data-save-date="${escapeHtml(h.date)}">${icon('check')}</button>
          <button aria-label="Delete this entry" class="jth-del" type="button" title="Delete this entry" data-del-date="${escapeHtml(h.date)}">${icon('delete')}</button>
          <button aria-label="Cancel" class="jth-cancel" type="button" title="Cancel" data-cancel-date="${escapeHtml(h.date)}">${icon('close')}</button>
          </div>
        </li>`;
    }
    const period = periods.get(h);
    const from = period ? period.from : h.date;
    const dates = from === UNKNOWN_START ? 'Since always'
      : period && !isCurrent ? `${from} – ${period.to}` : from;
    const time = period ? formatTimeBetween(timeBetween(period.from, period.to), state.currentLang) : '';
    return `
      <li class="jth-row" data-date="${escapeHtml(h.date)}">
        <div class="jth-job">
          <span class="jth-title" translate="no">${escapeHtml(h.title) || '<span class="val-note">(blank)</span>'}</span>
          <span class="jth-date">${escapeHtml(dates)}</span>
          ${time ? `<span class="jth-time" translate="no">${escapeHtml(time)}</span>` : ''}
        </div>
        ${isCurrent ? '<span class="jth-current">Current</span>' : ''}
        <button aria-label="Edit this entry" class="jth-edit" type="button" title="Edit this entry" data-edit-date="${escapeHtml(h.date)}">${icon('edit')}</button>
      </li>`;
  }).join('')}</ul>`;
  wrap.querySelectorAll('.jth-edit').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      state.jthEditingDate = btn.dataset.editDate;
      renderJobTitleHistory();
    });
  });
  wrap.querySelectorAll('.jth-cancel').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      state.jthEditingDate = null;
      renderJobTitleHistory();
    });
  });
  wrap.querySelectorAll('.jth-save').forEach(btn=>{
    btn.addEventListener('click', async ()=>{
      const origDate = btn.dataset.saveDate;
      const row = btn.closest('.jth-row-edit');
      const newDate = row.querySelector('.jth-edit-date').value || UNKNOWN_START;
      const endInput = row.querySelector('.jth-edit-end');
      const newEnd = endInput ? endInput.value : '';
      const newTitle = row.querySelector('.jth-edit-title').value.trim();
      if(!newTitle){ toast('Job title cannot be blank', true); return; }
      if([...row.querySelectorAll('input[type="date"]')].some(input=> input.validity.badInput)){ toast('Enter a full date', true); return; }
      if(newEnd && newEnd < newDate){ toast('The end date is before the start date', true); return; }
      if(newEnd > todayISO()){ toast('The end date cannot be in the future', true); return; }
      // Remove the original entry, then upsert under the (possibly new) date
      // so editing the date merges into that day if one already exists.
      myProfile.jobTitleHistory = myProfile.jobTitleHistory.filter(h=> h.date !== origDate);
      upsertJobTitleHistory(newDate, newTitle, newEnd);
      state.jthEditingDate = null;
      renderJobTitleHistory();
      $('profile-jobtitle').value = currentJobTitle();
      await saveProfile('Job title entry updated');
    });
  });
  wrap.querySelectorAll('.jth-del').forEach(btn=>{
    btn.addEventListener('click', async ()=>{
      const d = btn.dataset.delDate;
      myProfile.jobTitleHistory = myProfile.jobTitleHistory.filter(h=> h.date !== d);
      myProfile.jobTitle = currentJobTitle();
      if(state.jthEditingDate === d) state.jthEditingDate = null;
      renderJobTitleHistory();
      $('profile-jobtitle').value = currentJobTitle();
      await saveProfile('Job title entry removed');
    });
  });
}

export function setupJobHistory() {
  $('btn-jobstart-save').addEventListener('click', saveJobStartDate);
  $('btn-jobtitle-history').addEventListener('click', ()=>{
    state.jthEditingDate = null;
    renderJobTitleHistory();
    openModal('modal-jobtitle-history');
  });
  $('modal-jobtitle-history-close').addEventListener('click', ()=> closeModal('modal-jobtitle-history'));
  $('btn-jobtitle-save').addEventListener('click', async ()=>{
    const title = $('profile-jobtitle').value.trim();
    const dateVal = $('profile-jobtitle-date').value || todayISO();
    upsertJobTitleHistory(dateVal, title);
    renderJobTitleHistory();
    await saveProfile('Job title saved');
  });
}
