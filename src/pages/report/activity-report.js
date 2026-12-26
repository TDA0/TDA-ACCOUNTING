import { icon } from '../../icons/icons.js';
import { state } from '../../state.js';
import { MONTH_NAMES } from '../../state.js';
import { $ } from '../../utils/format.js';
import { escapeHtml, safeColor } from '../../utils/amount-input.js';
import { activityTypeById, countActivityInstances, dayRecord } from '../../domain/activities.js';

// ---------- printable activity calendar (used by the Report tab) ----------
function activityMonthSummary(y, m){
  const stats = {};
  state.activityTypes.forEach(t=>{ stats[t.id] = countActivityInstances(t.id, {year:y, month:m}); });
  return stats;
}
// ---- Overview tab: this month's activity snapshot ----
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
    <div class="stat-box" style="border-left-color:${safeColor(t.color)};">
      <div class="lbl" data-saved>${escapeHtml(t.icon)} ${escapeHtml(t.name)}</div>
      <div class="val">${n} ${unit}</div>
    </div>
  `;
  }).join('');
}
function activitySummaryGridHtml(y, m){
  const stats = activityMonthSummary(y, m);
  return `
    <div class="actcal-summary-grid">
      ${state.activityTypes.map(t => `
        <div class="stat-box" style="border-left-color:${safeColor(t.color)};">
          <div style="font-size:10.5px;text-transform:uppercase;letter-spacing:0.4px;color:var(--ink-soft);font-weight:700;margin-bottom:4px;" data-saved>${escapeHtml(t.icon)} ${escapeHtml(t.name)}</div>
          <div style="font-weight:700;font-size:17px;color:var(--sheet-brand);">${stats[t.id]||0}</div>
        </div>
      `).join('')}
    </div>
  `;
}
function printableActivityCalendarHtml(y, m){
  const first = new Date(y, m, 1);
  const startOffset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(y, m+1, 0).getDate();
  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;
  const weekdayLabels = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  const cellArr = [];
  for(let i=0;i<totalCells;i++){
    const day = i - startOffset + 1;
    if(day < 1 || day > daysInMonth){ cellArr.push('<td class="pad"></td>'); continue; }
    const dateStr = `${y}-${String(m+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
    const rec = dayRecord(dateStr);
    const acts = (rec && rec.activities) || [];
    const chips = acts.map(id=>{
      const t = activityTypeById(id);
      return t ? `<div class="pdchip" data-saved>${escapeHtml(t.icon)} ${escapeHtml(t.name)}</div>` : '';
    }).join('');
    // The note (e.g. a holiday's name, or several joined with " & ")
    // gets a small 📝 badge in the cell's top-right corner — matching
    // the interactive calendar — instead of being listed as if it were
    // another activity. The text itself still prints inline below the
    // activity chips, since a printed page can't show hover tooltips.
    const noteBadge = rec && rec.note ? `<span class="pd-note-badge" title="${escapeHtml(rec.note)}">${icon('note')}</span>` : '';
    const noteHtml = rec && rec.note ? `<div class="pdnote" data-saved>${escapeHtml(rec.note)}</div>` : '';
    cellArr.push(`<td><div class="pdn">${day}</div>${noteBadge}<div class="pdacts">${chips}${noteHtml}</div></td>`);
  }
  let bodyRows = '';
  for(let r=0;r<cellArr.length/7;r++){
    bodyRows += '<tr>' + cellArr.slice(r*7, r*7+7).join('') + '</tr>';
  }
  return `
    <table class="actcal-print">
      <thead><tr>${weekdayLabels.map(w=>`<th>${w}</th>`).join('')}</tr></thead>
      <tbody>${bodyRows}</tbody>
    </table>
  `;
}
export function activityReportHtml(y, m, genDate){
  return `
    <div class="report-section"><h3><span class="idx">A</span>Monthly Calendar — ${MONTH_NAMES[m]} ${y}</h3>
      ${printableActivityCalendarHtml(y, m)}
    </div>
    <div class="report-section"><h3><span class="idx">B</span>Activity Summary</h3>
      ${activitySummaryGridHtml(y, m)}
    </div>
  `;
}
export function activityYearReportHtml(y){
  const rows = state.activityTypes.map(t => ({
    t, months: Array.from({length:12}, (_,m)=> countActivityInstances(t.id, {year:y, month:m}))
  }));
  const table = `
    <table class="report-table">
      <thead><tr><th>Activity</th>${MONTH_NAMES.map(n=>`<th style="text-align:end;">${n.slice(0,3)}</th>`).join('')}<th style="text-align:end;">Year</th></tr></thead>
      <tbody>
        ${rows.map(r => `<tr><td data-saved>${escapeHtml(r.t.icon)} ${escapeHtml(r.t.name)}</td>${r.months.map(v=>`<td style="text-align:end;">${v||''}</td>`).join('')}<td style="text-align:end;font-weight:700;">${countActivityInstances(r.t.id, {year:y})}</td></tr>`).join('')}
      </tbody>
    </table>
  `;
  return `
    <div class="report-section"><h3><span class="idx">A</span>Activity Summary — Year ${y}</h3>${table}</div>
  `;
}
