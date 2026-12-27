import { busySaving, toast } from '../components/toast.js';
import { applyBirthdays } from '../services/records.js';
import { markLoadFailed, saveFailed, store } from '../services/storage.js';
import { BIRTHDAYS_KEY, state } from '../state.js';
import { isRealDate } from './job-time.js';

// ---------- birthdays ----------
// One record per person: { id, name, who: 'family' | 'friend', day, month, year | null, enabled }.
// The calendar works out each year's date from it, so a birthday comes back every
// year and nothing is written to the days themselves.
// The user's own birthday always has the id MY_BIRTHDAY, so two devices can never
// store it twice. It has no name.
export const MY_BIRTHDAY = 'me';
export const isMine = (b) => b.id === MY_BIRTHDAY;
export const myBirthday = () => state.birthdays.find(isMine) || null;

export async function loadBirthdays(){
  try{
    const res = await store.get(BIRTHDAYS_KEY);
    applyBirthdays(res && res.value ? JSON.parse(res.value) : []);
  }catch(e){ markLoadFailed(BIRTHDAYS_KEY); }
}
export async function saveBirthdays(successMsg){
  busySaving();
  try{
    const res = await store.set(BIRTHDAYS_KEY, JSON.stringify(state.birthdays));
    if(!res){ toast('Could not save', true); return false; }
    toast(successMsg || 'Saved');
    return true;
  }catch(e){
    saveFailed(e, 'Could not save');
    return false;
  }
}

const pad = (n, length = 2) => String(n).padStart(length, '0');
const isoOf = (year, month, day) => `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
const LEAP_YEAR = 2024; // stands in for an unknown year, so 29 February is allowed
export const isRealBirthday = ({ day, month, year }) =>
  [day, month].every(Number.isInteger) && (year === null || year === undefined || Number.isInteger(year))
  && isRealDate(isoOf(year || LEAP_YEAR, month, day));

// The date it falls on that year. 29 February is kept on the 28th in other years.
function dateIn({ day, month }, year){
  const date = isoOf(year, month, day);
  return isRealDate(date) ? date : isoOf(year, month, day - 1);
}
const ageIn = (b, year) => b.year && year > b.year ? year - b.year : null;
const isShown = (b) => b.enabled !== false && isRealBirthday(b);

// Birthdays that fall on this date, the user's own first. None before the person was born.
export function birthdaysOn(date){
  const year = Number(date.slice(0, 4));
  return state.birthdays
    .filter(b => isShown(b) && !(b.year > year) && dateIn(b, year) === date)
    .map(b => ({ birthday: b, age: ageIn(b, year) }))
    .sort((a, b) => isMine(b.birthday) - isMine(a.birthday));
}
// How many birthdays fall between two dates, both included, by the same rules:
// { family, friend, mine }. Over several years a person counts once a year.
export function countBirthdays(start, end){
  const count = { family: 0, friend: 0, mine: 0 };
  for(let year = Number(start.slice(0, 4)); year <= Number(end.slice(0, 4)); year++){
    state.birthdays.filter(b => isShown(b) && !(b.year > year)).forEach(b => {
      const date = dateIn(b, year);
      if(date >= start && date <= end) count[isMine(b) ? 'mine' : (b.who === 'friend' ? 'friend' : 'family')]++;
    });
  }
  return count;
}
export const isMyBirthday = (date) => birthdaysOn(date).some(({ birthday }) => isMine(birthday));

// The next time it comes round, today included: { date, days, age }.
export function nextBirthday(b, today){
  if(!isRealBirthday(b)) return null;
  let year = Number(today.slice(0, 4));
  if(dateIn(b, year) < today) year++;
  const date = dateIn(b, year);
  return { date, days: Math.round((Date.parse(date) - Date.parse(today)) / 86400000), age: ageIn(b, year) };
}
// Birthdays from today up to this many days ahead, soonest first.
export function upcomingBirthdays(today, days){
  return state.birthdays.filter(isShown)
    .map(b => ({ birthday: b, ...nextBirthday(b, today) }))
    .filter(next => next.days <= days)
    .sort((a, b) => a.days - b.days);
}
