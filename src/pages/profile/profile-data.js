import { icon } from '../../icons/icons.js';
import { state } from '../../state.js';
import { PROFILE_KEY, myProfile } from '../../state.js';
import { markLoadFailed, saveFailed, store } from '../../services/storage.js';
import { $, todayISO } from '../../utils/format.js';
import { escapeHtml, safeDataUrl } from '../../utils/amount-input.js';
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
export function renderAvatar(){
  const circle = $('avatar-circle');
  if(safeDataUrl(myProfile.avatar)){
    circle.innerHTML = `<img src="${escapeHtml(safeDataUrl(myProfile.avatar))}" alt="Profile photo">`;
  } else {
    const initial = (myProfile.username || (state.currentUser && state.currentUser.email) || '?').trim().charAt(0).toUpperCase();
    circle.innerHTML = '';
    circle.textContent = initial || '?';
  }
  updateNavProfileSlot();
}
function updateNavProfileSlot(){
  const slot = $('nav-profile-slot');
  if(!slot) return;
  const label = escapeHtml(myProfile.username) || 'Profile';
  slot.innerHTML = safeDataUrl(myProfile.avatar)
    ? `<img src="${escapeHtml(safeDataUrl(myProfile.avatar))}" alt=""><span class="tab-lbl"${myProfile.username ? ' translate="no"' : ''}>${label}</span>`
    : `${icon('profile')}<span class="tab-lbl"${myProfile.username ? ' translate="no"' : ''}>${label}</span>`;
}

export function setupProfileData() {
  $('avatar-input').addEventListener('change', (ev)=>{
    const file = ev.target.files && ev.target.files[0];
    if(!file) return;
    // Accept any image type (PNG, JPG/JPEG, GIF, WEBP, HEIC, BMP, SVG, etc.),
    // whether picked from the device's photo gallery or a general file browser.
    // Some pickers (esp. "Files" on mobile) leave file.type blank, so fall back
    // to checking the extension when the MIME type isn't reported.
    const isImageType = file.type.startsWith('image/');
    const isImageExt = /\.(png|jpe?g|gif|webp|bmp|heic|heif|avif|svg|tiff?)$/i.test(file.name || '');
    if(!isImageType && !isImageExt){ toast('Choose an image file', true); return; }
    const img = new Image();
    const reader = new FileReader();
    reader.onload = (e)=>{
      img.onload = async ()=>{
        const size = 240;
        const canvas = document.createElement('canvas');
        canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext('2d');
        const scale = Math.max(size/img.width, size/img.height);
        const w = img.width*scale, h = img.height*scale;
        ctx.drawImage(img, (size-w)/2, (size-h)/2, w, h);
        myProfile.avatar = canvas.toDataURL('image/jpeg', 0.85);
        renderAvatar();
        await saveProfile('Profile photo updated');
      };
      img.onerror = ()=>{
        toast('Could not read that image — try a different file', true);
      };
      img.src = e.target.result;
    };
    reader.onerror = ()=>{
      toast('Could not read that image — try a different file', true);
    };
    reader.readAsDataURL(file);
    ev.target.value = '';
  });
  $('btn-avatar-remove').addEventListener('click', async ()=>{
    if(!myProfile.avatar) return;
    myProfile.avatar = '';
    renderAvatar();
    await saveProfile('Profile photo removed');
  });
}
