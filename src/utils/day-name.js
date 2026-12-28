import { isoLocal } from './format.js';

// Made once: a list asks for dozens of names on every key press of a search.
const format = (parts) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', ...parts });
const WITH_WEEKDAY = format({ weekday: 'short' }), WITH_YEAR = format({ year: 'numeric' });

/* "Today", "Yesterday" or the date in words. Days of another year say which one, unless
   underMonth: the list then has the month and year above it. */
export function dayName(iso, now = new Date(), { underMonth = false } = {}){
  const day = new Date(iso + 'T00:00:00');
  if(iso === isoLocal(now)) return 'Today';
  if(iso === isoLocal(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return 'Yesterday';
  if(Number.isNaN(day.getTime())) return String(iso);
  return (underMonth || day.getFullYear() === now.getFullYear() ? WITH_WEEKDAY : WITH_YEAR).format(day);
}
