import { $ } from '../utils/format.js';
import { spreadFrom } from '../components/motion.js';

// ---------- app settings (device-local: theme + quick add visibility) ----------
// Plain localStorage on purpose, not the account-scoped `store` — these
// are per-browser display preferences, not ledger data, so they apply
// instantly (see the inline <head> script) and work in local-only mode
// too, with no async round-trip needed before the app renders correctly.
// A backup takes them along, and a restore fills in what was never chosen on this device.
const THEME_KEY = 'tda_theme';
const QUICKADD_VISIBLE_KEY = 'tda_quickadd_visible';

// The look is 'light', 'dark', 'auto', which follows the device, or 'time', which is dark
// between two times of the day. index.html reads the same keys.
const HOURS_KEY = 'tda_dark_hours';
const deviceDark = matchMedia('(prefers-color-scheme: dark)');
const LOOKS = ['light', 'dark', 'auto', 'time'];
const TIME = '(?:[01]\\d|2[0-3]):[0-5]\\d';
const isHours = (text)=> new RegExp(`^${TIME}-${TIME}$`).test(text) && text.slice(0, 5) !== text.slice(6);
let look = 'light';
let hours = ['19:00', '07:00'];
function isNight(){
  const now = new Date().toTimeString().slice(0, 5), [from, to] = hours;
  // From evening to morning passes midnight.
  return from < to ? now >= from && now < to : now >= from || now < to;
}
const isDark = ()=> look === 'dark' || (look === 'auto' && deviceDark.matches) || (look === 'time' && isNight());
const showLook = ()=>{ document.documentElement.dataset.theme = isDark() ? 'dark' : 'light'; };
function savedLook(){
  try{
    const saved = localStorage.getItem(THEME_KEY);
    return LOOKS.includes(saved) ? saved : 'light';
  }catch(e){ return 'light'; }
}
function savedHours(){
  try{
    const saved = localStorage.getItem(HOURS_KEY) || '';
    return isHours(saved) ? saved.split('-') : hours;
  }catch(e){ return hours; }
}
function chooseLook(chosen, picture){
  look = chosen;
  try{ localStorage.setItem(THEME_KEY, look); }catch(e){}
  $('dark-hours').hidden = look !== 'time';
  spreadLook(picture);
}
function spreadLook(picture){
  // Nothing spreads when the page already looks like this.
  if(isDark() === (document.documentElement.dataset.theme === 'dark')) return;
  spreadFrom(picture, showLook);
}
function setupDarkHours(){
  const fields = [$('dark-from'), $('dark-to')];
  fields.forEach((field, i)=>{ field.value = hours[i]; });
  $('dark-hours').hidden = look !== 'time';
  let typing;
  fields.forEach(field=> field.addEventListener('change', ()=>{
    clearTimeout(typing);
    const chosen = fields.map(({ value })=> value);
    const problem = !chosen.every(Boolean) ? 'Choose both times.' : chosen[0] === chosen[1] ? 'Choose two different times.' : '';
    $('dark-hours-status').textContent = problem;
    if(problem) return;
    hours = chosen;
    try{ localStorage.setItem(HOURS_KEY, hours.join('-')); }catch(e){}
    // A keyboard changes the time digit by digit: the page waits for the last one.
    typing = setTimeout(()=> spreadLook(field), 700);
  }));
  // The hour may pass while the page is open, or while the phone sleeps.
  const checkTime = ()=>{ if(look === 'time') showLook(); };
  setInterval(checkTime, 20000);
  document.addEventListener('visibilitychange', checkTime);
}
function applyQuickAddVisibility(visible, persist){
  document.documentElement.classList.toggle('quick-add-hidden', !visible);
  if($('setting-quickadd-toggle')) $('setting-quickadd-toggle').checked = visible;
  if(persist){ try{ localStorage.setItem(QUICKADD_VISIBLE_KEY, visible ? 'shown' : 'hidden'); }catch(e){} }
}
const CHOICES = {
  look: { key: THEME_KEY, isKnown: (v)=> LOOKS.includes(v) },
  darkHours: { key: HOURS_KEY, isKnown: isHours },
  quickAdd: { key: QUICKADD_VISIBLE_KEY, isKnown: (v)=> ['shown', 'hidden'].includes(v) }
};
/* What was chosen on this device: { look, darkHours, quickAdd }, without the ones left as they were. */
export function displayChoices(){
  const chosen = {};
  for(const [name, { key, isKnown }] of Object.entries(CHOICES)){
    try{
      const saved = localStorage.getItem(key);
      if(isKnown(saved)) chosen[name] = saved;
    }catch{ /* storage is blocked: nothing was kept */ }
  }
  return chosen;
}
/* The choices in a backup that this device doesn't have yet. */
export function displayToRestore(saved){
  const here = displayChoices();
  return Object.fromEntries(Object.keys(CHOICES)
    .filter(name => !here[name] && typeof saved?.[name] === 'string' && CHOICES[name].isKnown(saved[name]))
    .map(name => [name, saved[name]]));
}
/* Answers whether they could be kept. */
export function restoreDisplay(choices){
  try{ for(const [name, value] of Object.entries(choices)) localStorage.setItem(CHOICES[name].key, value); }
  catch{ return false; }
  look = savedLook();
  hours = savedHours();
  showLook();
  $('dark-hours').hidden = look !== 'time';
  $('dark-from').value = hours[0];
  $('dark-to').value = hours[1];
  document.querySelectorAll('[name="setting-theme"]').forEach(option=>{ option.checked = option.value === look; });
  if(choices.quickAdd) applyQuickAddVisibility(choices.quickAdd === 'shown', false);
  return true;
}
export function initAppSettings(){
  look = savedLook();
  hours = savedHours();
  showLook();
  deviceDark.addEventListener('change', showLook);
  setupDarkHours();
  document.querySelectorAll('[name="setting-theme"]').forEach(option=>{
    option.checked = option.value === look;
    option.addEventListener('change', ()=> chooseLook(option.value, option.closest('label')));
  });
  applyQuickAddVisibility(!document.documentElement.classList.contains('quick-add-hidden'), false);
  $('setting-quickadd-toggle').addEventListener('change', (e)=> applyQuickAddVisibility(e.target.checked, true));
}
