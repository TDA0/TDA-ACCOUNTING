import { icon } from '../icons/icons.js';
import { state } from '../state.js';
import { $ } from '../utils/format.js';
import { escapeHtml } from '../utils/amount-input.js';
import { foldAway } from '../components/motion.js';
import { computeReminders, dismissReminder, reminderTextHtml } from '../pages/overview/reminders.js';

// ---------- bell popover (reminders + notifications, one bell) ----------
// A single 🔔 opens one popover with two tab buttons inside it — no
// separate bells, no tab-switch on the page itself. The bell badge is
// driven only by unread admin notifications; each tab button carries
// its own count (reminders count / unread notification count).
state.bellActiveTab = 'reminders';

export function renderRemPopoverList(){
  const wrap = $('rem-popover-list');
  if(!wrap) return;
  if(!state.reminderPrefs.enabled){
    wrap.innerHTML = '<div class="budget-empty">Reminders are turned off.</div>';
    return;
  }
  const list = computeReminders();
  if(list.length === 0){
    wrap.innerHTML = '<div class="budget-empty">Nothing needs your attention right now.</div>';
    return;
  }
  wrap.innerHTML = list.map(r => `
    <div class="reminder-item ${r.urgent ? 'urgent' : ''}" data-id="${escapeHtml(r.id)}">
      <span class="reminder-icon">${icon(r.icon)}</span>
      <span class="reminder-text">${reminderTextHtml(r)}</span>
      <button aria-label="Dismiss" type="button" class="reminder-dismiss" title="Dismiss">${icon('close')}</button>
    </div>
  `).join('');
  wrap.querySelectorAll('.reminder-item').forEach(row=>{
    const id = row.dataset.id;
    const btn = row.querySelector('.reminder-dismiss');
    if(btn) btn.addEventListener('click', async ()=>{
      btn.disabled = true;
      await foldAway(row);
      dismissReminder(id); // also re-renders the Overview card if present
      renderRemPopoverList();
    });
  });
}
