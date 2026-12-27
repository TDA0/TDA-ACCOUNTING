import { scrollStyle } from '../../components/motion.js';
import { askConfirm } from '../../components/confirm.js';
import { toast } from '../../components/toast.js';
import { activityTypeById, saveActivityTypes } from '../../domain/activities.js';
import { icon } from '../../icons/icons.js';
import { actCalState, renderActivityCalendar } from './calendar.js';
import { addRecord, onPress } from '../../services/add-record.js';
import { state } from '../../state.js';
import { escapeHtml, safeColor } from '../../utils/amount-input.js';
import { $ } from '../../utils/format.js';
import { renderOverviewActivities } from '../overview/activities-card.js';

// The list of activity types and its form.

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

export function setupActivityTypes() {
  // Activity Types manager is tucked away behind a button — tap to show/hide.
  $('acttype-toggle').addEventListener('click', ()=>{
    const card = $('acttype-card');
    const show = card.style.display === 'none';
    card.style.display = show ? '' : 'none';
    $('acttype-toggle').setAttribute('aria-expanded', show ? 'true' : 'false');
    if(show) card.scrollIntoView({behavior:scrollStyle(), block:'nearest'});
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
