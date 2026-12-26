import { PROFILE_KEY, myProfile, state } from '../../state.js';
import { markLoadFailed, saveFailed, store } from '../../services/storage.js';
import { $, todayISO } from '../../utils/format.js';
import { busySaving, toast } from '../../components/toast.js';
import { UNKNOWN_START, isRealDate } from '../../domain/job-time.js';

// Tracks whether a profile record has ever been saved for this account —
// the signal used to decide whether onboarding (username + photo) is
// still owed. Sets to true only when store.get() actually returns a
// saved record, so a brand-new account (nothing saved yet) reads false.
state.hasSavedProfile = false;
export async function loadProfile(){
  try{
    const res = await store.get(PROFILE_KEY);
    if(res && res.value){
      state.hasSavedProfile = true;
      applyProfile(JSON.parse(res.value));
    }
  }catch(e){ markLoadFailed(PROFILE_KEY); }
}
export function applyProfile(parsed){
  myProfile.username = parsed.username || '';
  myProfile.avatar = parsed.avatar || '';
  myProfile.notifyOptIn = !!parsed.notifyOptIn;
  myProfile.jobTitle = parsed.jobTitle || '';
  // Left out, not blank, when there is none: a blank would look like a change
  // of its own when another device saves a date.
  if(isRealDate(parsed.jobStartDate)) myProfile.jobStartDate = parsed.jobStartDate;
  else delete myProfile.jobStartDate;
  myProfile.jobTitleHistory = Array.isArray(parsed.jobTitleHistory) ? parsed.jobTitleHistory.filter(h=>h && h.date && h.title) : [];
  // Older copies of this app only ever stored one current job title with
  // no date. If that's all we found, seed the history with it dated far
  // enough back that it still applies to any older report someone
  // generates — otherwise their one existing title would just vanish.
  if(myProfile.jobTitleHistory.length === 0 && myProfile.jobTitle){
    myProfile.jobTitleHistory = [{date:UNKNOWN_START, title: myProfile.jobTitle}];
  }
  sortJobTitleHistory();
}
export function sortJobTitleHistory(){
  myProfile.jobTitleHistory.sort((a,b)=> a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
}
// Returns the title that was in effect on a given YYYY-MM-DD date, so
// reports for old periods keep showing the title that applied back then
// instead of whatever the current title is.
export function jobTitleAsOf(dateStr){
  const hist = myProfile.jobTitleHistory;
  if(!hist || hist.length === 0) return myProfile.jobTitle || '';
  let match = '';
  for(const h of hist){
    if(h.date <= dateStr) match = h.title; else break;
  }
  // A date before the earliest recorded change still gets the earliest
  // known title, rather than showing blank.
  return match || hist[0].title;
}
export function currentJobTitle(){
  return jobTitleAsOf(todayISO());
}
export function upsertJobTitleHistory(dateStr, title, endDate){
  const hist = myProfile.jobTitleHistory;
  const existing = hist.find(h=> h.date === dateStr);
  const entry = existing || {date:dateStr};
  entry.title = title;
  if(endDate) entry.endDate = endDate;
  else if(endDate === '') delete entry.endDate; // not given: keep it
  if(!existing) hist.push(entry);
  sortJobTitleHistory();
  myProfile.jobTitle = currentJobTitle();
}
// Which history entry (by original date) is currently open for inline
// editing in the history modal, if any.
state.jthEditingDate = null;
export async function saveProfile(successMsg){
  busySaving();
  try{
    const res = await store.set(PROFILE_KEY, JSON.stringify(myProfile));
    if(!res){ toast('Could not save profile', true); return false; }
    if(successMsg) toast(successMsg); else { $('save-indicator').textContent='All changes saved'; $('save-dot').classList.remove('busy'); }
    return true;
  }catch(e){
    saveFailed(e, 'Could not save profile');
    return false;
  }
}

