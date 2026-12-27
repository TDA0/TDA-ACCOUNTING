import { MONTH_NAMES, state } from '../../state.js';
import { escapeHtml, safeColor } from '../../utils/amount-input.js';
import { monthPeriod, tilesHtml } from './report-parts.js';
import { birthdaysOn, countBirthdays, isMine } from '../../domain/birthdays.js';
import { dayNote, holidayNames } from '../../domain/holidays.js';
import { activityMonthSummary, activityTypeById, countActivityInstances, dayRecord } from '../../domain/activities.js';

// ---------- printable activity calendar (used by the Report tab) ----------
// Birthdays stand in the summary after the activities, once any are saved.
const BIRTHDAYS_LABEL = '🎂 <span>Birthdays</span>';
function birthdaysInMonth(y, m){
  const { start, end } = monthPeriod(y, m), count = countBirthdays(start, end);
  return count.family + count.friend + count.mine;
}
function activitySummaryGridHtml(y, m){
  const stats = activityMonthSummary(y, m);
  const tiles = state.activityTypes.map(t => ({
    label: `${escapeHtml(t.icon)} ${escapeHtml(t.name)}`, saved: true, color: safeColor(t.color), value: stats[t.id] || 0,
  }));
  if(state.birthdays.length) tiles.push({ label: BIRTHDAYS_LABEL, value: birthdaysInMonth(y, m) });
  return tilesHtml(tiles);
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
    const names = holidayNames(rec);
    const holidayIcon = activityTypeById('holiday')?.icon || '🎉';
    const holidays = names.map(name => `<div class="pdchip" data-saved>${escapeHtml(holidayIcon)} ${escapeHtml(name)}</div>`).join('');
    const chips = acts.filter(id => id !== 'holiday' || !names.length).map(id=>{
      const t = activityTypeById(id);
      return t ? `<div class="pdchip" data-saved>${escapeHtml(t.icon)} ${escapeHtml(t.name)}</div>` : '';
    }).join('');
    const birthdays = birthdaysOn(dateStr).map(({ birthday: b }) => isMine(b)
      ? '<div class="pdchip">👑 <span>Birthday</span></div>'
      : `<div class="pdchip" translate="no">🎂 ${escapeHtml(b.name)}</div>`).join('');
    // A printed page can't show hover tooltips, so a note prints in full.
    const note = dayNote(rec);
    const noteHtml = note ? `<div class="pdnote" data-saved>${escapeHtml(note)}</div>` : '';
    cellArr.push(`<td><div class="pdn">${day}</div><div class="pdacts">${birthdays}${holidays}${chips}${noteHtml}</div></td>`);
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
export function activityReportHtml(y, m){
  return `
    <div class="report-section"><h3>Monthly Calendar — ${MONTH_NAMES[m]} ${y}</h3>
      ${printableActivityCalendarHtml(y, m)}
    </div>
    <div class="report-section"><h3>Activity Summary</h3>
      ${activitySummaryGridHtml(y, m)}
    </div>
  `;
}
export function activityYearReportHtml(y){
  const rows = state.activityTypes.map(t => ({
    t, months: Array.from({length:12}, (_,m)=> countActivityInstances(t.id, {year:y, month:m}))
  }));
  const monthCells = counts => counts.map(v => `<td class="num">${v||''}</td>`).join('');
  const birthdays = Array.from({length:12}, (_,m)=> birthdaysInMonth(y, m));
  const table = `
    <table class="report-table">
      <thead><tr><th>Activity</th>${MONTH_NAMES.map(n=>`<th class="num">${n.slice(0,3)}</th>`).join('')}<th class="num">Year</th></tr></thead>
      <tbody>
        ${rows.map(r => `<tr><td data-saved>${escapeHtml(r.t.icon)} ${escapeHtml(r.t.name)}</td>${monthCells(r.months)}<td class="num strong">${countActivityInstances(r.t.id, {year:y})}</td></tr>`).join('')}
        ${state.birthdays.length ? `<tr><td>${BIRTHDAYS_LABEL}</td>${monthCells(birthdays)}<td class="num strong">${birthdays.reduce((a, b) => a + b, 0)}</td></tr>` : ''}
      </tbody>
    </table>
  `;
  return `
    <div class="report-section"><h3>Activity Summary — Year ${y}</h3>${table}</div>
  `;
}
