import { $ } from '../utils/format.js';
import { spreadFrom } from '../components/motion.js';

// ---------- app settings (device-local: theme + quick add visibility) ----------
// Plain localStorage on purpose, not the account-scoped `store` — these
// are per-browser display preferences, not ledger data, so they apply
// instantly (see the inline <head> script) and work in local-only mode
// too, with no async round-trip needed before the app renders correctly.
const THEME_KEY = 'tda_theme';
const QUICKADD_VISIBLE_KEY = 'tda_quickadd_visible';

// The look is 'light', 'dark', or 'auto', which follows the device. index.html reads the same key.
const deviceDark = matchMedia('(prefers-color-scheme: dark)');
const LOOKS = ['light', 'dark', 'auto'];
let look = 'light';
const isDark = ()=> look === 'dark' || (look === 'auto' && deviceDark.matches);
const showLook = ()=>{ document.documentElement.dataset.theme = isDark() ? 'dark' : 'light'; };
function savedLook(){
  try{
    const saved = localStorage.getItem(THEME_KEY);
    return LOOKS.includes(saved) ? saved : 'light';
  }catch(e){ return 'light'; }
}
function chooseLook(chosen, picture){
  look = chosen;
  try{ localStorage.setItem(THEME_KEY, look); }catch(e){}
  // Nothing spreads when the page already looks like this.
  if(isDark() === (document.documentElement.dataset.theme === 'dark')) return;
  spreadFrom(picture, showLook);
}
function applyQuickAddVisibility(visible, persist){
  document.documentElement.classList.toggle('quick-add-hidden', !visible);
  if($('setting-quickadd-toggle')) $('setting-quickadd-toggle').checked = visible;
  if(persist){ try{ localStorage.setItem(QUICKADD_VISIBLE_KEY, visible ? 'shown' : 'hidden'); }catch(e){} }
}
export function initAppSettings(){
  look = savedLook();
  showLook();
  deviceDark.addEventListener('change', showLook);
  document.querySelectorAll('[name="setting-theme"]').forEach(option=>{
    option.checked = option.value === look;
    option.addEventListener('change', ()=> chooseLook(option.value, option.closest('label')));
  });
  applyQuickAddVisibility(!document.documentElement.classList.contains('quick-add-hidden'), false);
  $('setting-quickadd-toggle').addEventListener('change', (e)=> applyQuickAddVisibility(e.target.checked, true));
}
