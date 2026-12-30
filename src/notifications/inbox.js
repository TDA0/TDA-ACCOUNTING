import { plainError } from '../services/plain-error.js';
import { play } from '../components/motion.js';
import { waitOn } from '../components/loading.js';
import { askConfirm } from '../components/confirm.js';
import { icon } from '../icons/icons.js';
import { state } from '../state.js';
import { isSupabaseConfigured } from '../config.js';
import { sharedStore } from '../services/shared-feed.js';
import { $ } from '../utils/format.js';
import { escapeHtml } from '../utils/amount-input.js';
import { toast } from '../components/toast.js';
import { loadInboxNotifications, saveReadNotificationIds } from '../services/records.js';
import { adminCall } from '../pages/admin/admin-api.js';

// ---------- admin notifications (the "Notifications" tab) ----------
function notificationApplies(n){
  if(!n || !n.targets || !n.targets.length || n.targets.includes('all')) return true;
  const myEmail = ((state.currentUser && state.currentUser.email) || '').toLowerCase();
  return !!myEmail && n.targets.some(t => String(t).toLowerCase() === myEmail);
}
// Updates & errors board: admin posts that are stored in the same shared
// feed but tagged in the subject ("[update] ...", "[error] ...",
// "[fixed] ..."). They ignore `targets` completely, so every account —
// including ones created after the post — sees them.
const BOARD_KINDS = {
  update:{ icon:'live', label:'Update' },
  error:{ icon:'warning', label:'Known issue' },
  fixed:{ icon:'check', label:'Fixed' }
};
function parseBoardPost(n){
  const m = /^\[(update|error|fixed)\]\s*/i.exec((n && n.subject) || '');
  return m ? { kind: m[1].toLowerCase(), title: n.subject.slice(m[0].length) } : null;
}
export function boardPosts(){
  return state.inboxNotifications.filter(n=> parseBoardPost(n)).slice().sort((a,b)=> String(b.date||'').localeCompare(String(a.date||'')));
}
function unreadBoardPosts(){
  return boardPosts().filter(n=> !state.readNotificationIds.includes(n.id));
}
function visibleNotifications(){
  return state.inboxNotifications.filter(n=> notificationApplies(n) && !parseBoardPost(n)).slice().sort((a,b)=> String(b.date||'').localeCompare(String(a.date||'')));
}
function unreadNotifications(){
  return visibleNotifications().filter(n=> !state.readNotificationIds.includes(n.id));
}
let shownOnBell = 0;
function ringBell(){
  const swing = [0, 16, -13, 9, -6, 3, 0].map(degrees => ({ rotate: `${degrees}deg` }));
  play(document.querySelector('#btn-bell .icon'), swing, { duration: 900, easing: 'ease-in-out' });
}
// Bell badge = unread notifications + unread updates. Each tab shows its own count.
export function renderNotifications(){
  const unread = unreadNotifications();
  const unreadUpd = unreadBoardPosts();
  const fmt = (n)=> n > 9 ? '9+' : String(n);
  const setBadge = (el, n)=>{
    if(!el) return;
    if(n > 0){ el.textContent = fmt(n); el.style.display = 'flex'; }
    else el.style.display = 'none';
  };
  const more = unread.length + unreadUpd.length > shownOnBell;
  shownOnBell = unread.length + unreadUpd.length;
  setBadge($('bell-badge'), unread.length + unreadUpd.length);
  setBadge($('notif-tab-badge'), unread.length);
  setBadge($('upd-tab-badge'), unreadUpd.length);
  if(more) ringBell();
  const total = unread.length + unreadUpd.length;
  // Same one-toast-not-per-item pattern the reminders bell always used.
  if(total > 0 && !state.notifToastedOnce){
    state.notifToastedOnce = true;
    toast(total === 1 ? 'You have 1 new message' : `You have ${total} new messages`);
  }
}
export function renderNotifPopoverList(){
  const wrap = $('notif-popover-list');
  if(!wrap) return;
  const list = visibleNotifications();
  if(list.length === 0){
    wrap.innerHTML = '<div class="budget-empty">No notifications yet.</div>';
    return;
  }
  wrap.innerHTML = list.map(n => {
    const isUnread = !state.readNotificationIds.includes(n.id);
    const when = n.date ? new Date(n.date).toLocaleString('en-US', {dateStyle:'medium', timeStyle:'short'}) : '';
    return `
      <div class="reminder-item ${isUnread ? 'urgent' : ''}" data-id="${escapeHtml(n.id)}">
        <span class="reminder-icon">${icon(isUnread ? 'bell' : 'message')}</span>
        <span class="reminder-text"><b translate="no">${escapeHtml(n.subject || '')}</b><br>${escapeHtml(n.body || '')}${when ? `<br><span class="val-note">${escapeHtml(when)}</span>` : ''}</span>
      </div>
    `;
  }).join('');
}
export async function markVisibleNotificationsRead(ids){
  ids = ids || visibleNotifications().map(n=>n.id);
  let changed = false;
  ids.forEach(id=>{ if(!state.readNotificationIds.includes(id)){ state.readNotificationIds.push(id); changed = true; } });
  if(changed){
    renderNotifications();
    await saveReadNotificationIds();
  }
}
export function renderUpdatesList(){
  const wrap = $('upd-popover-list');
  if(!wrap) return;
  const adminBox = $('upd-admin-box');
  if(adminBox) adminBox.style.display = state.isAdminUser ? '' : 'none';
  const list = boardPosts();
  if(list.length === 0){
    wrap.innerHTML = '<div class="budget-empty">No updates or issues right now.</div>';
    return;
  }
  wrap.innerHTML = list.map(n=>{
    const info = parseBoardPost(n);
    const k = BOARD_KINDS[info.kind];
    const when = n.date ? new Date(n.date).toLocaleString('en-US', {dateStyle:'medium', timeStyle:'short'}) : '';
    const isUnread = !state.readNotificationIds.includes(n.id);
    return `
      <div class="reminder-item upd-item k-${info.kind} ${info.kind === 'error' ? 'urgent' : ''}" data-id="${escapeHtml(n.id)}">
        <span class="reminder-icon">${icon(k.icon)}</span>
        <span class="reminder-text">
          <span class="upd-kind">${k.label}${isUnread ? ' · new' : ''}</span><br>
          <b translate="no">${escapeHtml(info.title)}</b><br>${escapeHtml(n.body || '')}
          ${when ? `<br><span class="val-note">${escapeHtml(when)}</span>` : ''}
          ${state.isAdminUser ? `<span class="upd-item-actions"><button type="button" class="upd-edit">Edit</button><button type="button" class="upd-del">Delete</button></span>` : ''}
        </span>
      </div>`;
  }).join('');
}
function showUpdError(msg){ const e = $('upd-error'); e.textContent = msg; e.style.display = 'block'; }
function openUpdCompose(existing){
  $('upd-error').style.display = 'none';
  $('upd-compose').style.display = '';
  $('upd-open-compose').style.display = 'none';
  const info = existing ? parseBoardPost(existing) : null;
  $('upd-edit-id').value = existing ? existing.id : '';
  $('upd-kind').value = info ? info.kind : 'update';
  $('upd-title').value = info ? info.title : '';
  $('upd-body').value = existing ? (existing.body || '') : '';
  $('upd-post').textContent = existing ? 'Save changes' : 'Post';
}
function closeUpdCompose(){
  $('upd-compose').style.display = 'none';
  $('upd-open-compose').style.display = '';
}
async function updBoardTargets(){
  if(!state.adminUsersCache.length){
    try{ const res = await adminCall('list_users', { query: '' }); state.adminUsersCache = (res && res.users) || []; }catch(e){ /* handled below */ }
  }
  return state.adminUsersCache.map(u=>u.email).filter(Boolean);
}
export async function refreshInboxNotifications(){
  await loadInboxNotifications();
  renderNotifications();
  if($('bell-popover').classList.contains('open')){
    if(state.bellActiveTab === 'notifications') renderNotifPopoverList();
    if(state.bellActiveTab === 'updates'){ renderUpdatesList(); markVisibleNotificationsRead(boardPosts().map(n=>n.id)); }
  }
}
export function startNotifPoll(){
  if(state.notifPollTimer) return;
  state.notifPollTimer = setInterval(refreshInboxNotifications, 60000);
  document.addEventListener('visibilitychange', ()=>{
    if(document.visibilityState === 'visible') refreshInboxNotifications();
  });
}

export function setupInbox() {
  $('upd-open-compose').addEventListener('click', ()=> openUpdCompose(null));
  $('upd-cancel').addEventListener('click', closeUpdCompose);
  $('upd-post').addEventListener('click', async ()=>{
    if(!state.isAdminUser) return; // the server re-checks admin on every call too
    $('upd-error').style.display = 'none';
    const kind = $('upd-kind').value;
    const title = $('upd-title').value.trim();
    const body = $('upd-body').value.trim();
    const editId = $('upd-edit-id').value || '';
    if(!title || !body){ showUpdError('Write a title and a message.'); return; }
    const subject = `[${kind}] ${title}`;
    const done = waitOn($('upd-post'), editId ? 'Saving…' : 'Posting…');
    try{
      if(editId){
        const patch = { subject, body, targets:['all'] };
        if(isSupabaseConfigured) await adminCall('edit_notification', Object.assign({ id: editId }, patch));
        await sharedStore.updateNotification(editId, patch);
      } else {
        if(isSupabaseConfigured){
          const targets = await updBoardTargets();
          if(!targets.length) throw new Error('Open the Admin tab and refresh the user list first.');
          await adminCall('send_notification', { targets, subject, body });
        }
        await sharedStore.addNotification({
          id: 'notif:' + Date.now() + ':' + Math.random().toString(36).slice(2,8),
          subject, body, date: new Date().toISOString(), targets:['all']
        });
      }
      await refreshInboxNotifications();
      closeUpdCompose();
      toast(editId ? 'Post updated' : 'Posted to everyone');
    }catch(e){
      showUpdError(plainError(e, "That did not work. Try again."));
    }
    done();
  });
  $('upd-popover-list').addEventListener('click', async (ev)=>{
    if(!state.isAdminUser) return;
    const row = ev.target.closest('.upd-item'); if(!row) return;
    const post = state.inboxNotifications.find(n=> n.id === row.dataset.id); if(!post) return;
    if(ev.target.closest('.upd-edit')){ openUpdCompose(post); return; }
    if(ev.target.closest('.upd-del')){
      if(!(await askConfirm('Delete this post?', 'It will disappear for everyone.', 'Delete'))) return;
      try{
        if(isSupabaseConfigured) await adminCall('delete_notification', { id: post.id });
        await sharedStore.deleteNotification(post.id);
        await refreshInboxNotifications();
        toast('Post deleted');
      }catch(e){ toast(plainError(e, 'Could not delete this post'), true); }
    }
  });
}
