import { icon } from '../../icons/icons.js';
import { state } from '../../state.js';
import { PROFILE_KEY, myProfile } from '../../state.js';
import { markLoadFailed, saveFailed, store } from '../../services/storage.js';
import { $, todayISO } from '../../utils/format.js';
import { escapeHtml, safeDataUrl } from '../../utils/amount-input.js';
import { busySaving, toast } from '../../components/toast.js';
import { UNKNOWN_START, formatTimeBetween, isRealDate, jobPeriods, timeBetween } from '../../domain/job-time.js';

// Tracks whether a profile record has ever been saved for this account —
// the signal used to decide whether onboarding (username + photo) is
// still owed. Sets to true only when store.get() actually returns a
// saved record, so a brand-new account (nothing saved yet) reads false.
state.hasSavedProfile = false;
export async function loadProfile(){
  try{
    const res = await store.get(PROFILE_KEY);
    if(res && res.value){
      state.hasSavedProfile = true;
      applyProfile(JSON.parse(res.value));
    }
  }catch(e){ markLoadFailed(PROFILE_KEY); }
}
export function applyProfile(parsed){
  myProfile.username = parsed.username || '';
  myProfile.avatar = parsed.avatar || '';
  myProfile.notifyOptIn = !!parsed.notifyOptIn;
  myProfile.jobTitle = parsed.jobTitle || '';
  // Left out, not blank, when there is none: a blank would look like a change
  // of its own when another device saves a date.
  if(isRealDate(parsed.jobStartDate)) myProfile.jobStartDate = parsed.jobStartDate;
  else delete myProfile.jobStartDate;
  myProfile.jobTitleHistory = Array.isArray(parsed.jobTitleHistory) ? parsed.jobTitleHistory.filter(h=>h && h.date && h.title) : [];
  // Older copies of this app only ever stored one current job title with
  // no date. If that's all we found, seed the history with it dated far
  // enough back that it still applies to any older report someone
  // generates — otherwise their one existing title would just vanish.
  if(myProfile.jobTitleHistory.length === 0 && myProfile.jobTitle){
    myProfile.jobTitleHistory = [{date:UNKNOWN_START, title: myProfile.jobTitle}];
  }
  sortJobTitleHistory();
}
export function sortJobTitleHistory(){
  myProfile.jobTitleHistory.sort((a,b)=> a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
}
// Returns the title that was in effect on a given YYYY-MM-DD date, so
// reports for old periods keep showing the title that applied back then
// instead of whatever the current title is.
export function jobTitleAsOf(dateStr){
  const hist = myProfile.jobTitleHistory;
  if(!hist || hist.length === 0) return myProfile.jobTitle || '';
  let match = '';
  for(const h of hist){
    if(h.date <= dateStr) match = h.title; else break;
  }
  // A date before the earliest recorded change still gets the earliest
  // known title, rather than showing blank.
  return match || hist[0].title;
}
export function currentJobTitle(){
  return jobTitleAsOf(todayISO());
}
export function upsertJobTitleHistory(dateStr, title, endDate){
  const hist = myProfile.jobTitleHistory;
  const existing = hist.find(h=> h.date === dateStr);
  const entry = existing || {date:dateStr};
  entry.title = title;
  if(endDate) entry.endDate = endDate;
  else if(endDate === '') delete entry.endDate; // not given: keep it
  if(!existing) hist.push(entry);
  sortJobTitleHistory();
  myProfile.jobTitle = currentJobTitle();
}
// Which history entry (by original date) is currently open for inline
// editing in the history modal, if any.
state.jthEditingDate = null;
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
export async function saveProfile(successMsg){
  busySaving();
  try{
    const res = await store.set(PROFILE_KEY, JSON.stringify(myProfile));
    if(!res){ toast('Could not save profile', true); return false; }
    if(successMsg) toast(successMsg); else { $('save-indicator').textContent='All changes saved'; $('save-dot').classList.remove('busy'); }
    return true;
  }catch(e){
    saveFailed(e, 'Could not save profile');
    return false;
  }
}
export function renderAvatar(){
  const circle = $('avatar-circle');
  if(safeDataUrl(myProfile.avatar)){
    circle.innerHTML = `<img src="${escapeHtml(safeDataUrl(myProfile.avatar))}" alt="Profile photo">`;
  } else {
    const initial = (myProfile.username || (state.currentUser && state.currentUser.email) || '?').trim().charAt(0).toUpperCase();
    circle.innerHTML = '';
    circle.textContent = initial || '?';
  }
  updateNavProfileSlot();
}
function updateNavProfileSlot(){
  const slot = $('nav-profile-slot');
  if(!slot) return;
  const label = escapeHtml(myProfile.username) || 'Profile';
  slot.innerHTML = safeDataUrl(myProfile.avatar)
    ? `<img src="${escapeHtml(safeDataUrl(myProfile.avatar))}" alt=""><span class="tab-lbl"${myProfile.username ? ' translate="no"' : ''}>${label}</span>`
    : `${icon('profile')}<span class="tab-lbl"${myProfile.username ? ' translate="no"' : ''}>${label}</span>`;
}

export function setupProfileData() {
  $('btn-jobstart-save').addEventListener('click', saveJobStartDate);
  $('avatar-input').addEventListener('change', (ev)=>{
    const file = ev.target.files && ev.target.files[0];
    if(!file) return;
    // Accept any image type (PNG, JPG/JPEG, GIF, WEBP, HEIC, BMP, SVG, etc.),
    // whether picked from the device's photo gallery or a general file browser.
    // Some pickers (esp. "Files" on mobile) leave file.type blank, so fall back
    // to checking the extension when the MIME type isn't reported.
    const isImageType = file.type.startsWith('image/');
    const isImageExt = /\.(png|jpe?g|gif|webp|bmp|heic|heif|avif|svg|tiff?)$/i.test(file.name || '');
    if(!isImageType && !isImageExt){ toast('Choose an image file', true); return; }
    const img = new Image();
    const reader = new FileReader();
    reader.onload = (e)=>{
      img.onload = async ()=>{
        const size = 240;
        const canvas = document.createElement('canvas');
        canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext('2d');
        const scale = Math.max(size/img.width, size/img.height);
        const w = img.width*scale, h = img.height*scale;
        ctx.drawImage(img, (size-w)/2, (size-h)/2, w, h);
        myProfile.avatar = canvas.toDataURL('image/jpeg', 0.85);
        renderAvatar();
        await saveProfile('Profile photo updated');
      };
      img.onerror = ()=>{
        toast('Could not read that image — try a different file', true);
      };
      img.src = e.target.result;
    };
    reader.onerror = ()=>{
      toast('Could not read that image — try a different file', true);
    };
    reader.readAsDataURL(file);
    ev.target.value = '';
  });
  $('btn-avatar-remove').addEventListener('click', async ()=>{
    if(!myProfile.avatar) return;
    myProfile.avatar = '';
    renderAvatar();
    await saveProfile('Profile photo removed');
  });
}
