// Keeps a page that stays open past midnight on the right day. Phones keep
// pages open for days.
import { scheduleSyncRender } from './refresh-pages.js';
import { processRecurringTransactions } from '../services/run-recurring.js';
import { actCalState } from '../pages/calendar/calendar.js';
import { calState } from '../pages/stats/calendar-overview.js';
import { state } from '../state.js';
import { $, todayISO } from '../utils/format.js';

let shownDay = '';

/* The calendars and the period on Statistics go on to the new month or year too, unless
   the person had turned them to another one. */
function moveOn(before, today){
  for(const [id, length] of [['stats-day', 10], ['stats-month', 7], ['stats-year', 4]]){
    if($(id).value === before.slice(0, length)) $(id).value = today.slice(0, length);
  }
  const [oldYear, oldMonth] = before.split('-').map(Number), [year, month] = today.split('-').map(Number);
  for(const shown of [actCalState, calState]){
    if(shown.year === oldYear && shown.month === oldMonth - 1) Object.assign(shown, { year, month: month - 1 });
  }
}

async function checkDay(){
  const today = todayISO();
  if(document.visibilityState !== 'visible' || today === shownDay) return;
  // A date the user picked stays, and so does the date of something being
  // edited; only yesterday's "today" moves along.
  [['f-date', state.editingId], ['rec-start', state.editingRecurringId], ['bill-start', state.editingBillId]]
    .forEach(([id, editing]) => { if(!editing && $(id).value === shownDay) $(id).value = today; });
  moveOn(shownDay, today);
  shownDay = today;
  await processRecurringTransactions();
  scheduleSyncRender();
}

export function startNewDayWatch(){
  shownDay = todayISO();
  setInterval(checkDay, 60 * 1000);
  document.addEventListener('visibilitychange', checkDay);
}
