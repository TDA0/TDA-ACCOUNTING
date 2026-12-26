// The online sources of public holidays.
import { fetchJsonRobust } from '../../services/fetch-json.js';
import { $ } from '../../utils/format.js';

export async function fetchHolidaysFromNager(country, year){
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

export async function fetchHolidaysFromCalendarific(country, year){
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
