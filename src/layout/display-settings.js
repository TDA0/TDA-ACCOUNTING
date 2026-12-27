import { $ } from '../utils/format.js';

// ---------- app settings (device-local: theme + quick add visibility) ----------
// Plain localStorage on purpose, not the account-scoped `store` — these
// are per-browser display preferences, not ledger data, so they apply
// instantly (see the inline <head> script) and work in local-only mode
// too, with no async round-trip needed before the app renders correctly.
const THEME_KEY = 'tda_theme';
const QUICKADD_VISIBLE_KEY = 'tda_quickadd_visible';

function applyTheme(isDark, persist){
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
  if($('setting-darkmode-toggle')) $('setting-darkmode-toggle').checked = isDark;
  if(persist){ try{ localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light'); }catch(e){} }
}
function applyQuickAddVisibility(visible, persist){
  document.documentElement.classList.toggle('quick-add-hidden', !visible);
  if($('setting-quickadd-toggle')) $('setting-quickadd-toggle').checked = visible;
  if(persist){ try{ localStorage.setItem(QUICKADD_VISIBLE_KEY, visible ? 'shown' : 'hidden'); }catch(e){} }
}
export function initAppSettings(){
  applyTheme(document.documentElement.dataset.theme === 'dark', false);
  applyQuickAddVisibility(!document.documentElement.classList.contains('quick-add-hidden'), false);
  $('setting-darkmode-toggle').addEventListener('change', (e)=>{
    const root = document.documentElement;
    root.classList.add('theme-changing');
    applyTheme(e.target.checked, true);
    setTimeout(()=> root.classList.remove('theme-changing'), 300);
  });
  $('setting-quickadd-toggle').addEventListener('change', (e)=> applyQuickAddVisibility(e.target.checked, true));
}
