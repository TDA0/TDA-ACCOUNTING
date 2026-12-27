import { loadingHtml, waitOn } from '../../components/loading.js';
import { isSupabaseConfigured } from '../../config.js';
import { sharedStore } from '../../services/shared-feed.js';
import { $ } from '../../utils/format.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { toast } from '../../components/toast.js';
import { askConfirm } from '../../components/confirm.js';
import { refreshInboxNotifications } from '../../notifications/inbox.js';
import { openAdminNotifyModal } from './send-notification.js';
import { adminCall } from './admin-api.js';

// ---------- admin: manage sent notifications (edit / delete) ----------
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
    const targets = (n.targets && n.targets.includes('all')) ? 'All users' : ((n.targets||[]).join(', ') || 'All users');
    return `
      <div class="admin-user-row" data-id="${escapeHtml(n.id)}">
        <div class="au-left">
          <div>
            <div class="au-email" translate="no">${escapeHtml(n.subject || '(no subject)')}</div>
            <div class="au-meta">${escapeHtml(targets)}${when ? ' · ' + escapeHtml(when) : ''}</div>
            <div class="au-body" translate="no">${escapeHtml(n.body || '')}</div>
          </div>
        </div>
        <div class="au-actions">
          <button class="btn small quiet admin-notif-edit" type="button">Edit</button>
          <button class="btn small danger-quiet admin-notif-delete" type="button">Delete</button>
        </div>
      </div>
    `;
  }).join('');
  wrap.querySelectorAll('.admin-notif-edit').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      const id = btn.closest('.admin-user-row').dataset.id;
      const n = list.find(x=>x.id === id);
      if(n) openAdminNotifyModal(n);
    });
  });
  wrap.querySelectorAll('.admin-notif-delete').forEach(btn=>{
    btn.addEventListener('click', async ()=>{
      const id = btn.closest('.admin-user-row').dataset.id;
      if(!(await askConfirm('Delete notification?', 'It will disappear from everyone\'s inbox.', 'Delete'))) return;
      const done = waitOn(btn);
      try{
        if(isSupabaseConfigured) await adminCall('delete_notification', { id });
        await sharedStore.deleteNotification(id);
        await refreshInboxNotifications();
        await renderAdminNotifList();
        toast('Notification deleted');
      }catch(e){
        toast(e.message || "Could not delete this notification", true);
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
