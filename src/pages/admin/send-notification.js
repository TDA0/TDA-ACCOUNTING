import { state } from '../../state.js';
import { isSupabaseConfigured } from '../../config.js';
import { sharedStore } from '../../services/shared-feed.js';
import { $ } from '../../utils/format.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { toast } from '../../components/toast.js';
import { adminCall } from './activity-log.js';
import { admConfirm } from './confirm.js';
import { refreshInboxNotifications } from '../../notifications/inbox.js';
import { renderAdminNotifList } from './sent-notifications.js';
import { closeModal, openModal } from '../../components/dialogs.js';

// ---------- admin: send notification (button inside Admin panel) ----------
let notifyTarget = 'specific';

function showNotifyError(msg){
  $('notify-error').textContent = msg;
  $('notify-error').style.display = 'block';
}

function updateNotifyRecipientCount(){
  let n = 0;
  if(notifyTarget === 'specific') n = $('notify-specific-email').value.trim() ? 1 : 0;
  else if(notifyTarget === 'all') n = state.adminUsersCache.filter(u=>u.email).length;
  else n = $('notify-bunch-list').querySelectorAll('input:checked').length;
  $('notify-recipient-count').textContent = n ? `→ ${n} recipient${n===1?'':'s'}` : '';
}

export async function openAdminNotifyModal(existing, preselectIds){
  $('notify-error').style.display = 'none';
  $('notify-edit-id').value = existing ? existing.id : '';
  $('notify-modal-title').textContent = existing ? '✏️ Edit notification' : '🔔 Send a notification';
  $('notify-modal-sub').style.display = existing ? 'none' : '';
  $('notify-edit-note').style.display = existing ? '' : 'none';
  $('notify-subject').value = existing ? (existing.subject || '') : '';
  $('notify-body').value = existing ? (existing.body || '') : '';
  $('notify-specific-email').value = '';
  if(!state.adminUsersCache.length){
    try{ const res = await adminCall('list_users', { query: '' }); state.adminUsersCache = (res && res.users) || []; } catch(e){ /* fall through with empty cache */ }
  }
  $('notify-email-list').innerHTML = state.adminUsersCache
    .filter(u=>u.email)
    .map(u=>`<option value="${escapeHtml(u.email)}"></option>`)
    .join('');
  $('notify-bunch-list').innerHTML = state.adminUsersCache.length
    ? state.adminUsersCache.map(u=>`
        <label class="notify-bunch-row">
          <input type="checkbox" value="${escapeHtml(u.email||'')}" data-id="${escapeHtml(u.id)}">
          <span class="nb-email">${escapeHtml(u.email || '(no email)')}</span>
        </label>
      `).join('')
    : '<div class="empty">No users loaded — open the Admin tab and refresh first.</div>';
  // Restore who an edited notification was sent to, so re-saving
  // doesn't silently widen or narrow the audience.
  const existingTargets = existing ? (existing.targets || ['all']) : null;
  let initialTarget = 'specific';
  if(existingTargets){
    if(existingTargets.includes('all')) initialTarget = 'all';
    else if(existingTargets.length > 1) initialTarget = 'bunch';
    else initialTarget = 'specific';
  }
  if(preselectIds && preselectIds.length) initialTarget = 'bunch';
  notifyTarget = initialTarget;
  document.querySelectorAll('#notify-target-toggle button').forEach(b=> b.classList.toggle('on', b.dataset.target === initialTarget));
  $('notify-specific-wrap').style.display = initialTarget === 'specific' ? '' : 'none';
  $('notify-bunch-wrap').style.display = initialTarget === 'bunch' ? '' : 'none';
  $('notify-all-note').style.display = initialTarget === 'all' ? '' : 'none';
  if(existingTargets && initialTarget === 'specific') $('notify-specific-email').value = existingTargets[0] || '';
  if(existingTargets && initialTarget === 'bunch'){
    $('notify-bunch-list').querySelectorAll('input[type=checkbox]').forEach(cb=>{
      cb.checked = existingTargets.includes(cb.value);
    });
  }
  if(preselectIds && preselectIds.length){
    $('notify-bunch-list').querySelectorAll('input[type=checkbox]').forEach(cb=>{ cb.checked = preselectIds.includes(cb.dataset.id); });
  }
  $('notify-config-note').style.display = isSupabaseConfigured ? '' : '';
  $('notify-send').textContent = existing ? '💾 Save changes' : '📤 Send';
  // Delete only ever makes sense once a notification already exists —
  // composing a brand-new one has nothing to delete yet.
  $('notify-delete').style.display = existing ? '' : 'none';
  updateNotifyRecipientCount();
  openModal('modal-admin-notify');
}

export function setupSendNotification() {
  document.querySelectorAll('#notify-target-toggle button').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      notifyTarget = btn.dataset.target;
      document.querySelectorAll('#notify-target-toggle button').forEach(b=>b.classList.toggle('on', b===btn));
      $('notify-specific-wrap').style.display = notifyTarget === 'specific' ? '' : 'none';
      $('notify-bunch-wrap').style.display = notifyTarget === 'bunch' ? '' : 'none';
      $('notify-all-note').style.display = notifyTarget === 'all' ? '' : 'none';
      updateNotifyRecipientCount();
    });
  });
  $('notify-specific-email').addEventListener('input', updateNotifyRecipientCount);
  document.addEventListener('change', (ev)=>{
    if(ev.target.closest('#notify-bunch-list')) updateNotifyRecipientCount();
  });
  $('notify-bunch-all').addEventListener('click', ()=>{
    $('notify-bunch-list').querySelectorAll('input[type=checkbox]').forEach(cb=> cb.checked = true);
    updateNotifyRecipientCount();
  });
  $('notify-bunch-none').addEventListener('click', ()=>{
    $('notify-bunch-list').querySelectorAll('input[type=checkbox]').forEach(cb=> cb.checked = false);
    updateNotifyRecipientCount();
  });
  $('btn-open-notify').addEventListener('click', ()=> openAdminNotifyModal(null));
  $('modal-admin-notify-close').addEventListener('click', ()=> closeModal('modal-admin-notify'));
  $('notify-delete').addEventListener('click', async ()=>{
    const id = $('notify-edit-id').value;
    if(!id) return;
    if(!(await admConfirm('Delete notification?', 'It will disappear from everyone\'s inbox.', '🗑️ Delete'))) return;
    const btn = $('notify-delete');
    const original = btn.textContent;
    btn.disabled = true; btn.textContent = 'Deleting…';
    try{
      if(isSupabaseConfigured) await adminCall('delete_notification', { id });
      await sharedStore.deleteNotification(id);
      await refreshInboxNotifications();
      await renderAdminNotifList();
      toast('Notification deleted');
      closeModal('modal-admin-notify');
    }catch(e){
      showNotifyError(e.message || "Could not delete this notification — is delete_notification wired up server-side yet?");
    }
    btn.disabled = false; btn.textContent = original;
  });

  $('notify-send').addEventListener('click', async ()=>{
    $('notify-error').style.display = 'none';
    const editId = $('notify-edit-id').value || '';
    const subject = $('notify-subject').value.trim();
    const body = $('notify-body').value.trim();
    if(!subject || !body){ showNotifyError('Write a subject and a message.'); return; }

    let targets = [];
    if(notifyTarget === 'specific'){
      const email = $('notify-specific-email').value.trim();
      if(!email){ showNotifyError('Enter a user email.'); return; }
      targets = [email];
    } else if(notifyTarget === 'all'){
      try{ const r = await adminCall('list_users', { query: '' }); if(r && r.users) state.adminUsersCache = r.users; }catch(e){ /* fall back to the loaded list */ }
      targets = state.adminUsersCache.map(u=>u.email).filter(Boolean);
    } else {
      targets = Array.from($('notify-bunch-list').querySelectorAll('input:checked')).map(cb=>cb.value).filter(Boolean);
    }
    if(!targets.length){ showNotifyError('Pick at least one recipient.'); return; }

    const btn = $('notify-send');
    const original = btn.textContent;
    btn.disabled = true; btn.textContent = editId ? 'Saving…' : 'Sending…';

    if(editId){
      // Editing never re-sends the email — it only rewrites the message
      // already sitting in everyone's in-app inbox.
      try{
        const patch = { subject, body, targets: notifyTarget === 'all' ? ['all'] : targets.slice() };
        if(isSupabaseConfigured){
          await adminCall('edit_notification', Object.assign({ id: editId }, patch));
        }
        await sharedStore.updateNotification(editId, patch);
        await refreshInboxNotifications();
        await renderAdminNotifList();
        toast('Notification updated');
        closeModal('modal-admin-notify');
      } catch(e){
        showNotifyError(e.message || "That didn't work — is edit_notification wired up server-side yet?");
      }
      btn.disabled = false; btn.textContent = original;
      return;
    }

    try{
      const res = await adminCall('send_notification', { targets, subject, body });
      const sentCount = (res && typeof res.sent === 'number') ? res.sent : targets.length;
      // Also drop it in the in-app inbox (the 📨 bell), not just email —
      // "all" is stored as-is so every account matches it; specific
      // recipients are matched by their own email (see notificationApplies).
      await sharedStore.addNotification({
        id: 'notif:' + Date.now() + ':' + Math.random().toString(36).slice(2,8),
        subject, body,
        date: new Date().toISOString(),
        targets: notifyTarget === 'all' ? ['all'] : targets.slice()
      });
      await refreshInboxNotifications();
      await renderAdminNotifList();
      toast(`Sent to ${sentCount} recipient${sentCount===1?'':'s'}`);
      closeModal('modal-admin-notify');
    } catch(e){
      showNotifyError(e.message || "That didn't work — is send_notification wired up server-side yet?");
    }
    btn.disabled = false; btn.textContent = original;
  });
}
