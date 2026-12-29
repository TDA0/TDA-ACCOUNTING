import { $ } from '../utils/format.js';
import { spreadFrom } from '../components/motion.js';

// ---------- app settings (device-local: theme + quick add visibility) ----------
// Plain localStorage on purpose, not the account-scoped `store` — these
// are per-browser display preferences, not ledger data, so they apply
// instantly (see the inline <head> script) and work in local-only mode
// too, with no async round-trip needed before the app renders correctly.
const THEME_KEY = 'tda_theme';
const QUICKADD_VISIBLE_KEY = 'tda_quickadd_visible';

// The look is 'light', 'dark', 'auto', which follows the device, or 'time', which is dark
// between two times of the day. index.html reads the same keys.
const HOURS_KEY = 'tda_dark_hours';
const deviceDark = matchMedia('(prefers-color-scheme: dark)');
const LOOKS = ['light', 'dark', 'auto', 'time'];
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
    return /^\d\d:\d\d-\d\d:\d\d$/.test(saved) ? saved.split('-') : hours;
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
