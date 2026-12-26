import { closeModal, openModal } from '../../components/dialogs.js';
import { activityTypeById, saveActivityRecords, saveActivityTypes } from '../../domain/activities.js';
import { icon } from '../../icons/icons.js';
import { renderActivityTypeManager } from './activity-types.js';
import { actCalState, renderActivityCalendar, renderActivityStats } from './calendar.js';
import { state } from '../../state.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { $ } from '../../utils/format.js';
import { renderOverviewActivities } from '../overview/activities-card.js';

// The window to check fetched holidays before they are added to the calendar.

// Shared by every holiday source. Each row can be
// individually accepted (checkbox ticked = will be applied), rejected
// (unticked = skipped but still visible), edited in place, or removed
// outright with 🗑️. Nothing touches activityRecords until "Apply
// selected" is clicked.
let pendingApiHolidays = null; // array of {date, name, include} under review
let pendingApiHolidayYear = null;

// Combines multiple holiday names that land on the same day into one
// note, e.g. "Christmas Day & Boxing Day" — instead of only keeping
// whichever holiday was applied first. Skips re-adding a name that's
// already part of the note (so re-fetching the same country/year
// doesn't pile up duplicates).
export function mergeHolidayNote(existingNote, newName){
  const name = (newName || '').trim();
  if(!name) return existingNote || '';
  if(!existingNote) return name;
  const parts = existingNote.split(/\s*&\s*/).map(p => p.trim().toLowerCase());
  if(parts.includes(name.toLowerCase())) return existingNote;
  return `${existingNote} & ${name}`;
}

function renderHolidayPreview(){
  const listEl = $('holiday-preview-list');
  const n = pendingApiHolidays ? pendingApiHolidays.length : 0;
  const nIncluded = pendingApiHolidays ? pendingApiHolidays.filter(h=>h.include).length : 0;
  if(n === 0){
    listEl.innerHTML = '<p class="jth-empty">Nothing left to review — every row was removed.</p>';
  } else {
    listEl.innerHTML = pendingApiHolidays.map((h, i) => `
      <div class="icsprev-row${h.include ? '' : ' rejected'}">
        <input type="checkbox" class="icsprev-check" data-idx="${i}" ${h.include ? 'checked' : ''} title="${h.include ? 'Included — will be applied' : 'Rejected — will be skipped'}">
        <input type="date" class="icsprev-date" value="${escapeHtml(h.date)}" data-idx="${i}">
        <input type="text" class="icsprev-name" value="${escapeHtml(h.name || '')}" placeholder="Holiday name" maxlength="80" data-idx="${i}">
        <button aria-label="Remove this holiday" type="button" class="icsprev-del" data-idx="${i}" title="Remove this holiday">${icon('delete')}</button>
      </div>
    `).join('');
  }
  $('holiday-preview-sub').textContent = n === 0
    ? `No holidays left to review for ${pendingApiHolidayYear}.`
    : `${n} holiday${n===1?'':'s'} found for ${pendingApiHolidayYear} — ${nIncluded} selected. Edit any date or name, tick/untick to apply or reject, or remove a row.`;
  $('holiday-preview-confirm').disabled = nIncluded === 0;
  $('holiday-preview-confirm').textContent = nIncluded === 0 ? 'Nothing selected' : `Apply ${nIncluded} holiday${nIncluded===1?'':'s'}`;
}

function closeHolidayPreview(){
  pendingApiHolidays = null;
  pendingApiHolidayYear = null;
  closeModal('modal-holiday-preview');
}

export function reviewHolidays(holidays, year){
  pendingApiHolidays = holidays
    .map(h => ({date: h.date, name: h.name, include:true}))
    .sort((a,b)=> a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  pendingApiHolidayYear = year;
  renderHolidayPreview();
  openModal('modal-holiday-preview');
}

export function setupReviewHolidays() {
  $('holiday-preview-list') && $('holiday-preview-list').addEventListener('input', (e)=>{
    if(!pendingApiHolidays) return;
    const idx = e.target.dataset.idx;
    if(idx === undefined) return;
    const i = parseInt(idx, 10);
    if(!pendingApiHolidays[i]) return;
    if(e.target.classList.contains('icsprev-date')) pendingApiHolidays[i].date = e.target.value;
    else if(e.target.classList.contains('icsprev-name')) pendingApiHolidays[i].name = e.target.value;
  });
  $('holiday-preview-list') && $('holiday-preview-list').addEventListener('change', (e)=>{
    if(!pendingApiHolidays || !e.target.classList.contains('icsprev-check')) return;
    const i = parseInt(e.target.dataset.idx, 10);
    if(!pendingApiHolidays[i]) return;
    pendingApiHolidays[i].include = e.target.checked;
    renderHolidayPreview();
  });
  $('holiday-preview-list') && $('holiday-preview-list').addEventListener('click', (e)=>{
    const delBtn = e.target.closest('.icsprev-del');
    if(!delBtn || !pendingApiHolidays) return;
    pendingApiHolidays.splice(parseInt(delBtn.dataset.idx, 10), 1);
    renderHolidayPreview();
  });
  $('holiday-preview-selectall') && $('holiday-preview-selectall').addEventListener('click', ()=>{
    if(!pendingApiHolidays) return;
    pendingApiHolidays.forEach(h=> h.include = true);
    renderHolidayPreview();
  });
  $('holiday-preview-selectnone') && $('holiday-preview-selectnone').addEventListener('click', ()=>{
    if(!pendingApiHolidays) return;
    pendingApiHolidays.forEach(h=> h.include = false);
    renderHolidayPreview();
  });
  $('modal-holiday-preview-close') && $('modal-holiday-preview-close').addEventListener('click', closeHolidayPreview);
  $('holiday-preview-cancel') && $('holiday-preview-cancel').addEventListener('click', ()=>{
    const statusEl = $('holiday-status');
    statusEl.dataset.tone = 'muted';
    statusEl.textContent = 'Rejected — nothing was added to your calendar.';
    closeHolidayPreview();
  });
  $('holiday-preview-confirm') && $('holiday-preview-confirm').addEventListener('click', async ()=>{
    if(!pendingApiHolidays) return;
    const toApply = pendingApiHolidays.filter(h => h.include);
    if(toApply.length === 0) return;
    const statusEl = $('holiday-status');
    const btn = $('holiday-preview-confirm');
    const original = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Applying…';
    if(!activityTypeById('holiday')){
      state.activityTypes.push({id:'holiday', icon:'🎉', name:'Holiday', color:'#9C4438', enabled:true});
      await saveActivityTypes();
    }
    let added = 0, skippedBadDate = 0, alreadyPresent = 0;
    toApply.forEach(h=>{
      const dateStr = h.date;
      if(!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)){ skippedBadDate++; return; }
      const existing = state.activityRecords[dateStr];
      const existingActs = (existing && existing.activities) || [];
      const existingNote = (existing && existing.note) || '';
      const newName = (h.name || '').trim();
      let note;
      if(existingActs.includes('holiday') && existingNote){
        // Already a holiday day with a name — stack additional holiday
        // names onto the same note (e.g. two holidays landing on the same
        // date) instead of skipping the day outright.
        note = mergeHolidayNote(existingNote, newName);
        if(note === existingNote){ alreadyPresent++; return; } // exact duplicate, nothing to add
      } else {
        note = existingNote || newName;
      }
      state.activityRecords[dateStr] = {
        activities: Array.from(new Set([...existingActs, 'holiday'])),
        note
      };
      added++;
    });
    const year = pendingApiHolidayYear;
    const ok = await saveActivityRecords(`Applied ${added} holiday${added===1?'':'s'} for ${year}`);
    btn.disabled = false;
    btn.textContent = original;
    closeHolidayPreview();
    if(ok){
      statusEl.dataset.tone = 'good';
      const extras = [];
      if(alreadyPresent) extras.push(`${alreadyPresent} already on your calendar`);
      if(skippedBadDate) extras.push(`${skippedBadDate} row${skippedBadDate===1?'':'s'} skipped — missing/invalid date`);
      statusEl.textContent = `Marked ${added} holiday${added===1?'':'s'} on your calendar for ${year}` + (extras.length ? ` (${extras.join(', ')})` : '') + '.';
      renderActivityTypeManager();
      renderActivityCalendar();
      renderActivityStats();
      renderOverviewActivities(actCalState.year, actCalState.month);
    } else {
      statusEl.dataset.tone = 'bad';
      statusEl.textContent = 'Could not save — try again.';
    }
  });
}
