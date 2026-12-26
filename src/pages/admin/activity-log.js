import { icon } from '../../icons/icons.js';
import { $, todayISO } from '../../utils/format.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { csvEscape } from '../../backup/csv.js';
import { downloadTextFile } from '../../backup/full-backup.js';
import { toast } from '../../components/toast.js';
import { askConfirm } from '../../components/confirm.js';
import { admAgo } from './dates.js';

// ---------- admin: activity log (local to this browser) ----------
const ADM_LOG_KEY = 'tda_admin_log';
const ADM_LABELS = {ban_user:'Banned user',unban_user:'Unbanned user',sign_out_user:'Signed user out',impersonate_user:'Logged in as user',
  wipe_user_data:'Cleared user data',delete_user:'Deleted account',set_admin:'Changed admin role',admin_set_password:'Set password',
  resend_confirmation:'Resent confirmation email',save_user_entries:'Edited ledger entries',send_notification:'Sent notification',
  edit_notification:'Edited notification',return_to_admin:'Returned to admin account',delete_notification:'Deleted notification'};
export function admLogRead(){ try{ return JSON.parse(localStorage.getItem(ADM_LOG_KEY) || '[]'); }catch(e){ return []; } }
export function admLogWrite(a){ try{ localStorage.setItem(ADM_LOG_KEY, JSON.stringify(a.slice(0,100))); }catch(e){} }
export function admRenderLog(){
  const wrap = $('admin-log-list'); if(!wrap) return;
  const log = admLogRead();
  if(!log.length){ wrap.innerHTML = '<div class="empty">No admin actions recorded yet.</div>'; return; }
  wrap.innerHTML = log.map(l => `
    <div class="adm-log-row${l.ok ? '' : ' fail'}">
      <span class="adm-log-ico">${icon(l.ok ? 'check' : 'close')}</span>
      <div class="adm-log-main"><b>${escapeHtml(ADM_LABELS[l.action] || l.action)}</b>${l.target ? ' — ' + escapeHtml(l.target) : ''}${l.ok ? '' : `<small>Failed: ${escapeHtml(l.err || 'unknown error')}</small>`}</div>
      <span class="adm-log-t" title="${escapeHtml(new Date(l.t).toLocaleString('en-US', {dateStyle:'medium', timeStyle:'short'}))}">${admAgo(new Date(l.t).toISOString())}</span>
    </div>`).join('');
}

export function setupActivityLog() {
  $('admin-log-export').addEventListener('click', ()=>{
    const log = admLogRead();
    if(!log.length){ toast('Nothing to export yet', true); return; }
    downloadTextFile(`admin-log-${todayISO()}.csv`, 'time,action,target,result,error\n' +
      log.map(l => [new Date(l.t).toISOString(), l.action, l.target, l.ok ? 'ok' : 'failed', l.err || ''].map(csvEscape).join(',')).join('\n'));
  });
  $('admin-log-clear').addEventListener('click', async ()=>{
    if(!(await askConfirm('Clear activity log?', 'This removes the log stored in this browser. It cannot be undone.', 'Clear log'))) return;
    admLogWrite([]); admRenderLog();
  });
}
