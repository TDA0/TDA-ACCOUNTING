import { askConfirm } from '../../components/confirm.js';
import { countActivityDays, saveActivityRecords } from '../../domain/activities.js';
import { renderActivityTypeManager } from './activity-types.js';
import { actCalState, renderActivityCalendar, renderActivityStats } from './calendar.js';
import { MONTH_NAMES, state } from '../../state.js';
import { $ } from '../../utils/format.js';
import { renderOverviewActivities } from '../overview/activities-card.js';

// Clears holidays for a month, a year or all time.

function syncHolidayClearUI(){
  const scope = $('holiday-clear-scope').value;
  $('holiday-clear-year-row').style.display = (scope === 'year' || scope === 'month') ? '' : 'none';
  $('holiday-clear-month-row').style.display = (scope === 'month') ? '' : 'none';
}

export function setupClearHolidays() {
  // ---------- public holidays: clear ----------
  // Removes the built-in 'holiday' activity — and its note (the holiday's
  // name) — from days (optionally scoped to a year or a single month).
  // Only the 'holiday' tag and note are touched; any other activity logged
  // that day is left alone. If nothing else is left on the day (no other
  // activity, note now empty), the whole record is removed.
  if($('holiday-clear-month')){
    $('holiday-clear-month').innerHTML = MONTH_NAMES.map((name,i)=>`<option value="${i}">${name}</option>`).join('');
  }
  if($('holiday-clear-year')) $('holiday-clear-year').value = new Date().getFullYear();
  $('holiday-clear-scope') && $('holiday-clear-scope').addEventListener('change', syncHolidayClearUI);
  syncHolidayClearUI();
  $('holiday-clear-btn') && $('holiday-clear-btn').addEventListener('click', async ()=>{
    const scope = $('holiday-clear-scope').value;
    const statusEl = $('holiday-clear-status');
    let filterYear, filterMonth;
    if(scope !== 'all'){
      filterYear = parseInt($('holiday-clear-year').value, 10);
      if(!Number.isFinite(filterYear)){
        statusEl.dataset.tone = 'bad';
        statusEl.textContent = 'Enter a year first.';
        return;
      }
    }
    if(scope === 'month') filterMonth = parseInt($('holiday-clear-month').value, 10);

    const n = countActivityDays('holiday', {year: filterYear, month: filterMonth});
    if(n === 0){
      statusEl.dataset.tone = 'muted';
      statusEl.textContent = 'No holidays found for that range.';
      return;
    }
    const label = scope === 'all' ? 'all time' : scope === 'year' ? `${filterYear}` : `${MONTH_NAMES[filterMonth]} ${filterYear}`;
    if(!(await askConfirm('Clear these holidays?', `${n} day${n===1?'':'s'} will lose the Holiday mark and name (${label}). Other activities are kept.`, 'Clear holidays'))) return;

    const btn = $('holiday-clear-btn');
    btn.disabled = true;
    let cleared = 0;
    for(const dateStr in state.activityRecords){
      const rec = state.activityRecords[dateStr];
      if(!rec || !Array.isArray(rec.activities) || !rec.activities.includes('holiday')) continue;
      const d = new Date(dateStr + 'T00:00:00');
      if(filterYear !== undefined && d.getFullYear() !== filterYear) continue;
      if(filterMonth !== undefined && d.getMonth() !== filterMonth) continue;
      const remaining = rec.activities.filter(a => a !== 'holiday');
      if(remaining.length === 0){
        delete state.activityRecords[dateStr];
      } else {
        rec.activities = remaining;
        rec.note = '';
      }
      cleared++;
    }
    const ok = await saveActivityRecords(`Cleared ${cleared} holiday${cleared===1?'':'s'}`);
    btn.disabled = false;
    if(ok){
      statusEl.dataset.tone = 'good';
      statusEl.textContent = `Removed the Holiday tag and name from ${cleared} day${cleared===1?'':'s'}.`;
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
