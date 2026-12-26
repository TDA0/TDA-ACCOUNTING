import { askConfirm } from '../../components/confirm.js';
import { icon } from '../../icons/icons.js';
import { state } from '../../state.js';
import { MONTH_NAMES } from '../../state.js';
import { addRecord, onPress } from '../../services/add-record.js';
import { $, todayISO } from '../../utils/format.js';
import { escapeHtml, safeColor } from '../../utils/amount-input.js';
import { toast } from '../../components/toast.js';
import { activityTypeById, countActivityDays, countActivityInstances, dayRecord, gymStreaks, saveActivityTypes } from '../../domain/activities.js';
import { openDayActivityModal } from './holiday-files.js';
import { renderOverviewActivities } from '../report/activity-report.js';

// ---------- activity calendar tracker ----------
export const actCalState = { year: new Date().getFullYear(), month: new Date().getMonth() };
state.dayModalDate = null; // the date currently open in the day-activity modal
state.dayModalSelected = []; // typeIds currently checked in that modal

// Bulk multi-day selection ("Select multiple days" mode on the calendar).
// Lets one activity (e.g. Holiday) get applied to several dates at once
// instead of opening the single-day modal over and over.
let bulkSelectMode = false;
export let bulkSelectedDates = new Set();
state.bulkModalSelected = []; // typeIds checked in the bulk-apply modal

export function renderActivityCalendar(){
  const y = actCalState.year, m = actCalState.month;
  $('actcal-title').textContent = MONTH_NAMES[m] + ' ' + y;
  const first = new Date(y, m, 1);
  // Monday-first offset: getDay() is 0=Sun..6=Sat, we want 0=Mon..6=Sun.
  const startOffset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(y, m+1, 0).getDate();
  const todayStr = todayISO();
  const weekdayLabels = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];

  let html = weekdayLabels.map(w=>`<div class="actcal-weekday">${w}</div>`).join('');
  for(let i=0;i<startOffset;i++) html += `<div class="actcal-cell empty"></div>`;

  for(let day=1; day<=daysInMonth; day++){
    const dateStr = `${y}-${String(m+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
    const rec = dayRecord(dateStr);
    const acts = (rec && rec.activities) || [];
    const isToday = dateStr === todayStr;
    const isSelected = bulkSelectMode && bulkSelectedDates.has(dateStr);
    const chips = acts.slice(0,6).map(id=>{
      const t = activityTypeById(id);
      if(!t) return '';
      // For Holiday specifically, the note holds the actual holiday
      // name(s) — multiple holidays landing on the same day are joined
      // with " & " (see mergeHolidayNote). Surface the full list in the
      // tooltip, and if there's more than one, show a small count badge
      // on the chip itself so it's visible at a glance without hovering.
      const holidayNames = (id === 'holiday' && rec && rec.note) ? rec.note.split(/\s*&\s*/).filter(Boolean) : [];
      const title = (id === 'holiday' && rec && rec.note) ? `${t.name}: ${rec.note}` : t.name;
      const chip = `<span class="actchip" style="--c:${safeColor(t.color)}" title="${escapeHtml(title)}"><span class="ic" data-saved>${escapeHtml(t.icon)}</span></span>`;
      if(holidayNames.length > 1){
        return `<span class="actchip-wrap" title="${escapeHtml(title)}">${chip}<span class="actchip-count">${holidayNames.length}</span></span>`;
      }
      return chip;
    }).join('');
    const more = acts.length > 6 ? `<span class="acmore">+${acts.length-6}</span>` : '';
    // A note is no longer shown as its own activity-style chip in the
    // dots row — instead a small 📝 pen badge sits in the cell's top
    // right corner, separate from the actual activity icons.
    const noteBadge = (rec && rec.note) ? `<span class="actcal-note-badge" title="${escapeHtml(rec.note)}">${icon('note')}</span>` : '';
    html += `
      <div class="actcal-cell${isToday ? ' today' : ''}${isSelected ? ' bulk-selected' : ''}" data-date="${dateStr}" role="button" tabindex="0">
        <span class="bulk-check">${icon('check')}</span>
        ${noteBadge}
        <span class="acn">${day}</span>
        <div class="acdots">${chips}${more}</div>
      </div>
    `;
  }
  for(let i=startOffset+daysInMonth; i%7; i++) html += `<div class="actcal-cell empty"></div>`;
  $('actcal-grid-wrap').innerHTML = html;
  $('actcal-grid-wrap').querySelectorAll('.actcal-cell:not(.empty)').forEach(cell=>{
    cell.addEventListener('click', ()=>{
      const dateStr = cell.dataset.date;
      if(bulkSelectMode){
        if(bulkSelectedDates.has(dateStr)) bulkSelectedDates.delete(dateStr);
        else bulkSelectedDates.add(dateStr);
        cell.classList.toggle('bulk-selected', bulkSelectedDates.has(dateStr));
        updateBulkBar();
      } else {
        openDayActivityModal(dateStr);
      }
    });
  });
}

export function updateBulkBar(){
  const n = bulkSelectedDates.size;
  $('actcal-bulk-count').textContent = n === 1 ? '1 day selected' : `${n} days selected`;
  $('actcal-bulk-apply').disabled = n === 0;
}

function setBulkSelectMode(on){
  bulkSelectMode = on;
  $('actcal-bulk-toggle').textContent = on ? 'Cancel selection' : 'Select multiple days';
  $('actcal-bulk-toggle').classList.toggle('active', on);
  $('actcal-bulk-bar').style.display = on ? 'flex' : 'none';
  if(!on) bulkSelectedDates.clear();
  updateBulkBar();
  renderActivityCalendar();
}

export function renderActivityStats(){
  const y = actCalState.year, m = actCalState.month;
  const workM = countActivityDays('work', {year:y, month:m});
  const workY = countActivityDays('work', {year:y});
  const offM = countActivityDays('dayoff', {year:y, month:m});
  const offY = countActivityDays('dayoff', {year:y});
  const holM = countActivityInstances('holiday', {year:y, month:m});
  const holY = countActivityInstances('holiday', {year:y});
  $('actstat-grid').innerHTML = `
    <div class="actstat-box"><div class="lbl">Work days (this month)</div><div class="val">${workM}</div></div>
    <div class="actstat-box dayoff"><div class="lbl">Days off (this month)</div><div class="val">${offM}</div></div>
    <div class="actstat-box"><div class="lbl">Work days (${y})</div><div class="val">${workY}</div></div>
    <div class="actstat-box dayoff"><div class="lbl">Days off (${y})</div><div class="val">${offY}</div></div>
    <div class="actstat-box"><div class="lbl">Holidays (this month)</div><div class="val">${holM}</div></div>
    <div class="actstat-box"><div class="lbl">Holidays (${y})</div><div class="val">${holY}</div></div>
  `;
  const gymM = countActivityDays('gym', {year:y, month:m});
  const gymY = countActivityDays('gym', {year:y});
  const streaks = gymStreaks();
  $('gymstat-grid').innerHTML = `
    <div class="actstat-box gym"><div class="lbl">Gym days (this month)</div><div class="val">${gymM}</div></div>
    <div class="actstat-box gym"><div class="lbl">Gym days (${y})</div><div class="val">${gymY}</div></div>
    <div class="actstat-box gym"><div class="lbl">Current streak</div><div class="val">${streaks.current}</div></div>
    <div class="actstat-box gym"><div class="lbl">Longest streak</div><div class="val">${streaks.longest}</div></div>
    <div class="actstat-box"><div class="lbl">Days without gym</div><div class="val">${streaks.daysWithout === null ? '—' : streaks.daysWithout}</div></div>
  `;
}

// Which activity type row (if any) is currently expanded into its
// inline edit form. Only one row can be in edit mode at a time — opening
// another row's pencil, or saving/deleting/pressing ✖️, closes it.
let editingActTypeId = null;

export function renderActivityTypeManager(){
  $('acttype-list').innerHTML = state.activityTypes.map(t => {
    if(t.id === editingActTypeId){
      return `
        <div class="acttype-row acttype-row-editing" data-id="${escapeHtml(t.id)}">
          <div class="acttype-edit-form">
            <div class="field-row">
              <div class="field">
                <label>Icon</label>
                <input type="text" class="acttype-edit-icon" value="${escapeHtml(t.icon)}" maxlength="4">
              </div>
              <div class="field">
                <label>Name</label>
                <input type="text" class="acttype-edit-name" value="${escapeHtml(t.name)}">
              </div>
              <div class="field">
                <label>Color</label>
                <input type="color" class="acttype-edit-color" value="${safeColor(t.color)}">
              </div>
            </div>
            <div class="acttype-actions">
              <button type="button" class="acttype-save" title="Save">Save</button>
              <button type="button" class="acttype-delete" title="Delete">Delete</button>
              <button aria-label="Leave edit mode" type="button" class="acttype-close" title="Leave edit mode">${icon('close')}</button>
            </div>
          </div>
        </div>
      `;
    }
    return `
    <div class="acttype-row${t.enabled === false ? ' disabled' : ''}" data-id="${escapeHtml(t.id)}">
      <div class="acttype-swatch" style="--c:${safeColor(t.color)}" data-saved>${escapeHtml(t.icon)}</div>
      <div class="acttype-name" data-saved>${escapeHtml(t.name)}</div>
      <div class="acttype-actions">
        <button type="button" class="acttype-toggle" title="${t.enabled === false ? 'Enable' : 'Disable'}">${t.enabled === false ? 'Off' : 'On'}</button>
        <button aria-label="Edit" type="button" class="acttype-edit" title="Edit">${icon('edit')}</button>
      </div>
    </div>
  `;
  }).join('') || '<p class="hint">No activity types yet.</p>';

  $('acttype-list').querySelectorAll('.acttype-row').forEach(row=>{
    const id = row.dataset.id;

    if(row.classList.contains('acttype-row-editing')){
      row.querySelector('.acttype-close').addEventListener('click', ()=>{
        editingActTypeId = null;
        renderActivityTypeManager();
      });
      row.querySelector('.acttype-save').addEventListener('click', async ()=>{
        const t = activityTypeById(id);
        if(!t) return;
        const newName = row.querySelector('.acttype-edit-name').value.trim();
        const newIcon = row.querySelector('.acttype-edit-icon').value.trim();
        const newColor = row.querySelector('.acttype-edit-color').value;
        if(!newName){ toast('Enter an activity name', true); return; }
        t.name = newName;
        t.icon = newIcon || t.icon;
        t.color = newColor || t.color;
        const ok = await saveActivityTypes('Activity type updated');
        if(ok){
          editingActTypeId = null;
          renderActivityTypeManager();
          renderActivityCalendar();
          renderOverviewActivities(actCalState.year, actCalState.month);
        }
      });
      row.querySelector('.acttype-delete').addEventListener('click', async ()=>{
        if(!(await askConfirm('Delete this activity type?', 'Past days keep their record, but you will not be able to pick it again.', 'Delete'))) return;
        state.activityTypes = state.activityTypes.filter(t=>t.id !== id);
        editingActTypeId = null;
        await saveActivityTypes('Activity type deleted');
        renderActivityTypeManager();
        renderActivityCalendar();
      });
      return;
    }

    row.querySelector('.acttype-toggle').addEventListener('click', async ()=>{
      const t = activityTypeById(id);
      if(!t) return;
      t.enabled = t.enabled === false ? true : false;
      await saveActivityTypes();
      renderActivityTypeManager();
    });
    row.querySelector('.acttype-edit').addEventListener('click', ()=>{
      editingActTypeId = id;
      renderActivityTypeManager();
    });
  });
}

export function setupCalendar() {
  $('actcal-bulk-toggle').addEventListener('click', ()=> setBulkSelectMode(!bulkSelectMode));
  // Public Holidays card is tucked away behind a button — tap to show/hide.
  $('holiday-toggle').addEventListener('click', ()=>{
    const card = $('holiday-card');
    const show = card.style.display === 'none';
    card.style.display = show ? '' : 'none';
    $('holiday-toggle').setAttribute('aria-expanded', show ? 'true' : 'false');
    if(show) card.scrollIntoView({behavior:'smooth', block:'nearest'});
  });
  // Activity Types manager is tucked away behind a button — tap to show/hide.
  $('acttype-toggle').addEventListener('click', ()=>{
    const card = $('acttype-card');
    const show = card.style.display === 'none';
    card.style.display = show ? '' : 'none';
    $('acttype-toggle').setAttribute('aria-expanded', show ? 'true' : 'false');
    if(show) card.scrollIntoView({behavior:'smooth', block:'nearest'});
  });
  $('actcal-bulk-cancel').addEventListener('click', ()=> setBulkSelectMode(false));
  $('actcal-bulk-clear').addEventListener('click', ()=>{
    bulkSelectedDates.clear();
    updateBulkBar();
    renderActivityCalendar();
  });
  $('actcal-bulk-selectall').addEventListener('click', ()=>{
    const y = actCalState.year, m = actCalState.month;
    const daysInMonth = new Date(y, m+1, 0).getDate();
    for(let day=1; day<=daysInMonth; day++){
      bulkSelectedDates.add(`${y}-${String(m+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`);
    }
    updateBulkBar();
    renderActivityCalendar();
  });

  onPress('acttype-add', async ()=>{
    const name = $('acttype-name').value.trim();
    const icon = $('acttype-icon').value.trim() || '⭐';
    const color = $('acttype-color').value || '#2F6478';
    if(!name){ toast('Enter an activity name', true); return; }
    const ok = await addRecord('activity', 'activityTypes', v => v, { icon, name, color, enabled:true }, ()=> saveActivityTypes('Activity type added'));
    if(!ok) return;
    $('acttype-name').value = '';
    $('acttype-icon').value = '';
    renderActivityTypeManager();
    renderActivityCalendar();
  });
}
