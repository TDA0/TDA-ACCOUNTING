import { plainError } from '../../services/plain-error.js';
import { waitOn } from '../../components/loading.js';
import { store } from '../../services/storage.js';
import { isYear } from '../../utils/input-limits.js';
import { $ } from '../../utils/format.js';
import { wirePasswordToggle } from '../../components/password-toggle.js';
import { fetchHolidaysFromCalendarific, fetchHolidaysFromNager } from './holiday-sources.js';
import { getLebanonHolidays } from './lebanon-holidays.js';
import { reviewHolidays } from './review-holidays.js';

// ---------- public holidays: fetch ----------
// Fetches a country's public holidays for a year, then hands them to the
// review window (review-holidays.js) instead of writing straight to the
// calendar. Lebanon comes from a built-in list, other countries from the
// sources in holiday-sources.js.
//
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
  // Asked for at once: the page only opens when both have answered.
  await Promise.all([[HOLIDAY_SOURCE_KEY, 'holiday-api-source'], [CALENDARIFIC_KEY_KEY, 'holiday-calendarific-key']].map(async ([key, field]) => {
    try{
      const res = await store.get(key);
      if(res && res.value && $(field)) $(field).value = res.value;
    }catch(e){ /* keep what the page starts with */ }
  }));
  syncHolidaySourceUI();
}
export const holidaySource = () => $('holiday-api-source').value;
export const isHolidaySource = (id) => [...$('holiday-api-source').options].some(o => o.value === id);
export async function setHolidaySource(id){
  $('holiday-api-source').value = id;
  syncHolidaySourceUI();
  try{ await store.set(HOLIDAY_SOURCE_KEY, id); }catch{ /* best effort only */ }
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
    if(!isYear(year)){
      statusEl.dataset.tone = 'bad';
      statusEl.textContent = 'Enter a year from 1900 to 2100';
      $('holiday-year').focus();
      return;
    }
    const btn = $('holiday-load-btn');
    const done = waitOn(btn);
    statusEl.dataset.tone = 'busy';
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
      statusEl.textContent = '';
      reviewHolidays(holidays, year);
    }catch(e){
      statusEl.dataset.tone = 'bad';
      statusEl.textContent = plainError(e, 'Could not fetch holidays — check your connection and try again.');
    }finally{
      done();
    }
  });
}
