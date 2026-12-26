import { state } from '../state.js';
import { $ } from '../utils/format.js';
import { saveReminderPrefs } from '../services/records.js';
import { renderReminders } from '../pages/overview/reminders.js';
import { renderRemPopoverList } from './reminder-list.js';
import { boardPosts, markVisibleNotificationsRead, renderNotifPopoverList, renderUpdatesList } from './inbox.js';

// ---------- shared popover chrome: tabs, position, open/close ----------
function setBellTab(tab){
  state.bellActiveTab = tab;
  document.querySelectorAll('#bell-popover-tabs button').forEach(b=>{
    b.classList.toggle('on', b.dataset.bellTab === tab);
  });
  $('rem-popover-list').style.display = tab === 'reminders' ? '' : 'none';
  $('notif-popover-list').style.display = tab === 'notifications' ? '' : 'none';
  $('upd-popover-wrap').style.display = tab === 'updates' ? '' : 'none';
  if(tab === 'reminders') renderRemPopoverList();
  else if(tab === 'updates'){ renderUpdatesList(); markVisibleNotificationsRead(boardPosts().map(n=>n.id)); }
  else { renderNotifPopoverList(); markVisibleNotificationsRead(); }
}
// Anchored with position:fixed and re-computed on open/scroll/resize
// so it stays correctly placed under the header/nav bar whether the
// header is full size or shrunk, and on any screen size — centered
// in the viewport rather than tucked under the bell itself, so it
// reads as a standalone panel instead of a little corner flyout.
function positionBellPopover(){
  const pop = $('bell-popover');
  if(!pop) return;
  const headerWrap = document.querySelector('.site-header-sticky');
  const headerBottom = headerWrap ? Math.max(0, headerWrap.getBoundingClientRect().bottom) : 0;
  pop.style.top = Math.round(headerBottom + 12) + 'px';
  pop.style.left = '50%';
  pop.style.right = 'auto';
  pop.style.transform = 'translateX(-50%)';
}
function onDocClickForBellPopover(ev){
  const pop = $('bell-popover');
  const btn = $('btn-bell');
  if(!pop) return;
  if(pop.contains(ev.target) || (btn && btn.contains(ev.target))) return;
  closeBellPopover();
}
function onKeydownForBellPopover(ev){
  if(ev.key === 'Escape') closeBellPopover();
}
function openBellPopover(){
  const pop = $('bell-popover');
  const btn = $('btn-bell');
  if(!pop) return;
  setBellTab(state.bellActiveTab);
  positionBellPopover();
  pop.classList.add('open');
  if(btn) btn.setAttribute('aria-expanded', 'true');
  document.addEventListener('click', onDocClickForBellPopover, true);
  document.addEventListener('keydown', onKeydownForBellPopover);
  window.addEventListener('resize', positionBellPopover);
  window.addEventListener('scroll', positionBellPopover, {passive:true});
}
function closeBellPopover(){
  const pop = $('bell-popover');
  const btn = $('btn-bell');
  if(!pop) return;
  pop.classList.remove('open');
  if(btn) btn.setAttribute('aria-expanded', 'false');
  document.removeEventListener('click', onDocClickForBellPopover, true);
  document.removeEventListener('keydown', onKeydownForBellPopover);
  window.removeEventListener('resize', positionBellPopover);
  window.removeEventListener('scroll', positionBellPopover);
}

async function onReminderPrefToggle(key, checkbox){
  state.reminderPrefs[key] = checkbox.checked;
  renderReminders();
  const labelMsg = key === 'enabled'
    ? (state.reminderPrefs.enabled ? 'Reminders turned on' : 'Reminders turned off')
    : 'Reminder settings saved';
  const ok = await saveReminderPrefs(labelMsg);
  if(!ok){
    state.reminderPrefs[key] = !checkbox.checked;
    renderReminders();
  }
}

export function setupPopover() {
  document.querySelectorAll('#bell-popover-tabs button').forEach(btn=>{
    btn.addEventListener('click', ()=> setBellTab(btn.dataset.bellTab));
  });
  $('btn-bell').addEventListener('click', (ev)=>{
    ev.stopPropagation();
    const pop = $('bell-popover');
    if(pop && pop.classList.contains('open')) closeBellPopover();
    else openBellPopover();
  });
  $('bell-popover-close').addEventListener('click', closeBellPopover);
  $('rem-toggle-enabled').addEventListener('change', (e)=> onReminderPrefToggle('enabled', e.target));
  $('rem-toggle-bills').addEventListener('change', (e)=> onReminderPrefToggle('bills', e.target));
  $('rem-toggle-budgets').addEventListener('change', (e)=> onReminderPrefToggle('budgets', e.target));
}
