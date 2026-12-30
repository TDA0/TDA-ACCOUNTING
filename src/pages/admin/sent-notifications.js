// The notifications that were sent, with buttons to change one or take it back.
import { plainError } from '../../services/plain-error.js';
import { loadingHtml, waitOn } from '../../components/loading.js';
import { isSupabaseConfigured } from '../../config.js';
import { sharedStore } from '../../services/shared-feed.js';
import { $ } from '../../utils/format.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { toast } from '../../components/toast.js';
import { askConfirm } from '../../components/confirm.js';
import { refreshInboxNotifications } from '../../notifications/inbox.js';
import { foldAway } from '../../components/motion.js';
import { showNewRows } from '../../components/new-rows.js';
import { showFirst } from '../../components/show-all.js';
import { icon } from '../../icons/icons.js';
import { admAgo } from './dates.js';
import { openAdminNotifyModal } from './send-notification.js';
import { adminCall } from './admin-api.js';

const SHOWN = 4; // messages before "Show all"
const NAMED = 2; // people named before "and 3 more"

function targetsHtml(targets){
  if(!targets || !targets.length || targets.includes('all')) return '<span>All users</span>';
  const rest = targets.length - NAMED;
  return `<span translate="no" title="${escapeHtml(targets.join(', '))}">${escapeHtml(targets.slice(0, NAMED).join(', '))}</span>${rest > 0 ? ` <span>and ${rest} more</span>` : ''}`;
}

export async function renderAdminNotifList(){
  const wrap = $('admin-notif-list');
  if(!wrap) return;
  if(!wrap.childElementCount) wrap.innerHTML = loadingHtml();
  let list = [];
  try{ list = await sharedStore.getNotifications(); }catch(e){ list = []; }
  list = list.slice().sort((a,b)=> String(b.date||'').localeCompare(String(a.date||'')));
  if(list.length === 0){
    wrap.innerHTML = '<div class="empty">No notifications sent yet.</div>';
    return;
  }
  wrap.innerHTML = list.map(n=>{
    const when = n.date ? new Date(n.date).toLocaleString('en-US', {dateStyle:'medium', timeStyle:'short'}) : '';
    return `
      <article class="adm-msg" data-id="${escapeHtml(n.id)}">
        <div class="adm-msg__top">
          <h3 translate="no">${escapeHtml(n.subject || '(no subject)')}</h3>
          ${when ? `<span class="adm-msg__when" title="${escapeHtml(when)}">${admAgo(n.date)}</span>` : ''}
        </div>
        <p class="adm-msg__body" translate="no">${escapeHtml(n.body || '')}</p>
        <div class="adm-msg__foot">
          <div class="adm-msg__to">${icon('send')}<div>${targetsHtml(n.targets)}</div></div>
          <button class="btn icon admin-notif-edit" type="button" aria-label="Edit">${icon('edit')}</button>
          <button class="btn icon admin-notif-delete" type="button" aria-label="Delete">${icon('delete')}</button>
        </div>
      </article>
    `;
  }).join('');
  showFirst(wrap, [...wrap.children], SHOWN);
  showNewRows(wrap, list.map(n => n.id));
  wrap.querySelectorAll('.admin-notif-edit').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      const id = btn.closest('.adm-msg').dataset.id;
      const n = list.find(x=>x.id === id);
      if(n) openAdminNotifyModal(n);
    });
  });
  wrap.querySelectorAll('.admin-notif-delete').forEach(btn=>{
    btn.addEventListener('click', async ()=>{
      const id = btn.closest('.adm-msg').dataset.id;
      if(!(await askConfirm('Delete notification?', 'It will disappear from everyone\'s inbox.', 'Delete'))) return;
      const done = waitOn(btn);
      try{
        if(isSupabaseConfigured) await adminCall('delete_notification', { id });
        await sharedStore.deleteNotification(id);
        await refreshInboxNotifications();
        await foldAway(btn.closest('.adm-msg'));
        await renderAdminNotifList();
        toast('Notification deleted');
      }catch(e){
        toast(plainError(e, "Could not delete this notification"), true);
      }
      done();
    });
  });
}

export function setupSentNotifications() {
  $('admin-notif-refresh').addEventListener('click', async (ev)=>{
    const done = waitOn(ev.currentTarget);
    await renderAdminNotifList();
    done();
  });
}
