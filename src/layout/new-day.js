// Keeps a page that stays open past midnight on the right day. Phones keep
// pages open for days.
import { scheduleSyncRender } from './refresh-pages.js';
import { processRecurringTransactions } from '../services/run-recurring.js';
import { state } from '../state.js';
import { $, todayISO } from '../utils/format.js';

let shownDay = '';

async function checkDay(){
  const today = todayISO();
  if(document.visibilityState !== 'visible' || today === shownDay) return;
  // A date the user picked stays, and so does the date of something being
  // edited; only yesterday's "today" moves along.
  [['f-date', state.editingId], ['rec-start', state.editingRecurringId], ['bill-start', state.editingBillId]]
    .forEach(([id, editing]) => { if(!editing && $(id).value === shownDay) $(id).value = today; });
  shownDay = today;
  await processRecurringTransactions();
  scheduleSyncRender();
}

export function startNewDayWatch(){
  shownDay = todayISO();
  setInterval(checkDay, 60 * 1000);
  document.addEventListener('visibilitychange', checkDay);
}
