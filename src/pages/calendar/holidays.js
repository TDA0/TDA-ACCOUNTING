import { askConfirm } from '../../components/confirm.js';
import { icon } from '../../icons/icons.js';
import { state } from '../../state.js';
import { MONTH_NAMES } from '../../state.js';
import { store } from '../../services/storage.js';
import { $ } from '../../utils/format.js';
import { fetchJsonRobust } from '../../services/fetch-json.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { activityTypeById, countActivityDays, saveActivityRecords, saveActivityTypes } from '../../domain/activities.js';
import { closeModal, openModal } from '../../components/dialogs.js';
import { actCalState, renderActivityCalendar, renderActivityStats, renderActivityTypeManager } from './calendar.js';
import { renderOverviewActivities } from '../report/activity-report.js';
import { wirePasswordToggle } from '../auth/auth.js';

// ---------- public holidays auto-load ----------
// Fetches a country's public holidays for a year, then hands them to the
// review modal below instead of writing straight to the calendar — the
// person can edit dates/names, drop rows they don't want, or reject the
// whole batch before anything is actually saved. Uses the same merge
// behavior as the bulk-apply tool — any activities already logged on
// that day (work, gym, etc.) are kept.
//
// Lebanon (LB) is served from a small built-in dataset below instead of
// a live API call: no free no-key holiday API covers Lebanon, and every
// one that does (Calendarific, HolidayAPI, AbstractAPI, etc.) requires
// signing up for a key, which fails the "just works, no setup" bar for
// the one country this feature exists for. The dataset covers 2025-2027
// and is refreshed by hand periodically. Every other country still goes
// through Nager.Date, which is free, keyless, and CORS-enabled, but
// doesn't include Lebanon in its country list.
//
// Fixed-date holidays (New Year, Christmas, Independence Day, etc.) are
// reliable indefinitely. Islamic-calendar holidays (Eid al-Fitr, Eid
// al-Adha, Islamic New Year, Ashura, the Prophet's Birthday) shift ~11
// days earlier each Gregorian year and are only confirmed close to the
// date by moon sighting — the dates below are the best pre-announcement
// estimates and are marked "(est.)"; they can be off by a day and are
// editable in the review step like anything else.
const LEBANON_HOLIDAYS = {
  2025: [
    ['01-01','New Year\'s Day'], ['01-06','Armenian Christmas'], ['02-09','St Maron\'s Day'],
    ['02-14','Rafic Hariri Memorial Day'], ['03-25','Feast of the Annunciation'],
    ['03-31','Eid al-Fitr (est.)'], ['04-01','Eid al-Fitr Holiday (est.)'],
    ['04-18','Good Friday'], ['04-20','Easter Sunday'], ['04-21','Easter Monday'],
    ['04-25','Orthodox Good Friday'], ['04-27','Orthodox Easter'], ['04-28','Orthodox Easter Monday'],
    ['05-01','Labour Day'], ['05-06','Martyrs\' Day'], ['05-25','Liberation and Resistance Day'],
    ['06-06','Eid al-Adha (est.)'], ['06-07','Eid al-Adha Holiday (est.)'],
    ['06-27','Islamic New Year (est.)'], ['07-05','Ashura (est.)'],
    ['08-15','Feast of the Assumption'], ['09-05','Prophet\'s Birthday (est.)'],
    ['11-22','Independence Day'], ['12-25','Christmas Day']
  ],
  2026: [
    ['01-01','New Year\'s Day'], ['01-06','Armenian Christmas'], ['02-09','St Maron\'s Day'],
    ['02-14','Rafic Hariri Memorial Day'], ['03-20','Eid al-Fitr (est.)'], ['03-21','Eid al-Fitr Holiday (est.)'],
    ['03-25','Feast of the Annunciation'], ['04-03','Good Friday'], ['04-05','Easter Sunday'],
    ['04-06','Easter Monday'], ['04-10','Orthodox Good Friday'], ['04-12','Orthodox Easter'],
    ['04-13','Orthodox Easter Monday'], ['05-01','Labour Day'], ['05-06','Martyrs\' Day'],
    ['05-25','Liberation and Resistance Day'], ['05-27','Eid al-Adha (est.)'], ['05-28','Eid al-Adha Holiday (est.)'],
    ['06-17','Islamic New Year (est.)'], ['06-26','Ashura (est.)'],
    ['08-15','Feast of the Assumption'], ['08-25','Prophet\'s Birthday (est.)'],
    ['11-22','Independence Day'], ['12-25','Christmas Day']
  ],
  2027: [
    ['01-01','New Year\'s Day'], ['01-06','Armenian Christmas'], ['02-09','St Maron\'s Day'],
    ['02-14','Rafic Hariri Memorial Day'], ['03-09','Eid al-Fitr (est.)'], ['03-10','Eid al-Fitr Holiday (est.)'],
    ['03-25','Feast of the Annunciation'], ['03-26','Good Friday'], ['03-28','Easter Sunday'],
    ['03-29','Easter Monday'], ['04-30','Orthodox Good Friday'], ['05-02','Orthodox Easter'],
    ['05-03','Orthodox Easter Monday'], ['05-01','Labour Day'], ['05-06','Martyrs\' Day'],
    ['05-16','Eid al-Adha (est.)'], ['05-17','Eid al-Adha Holiday (est.)'], ['05-25','Liberation and Resistance Day'],
    ['06-06','Islamic New Year (est.)'], ['06-15','Ashura (est.)'],
    ['08-14','Prophet\'s Birthday (est.)'], ['08-15','Feast of the Assumption'],
    ['11-22','Independence Day'], ['12-25','Christmas Day']
  ]
};
// Persisted the same way as every other setting in this app (exchange
// rate, language, fuel prices, profile, ...): through `store`, which
// saves to the signed-in user's account (Supabase) when logged in, so
// it follows them to any device, and falls back to local storage only
// when there's no account to attach it to. Raw localStorage would only
// ever live on this one browser/device and never travel with the rest
// of the user's data.
const HOLIDAY_SOURCE_KEY = 'holidayApiSource';
const CALENDARIFIC_KEY_KEY = 'calendarificApiKey';
function syncHolidaySourceUI(){
  const isCalendarific = $('holiday-api-source').value === 'calendarific';
  $('holiday-calendarific-key-row').style.display = isCalendarific ? '' : 'none';
  $('holiday-calendarific-hint').style.display = isCalendarific ? '' : 'none';
}
export async function loadHolidayApiSettings(){
  try{
    const res = await store.get(HOLIDAY_SOURCE_KEY);
    if(res && res.value && $('holiday-api-source')) $('holiday-api-source').value = res.value;
  }catch(e){ /* keep default */ }
  try{
    const res = await store.get(CALENDARIFIC_KEY_KEY);
    if(res && res.value && $('holiday-calendarific-key')) $('holiday-calendarific-key').value = res.value;
  }catch(e){ /* keep blank */ }
  syncHolidaySourceUI();
}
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
async function fetchHolidaysFromNager(country, year){
  // Nager.Date's original host (date.nager.at) doesn't send CORS
  // headers, so a direct browser fetch() to it fails with a generic
  // network error — which is what was showing up here as "check your
  // connection and try again" even on a perfectly good connection.
  // Their newer host, nagerholidays.com, serves the same data and is
  // explicitly CORS-enabled for browser use, so we call that instead.
  let holidays;
  try{
    holidays = await fetchJsonRobust(`https://nagerholidays.com/api/v4/Holidays/${country}/${year}`);
  }catch(fetchErr){
    if(fetchErr && fetchErr.status === 404){
      throw Object.assign(new Error(`This free API doesn't have holiday data for "${country}". Try the Calendarific source above, or use "Import from calendar file (.ics)" below.`), {isKnown:true});
    }
    throw fetchErr;
  }
  if(!Array.isArray(holidays) || holidays.length === 0) return [];
  return holidays
    .filter(h => h && h.date)
    .map(h => ({date: h.date, name: h.localName || h.name || h.localizedName || ''}));
}
async function fetchHolidaysFromCalendarific(country, year){
  const key = ($('holiday-calendarific-key').value || '').trim();
  if(!key){
    throw Object.assign(new Error('Paste a free Calendarific API key above first — sign up at calendarific.com/signup.'), {isKnown:true});
  }
  let data;
  try{
    data = await fetchJsonRobust(`https://calendarific.com/api/v2/holidays?api_key=${encodeURIComponent(key)}&country=${encodeURIComponent(country)}&year=${year}`);
  }catch(fetchErr){
    if(fetchErr && (fetchErr.status === 401 || fetchErr.status === 403)){
      throw Object.assign(new Error('Calendarific rejected that API key — double-check it was pasted correctly.'), {isKnown:true});
    }
    if(fetchErr && fetchErr.status === 429){
      throw Object.assign(new Error("Calendarific's free-tier request limit was hit for this key — try again later or use a different key."), {isKnown:true});
    }
    throw fetchErr;
  }
  // Calendarific reports some errors with a 200 status and the detail
  // inside meta, so check that too rather than only relying on the
  // HTTP status.
  if(data && data.meta && data.meta.code && data.meta.code !== 200){
    throw Object.assign(new Error((data.meta.error_detail) || 'Calendarific reported an error for that request.'), {isKnown:true});
  }
  const holidays = data && data.response && Array.isArray(data.response.holidays) ? data.response.holidays : [];
  return holidays
    .filter(h => h && h.date && h.date.iso)
    .map(h => ({date: h.date.iso.slice(0,10), name: h.name || ''}));
}
function getLebanonHolidays(year){
  const rows = LEBANON_HOLIDAYS[year];
  if(!rows){
    throw Object.assign(new Error(`The built-in Lebanon list only covers ${Object.keys(LEBANON_HOLIDAYS).join(', ')} so far. Try the Calendarific source above for ${year}, or use "Import from calendar file (.ics)" below.`), {isKnown:true});
  }
  return rows.map(([md, name]) => ({date: `${year}-${md}`, name}));
}

// ---------- public holidays: review/edit/apply/reject modal ----------
// Shared by both sources (the API loader above, and left generic enough
// to reuse if another holiday source is ever added). Each row can be
// individually accepted (checkbox ticked = will be applied), rejected
// (unticked = skipped but still visible), edited in place, or removed
// outright with 🗑️. Nothing touches activityRecords until "Apply
// selected" is clicked.
let pendingApiHolidays = null; // array of {date, name, include} under review
let pendingApiHolidayYear = null;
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
function syncHolidayClearUI(){
  const scope = $('holiday-clear-scope').value;
  $('holiday-clear-year-row').style.display = (scope === 'year' || scope === 'month') ? '' : 'none';
  $('holiday-clear-month-row').style.display = (scope === 'month') ? '' : 'none';
}

export function setupHolidays() {
  if($('holiday-year')) $('holiday-year').value = new Date().getFullYear();
  if($('holiday-api-source')){
    $('holiday-api-source').addEventListener('change', ()=>{
      syncHolidaySourceUI();
      store.set(HOLIDAY_SOURCE_KEY, $('holiday-api-source').value).catch(()=>{});
    });
  }
  $('holiday-calendarific-key') && $('holiday-calendarific-key').addEventListener('input', ()=>{
    store.set(CALENDARIFIC_KEY_KEY, $('holiday-calendarific-key').value.trim()).catch(()=>{});
  });
  wirePasswordToggle('holiday-calendarific-key-toggle', 'holiday-calendarific-key');
  $('holiday-load-btn') && $('holiday-load-btn').addEventListener('click', async ()=>{
    const country = $('holiday-country').value;
    const year = parseInt($('holiday-year').value, 10) || new Date().getFullYear();
    const source = $('holiday-api-source').value;
    const statusEl = $('holiday-status');
    const btn = $('holiday-load-btn');
    btn.disabled = true;
    statusEl.dataset.tone = 'muted';
    statusEl.textContent = 'Fetching holidays…';
    try{
      let holidays;
      if(source === 'calendarific'){
        holidays = await fetchHolidaysFromCalendarific(country, year);
      }else if(source === 'nager'){
        holidays = await fetchHolidaysFromNager(country, year);
      }else{
        // Automatic: use the built-in offline list for Lebanon (always
        // available, no network needed), and Nager.Date for everything
        // else, since that's the free no-key option that covers the most
        // other countries.
        holidays = country === 'LB' ? getLebanonHolidays(year) : await fetchHolidaysFromNager(country, year);
      }
      if(!Array.isArray(holidays) || holidays.length === 0){
        statusEl.dataset.tone = 'bad';
        statusEl.textContent = 'No holiday data found for that country/year.';
        return;
      }
      pendingApiHolidays = holidays
        .map(h => ({date: h.date, name: h.name, include:true}))
        .sort((a,b)=> a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
      pendingApiHolidayYear = year;
      statusEl.textContent = '';
      renderHolidayPreview();
      openModal('modal-holiday-preview');
    }catch(e){
      statusEl.dataset.tone = 'bad';
      statusEl.textContent = (e && e.isKnown) ? e.message : '' + (e.message || 'Could not fetch holidays — check your connection and try again.');
    }finally{
      btn.disabled = false;
    }
  });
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
