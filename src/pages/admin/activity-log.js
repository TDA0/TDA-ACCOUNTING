// What was done on the Admin page from this browser. It is kept on this device only.
import { icon } from '../../icons/icons.js';
import { $, todayISO } from '../../utils/format.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { csvEscape } from '../../backup/csv.js';
import { downloadTextFile } from '../../backup/full-backup.js';
import { toast } from '../../components/toast.js';
import { askConfirm } from '../../components/confirm.js';
import { showFirst } from '../../components/show-all.js';
import { admAgo } from './dates.js';

const SHOWN = 6; // rows before "Show all"
const ADM_LOG_KEY = 'tda_admin_log';
const ADM_LABELS = {ban_user:'Banned user',unban_user:'Unbanned user',sign_out_user:'Signed user out',impersonate_user:'Logged in as user',
  wipe_user_data:'Cleared user data',delete_user:'Deleted account',set_admin:'Changed admin role',admin_set_password:'Set password',
  resend_confirmation:'Resent confirmation email',save_user_entries:'Edited ledger entries',send_notification:'Sent notification',
  edit_notification:'Edited notification',return_to_admin:'Returned to admin account',delete_notification:'Deleted notification',remove_second_step:'Removed two-step sign-in',
  pause_second_step:'Paused two-step sign-in',resume_second_step:'Turned two-step sign-in back on'};
const ADM_ICONS = {ban_user:'ban',unban_user:'check',sign_out_user:'signout',impersonate_user:'profile',wipe_user_data:'delete',delete_user:'delete',
  set_admin:'shield',admin_set_password:'lock',resend_confirmation:'message',save_user_entries:'edit',send_notification:'send',
  edit_notification:'edit',return_to_admin:'admin',delete_notification:'delete',remove_second_step:'lock',pause_second_step:'lock',resume_second_step:'lock'};
// A number of people is in the site's language. An email or a subject is shown as it is.
const targetHtml = (target) => `<div class="adm-log-target"${/^\d+ recipients?$/.test(target) ? '' : ' translate="no"'}>${escapeHtml(target)}</div>`;
export function admLogRead(){ try{ return JSON.parse(localStorage.getItem(ADM_LOG_KEY) || '[]'); }catch(e){ return []; } }
export function admLogWrite(a){ try{ localStorage.setItem(ADM_LOG_KEY, JSON.stringify(a.slice(0,100))); }catch(e){} }
export function admRenderLog(){
  const wrap = $('admin-log-list'); if(!wrap) return;
  const log = admLogRead();
  document.querySelector('.adm-log-actions').hidden = !log.length;
  if(!log.length){ wrap.innerHTML = '<div class="empty">No admin actions recorded yet.</div>'; return; }
  wrap.innerHTML = log.map(l => `
    <div class="adm-log-row${l.ok ? '' : ' fail'}">
      <span class="adm-log-ico">${icon(l.ok ? ADM_ICONS[l.action] || 'check' : 'close')}</span>
      <div class="adm-log-main">
        <b>${escapeHtml(ADM_LABELS[l.action] || l.action)}</b>
        ${l.target ? targetHtml(l.target) : ''}
        ${l.ok ? '' : `<small>Failed: ${escapeHtml(l.err || 'unknown error')}</small>`}
      </div>
      <span class="adm-log-t" title="${escapeHtml(new Date(l.t).toLocaleString('en-US', {dateStyle:'medium', timeStyle:'short'}))}">${admAgo(new Date(l.t).toISOString())}</span>
    </div>`).join('');
  showFirst(wrap, [...wrap.children], SHOWN);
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
