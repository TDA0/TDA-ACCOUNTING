import { state } from '../state.js';
import { activityTypeById, saveActivityTypes } from './activities.js';

// ---------- holidays of a day ----------
// A holiday day carries the 'holiday' activity and its names in their own list:
// { activities: ['holiday', ...], note, holidays: ['Labour Day', ...] }.
// Days saved before that list existed kept the names in the note, joined with
// " & ". They are read as holidays here, and stored the new way the next time
// the day is saved.
const isHoliday = (rec) => Array.isArray(rec?.activities) && rec.activities.includes('holiday');
const isOldShape = (rec) => isHoliday(rec) && !Array.isArray(rec.holidays);
const textOf = (v) => typeof v === 'string' ? v.trim() : '';
const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();

export function cleanNames(names){
  return names.map(textOf).filter((name, i, all) => name && all.findIndex(other => sameName(other, name)) === i);
}
export function holidayNames(rec){
  if(!isHoliday(rec)) return [];
  return cleanNames(isOldShape(rec) ? textOf(rec.note).split(/\s+&\s+/) : rec.holidays);
}
/* What the user wrote about the day, without the holiday names. */
export const dayNote = (rec) => !rec || isOldShape(rec) ? '' : textOf(rec.note);

export function makeDay({ activities, note = '', holidays = [] }){
  const day = { activities: [...new Set(activities)], note };
  if(isHoliday(day)) day.holidays = cleanNames(holidays);
  return day;
}

/* Puts holidays on their days, next to what is already there. The caller saves. */
export async function addHolidays(rows){
  if(!activityTypeById('holiday')){
    state.activityTypes.push({id:'holiday', icon:'🎉', name:'Holiday', color:'#9C4438', enabled:true});
    await saveActivityTypes();
  }
  const result = { added: 0, alreadyPresent: 0, skippedBadDate: 0 };
  for(const { date, name } of rows){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date || '')){ result.skippedBadDate++; continue; }
    const rec = state.activityRecords[date];
    const before = holidayNames(rec);
    const holidays = cleanNames([...before, name]);
    if(isHoliday(rec) && holidays.length === before.length){ result.alreadyPresent++; continue; }
    state.activityRecords[date] = makeDay({ activities: [...(rec?.activities || []), 'holiday'], note: dayNote(rec), holidays });
    result.added++;
  }
  return result;
}
