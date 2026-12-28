import { state } from '../../state.js';
import { escapeHtml, safeColor } from '../../utils/amount-input.js';
import { $ } from '../../utils/format.js';
import { activityMonthSummary } from '../../domain/activities.js';

// This month's activities on the Overview page.

export function renderOverviewActivities(y, m){
  const el = $('ov-activities-grid');
  if(!el) return;
  const stats = activityMonthSummary(y, m);
  const shown = state.activityTypes.filter(t => t.enabled !== false);
  if(shown.length === 0){
    el.innerHTML = '<div class="empty">No activity types set up — add some in the Calendar tab.</div>';
    return;
  }
  el.innerHTML = shown.map(t => {
    const n = stats[t.id] || 0;
    // Holiday counts individual holidays (a day with two stacked counts
    // as 2, see countActivityInstances), so label it accordingly instead
    // of implying it's a day count like every other activity type.
    const unit = t.id === 'holiday' ? `holiday${n===1?'':'s'}` : `day${n===1?'':'s'}`;
    return `
    <div class="act-tile${n ? '' : ' act-tile--none'}" style="--act:${safeColor(t.color)};">
      <span class="act-tile__icon">${escapeHtml(t.icon)}</span>
      <div class="act-tile__words"><span data-saved>${escapeHtml(t.name)}</span><b>${n} ${unit}</b></div>
    </div>`;
  }).join('');
}
