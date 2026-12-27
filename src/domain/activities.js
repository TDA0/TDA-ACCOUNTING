import { state } from '../state.js';
import { markLoadFailed, saveFailed, store } from '../services/storage.js';
import { $, isoLocal, todayISO } from '../utils/format.js';
import { busySaving, toast } from '../components/toast.js';
import { sameValue } from '../services/combine-changes.js';
import { holidayNames } from './holidays.js';
import { applyActivityRecords, applyActivityTypes } from '../services/records.js';

// ---------- storage: activity types & calendar records ----------
// activityTypes: [{id, icon, name, color, enabled}]
// activityRecords: { 'YYYY-MM-DD': { activities:[typeId,...], note:'', holidays:[name,...] } }
// (holidays only on days with the 'holiday' activity, see holidays.js)
// Both are per-user data via the same store adapter used everywhere else
// in the app (Supabase -> host window.storage -> localStorage), so this
// never touches or overlaps another user's data, and never mutates any
// existing financial key.
const ACT_TYPES_KEY = 'activityTypes';
const ACT_RECORDS_KEY = 'activityRecords';
const DEFAULT_ACTIVITY_TYPES = [
  {id:'work',    icon:'💼', name:'Work',    color:'#2F6478', enabled:true},
  {id:'dayoff',  icon:'🏖️', name:'Day Off', color:'#A9803F', enabled:true},
  {id:'holiday', icon:'🎉', name:'Holiday', color:'#9C4438', enabled:true},
  {id:'gym',     icon:'🏋️', name:'Gym',     color:'#3E6B4F', enabled:true},
  {id:'home',    icon:'🏠', name:'Home',    color:'#7a7358', enabled:true},
  {id:'study',   icon:'📚', name:'Study',   color:'#1E3D32', enabled:true},
  {id:'travel',  icon:'🚗', name:'Travel',  color:'#9C4438', enabled:true},
  {id:'other',   icon:'⭐', name:'Other',   color:'#C9A96A', enabled:true}
];
state.activityTypes = DEFAULT_ACTIVITY_TYPES.map(t=>({...t}));
// Still exactly as every account starts with it.
export const isUnchangedType = (type) => DEFAULT_ACTIVITY_TYPES.some(t => sameValue(t, type));
state.activityRecords = {};

export async function loadActivityTypes(){
  try{
    const res = await store.get(ACT_TYPES_KEY);
    if(res && res.value){
      applyActivityTypes(JSON.parse(res.value));
    } else {
      await saveActivityTypes();
    }
  }catch(e){ markLoadFailed(ACT_TYPES_KEY); return; }
  // Rolling out a new built-in type (Holiday) to accounts that already
  // had a saved activityTypes list from before it existed. Only adds it
  // if missing — never touches or reorders anything the user already
  // has, and never re-adds a type the user deliberately deleted... except
  // this one, since it's a newly introduced built-in, not one that could
  // have existed to be deleted yet.
  if(!activityTypeById('holiday')){
    state.activityTypes.push({id:'holiday', icon:'🎉', name:'Holiday', color:'#9C4438', enabled:true});
    await saveActivityTypes();
  }
}
export async function saveActivityTypes(successMsg){
  busySaving();
  try{
    const res = await store.set(ACT_TYPES_KEY, JSON.stringify(state.activityTypes));
    if(!res){ toast('Could not save activity types', true); return false; }
    if(successMsg) toast(successMsg); else { $('save-indicator').textContent='All changes saved'; $('save-dot').classList.remove('busy'); }
    return true;
  }catch(e){
    saveFailed(e, 'Could not save activity types');
    return false;
  }
}
export async function loadActivityRecords(){
  try{
    const res = await store.get(ACT_RECORDS_KEY);
    applyActivityRecords(res && res.value ? JSON.parse(res.value) : {});
  }catch(e){
    markLoadFailed(ACT_RECORDS_KEY);
  }
}
export async function saveActivityRecords(successMsg){
  busySaving();
  try{
    const res = await store.set(ACT_RECORDS_KEY, JSON.stringify(state.activityRecords));
    if(!res){ toast('Could not save', true); return false; }
    toast(successMsg || 'Saved');
    return true;
  }catch(e){
    saveFailed(e, 'Could not save');
    return false;
  }
}

export function activityTypeById(id){ return state.activityTypes.find(t=>t.id===id); }
export function enabledActivityTypes(){ return state.activityTypes.filter(t=>t.enabled !== false); }
export function dayRecord(dateStr){ return state.activityRecords[dateStr] || null; }
function dayHasActivity(dateStr, typeId){
  const rec = state.activityRecords[dateStr];
  return !!(rec && Array.isArray(rec.activities) && rec.activities.includes(typeId));
}
// Counts days (optionally restricted to a given year, and year+month)
// that include the given activity type id, regardless of whether that
// type still exists in activityTypes (deleting a type only removes it
// from the manager/quick-pick list, it never rewrites historical days).
export function countActivityDays(typeId, {year, month} = {}){
  let n = 0;
  for(const dateStr in state.activityRecords){
    const rec = state.activityRecords[dateStr];
    if(!rec || !Array.isArray(rec.activities) || !rec.activities.includes(typeId)) continue;
    const d = new Date(dateStr + 'T00:00:00');
    if(year !== undefined && d.getFullYear() !== year) continue;
    if(month !== undefined && d.getMonth() !== month) continue;
    n++;
  }
  return n;
}
// Same restriction (year, year+month) as countActivityDays, but for
// 'holiday' specifically counts individual holidays rather than days —
// a day with two holidays counts as 2, not 1. Falls back to countActivityDays
// for every other type, where "one day = one instance" already holds.
export function countActivityInstances(typeId, {year, month} = {}){
  if(typeId !== 'holiday') return countActivityDays(typeId, {year, month});
  let n = 0;
  for(const dateStr in state.activityRecords){
    const rec = state.activityRecords[dateStr];
    if(!rec || !Array.isArray(rec.activities) || !rec.activities.includes('holiday')) continue;
    const d = new Date(dateStr + 'T00:00:00');
    if(year !== undefined && d.getFullYear() !== year) continue;
    if(month !== undefined && d.getMonth() !== month) continue;
    n += holidayNames(rec).length || 1;
  }
  return n;
}
export function gymStreaks(){
  const gymDates = Object.keys(state.activityRecords)
    .filter(d => dayHasActivity(d, 'gym'))
    .sort();
  if(gymDates.length === 0) return {current:0, longest:0, daysWithout:null};
  const gymSet = new Set(gymDates);
  // Longest run of consecutive calendar days present in gymSet.
  let longest = 0, run = 0, prev = null;
  gymDates.forEach(d=>{
    const dt = new Date(d+'T00:00:00');
    if(prev){
      const diffDays = Math.round((dt - prev) / 86400000);
      run = diffDays === 1 ? run + 1 : 1;
    } else {
      run = 1;
    }
    longest = Math.max(longest, run);
    prev = dt;
  });
  // Current streak: walk backward day-by-day from today while gym is marked.
  let current = 0;
  let cursor = new Date(todayISO() + 'T00:00:00');
  // Today not logged yet doesn't break a streak that was alive yesterday.
  if(!gymSet.has(isoLocal(cursor))) cursor.setDate(cursor.getDate() - 1);
  while(gymSet.has(isoLocal(cursor))){
    current++;
    cursor.setDate(cursor.getDate() - 1);
  }
  // Days without gym: gap since the most recent gym day (0 if today has gym).
  const lastGym = new Date(gymDates[gymDates.length-1] + 'T00:00:00');
  const todayDt = new Date(todayISO() + 'T00:00:00');
  const daysWithout = Math.max(0, Math.round((todayDt - lastGym) / 86400000));
  return {current, longest, daysWithout};
}

export function activityMonthSummary(y, m){
  const stats = {};
  state.activityTypes.forEach(t=>{ stats[t.id] = countActivityInstances(t.id, {year:y, month:m}); });
  return stats;
}
