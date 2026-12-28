import { state } from '../../state.js';
import { $, todayISO } from '../../utils/format.js';
import { csvEscape } from '../../backup/csv.js';
import { downloadTextFile } from '../../backup/full-backup.js';
import { toast } from '../../components/toast.js';
import { admRenderLog } from './activity-log.js';
import { admPaint } from './user-list.js';
import { openAdminNotifyModal } from './send-notification.js';

// ---------- admin: bulk selection ----------
export const admSel = new Set();
state.admViewIds = [];
export function admBulkUI(){
  const n = admSel.size;
  $('admin-bulk').hidden = n === 0;
  $('admin-users-list').classList.toggle('is-selecting', n > 0);
  if(n) $('admin-bulk-count').textContent = n + ' selected'; // the bar keeps its words while it leaves
  const all = $('admin-select-all');
  all.checked = state.admViewIds.length > 0 && state.admViewIds.every(id => admSel.has(id));
  all.indeterminate = !all.checked && state.admViewIds.some(id => admSel.has(id));
  $('admin-select-all-lbl').textContent = `Select all (${state.admViewIds.length})`;
}

export function setupBulkActions() {
  $('admin-users-list').addEventListener('change', (ev)=>{
    const cb = ev.target.closest('.adm-chk'); if(!cb) return;
    const row = cb.closest('.admin-user-row');
    cb.checked ? admSel.add(row.dataset.id) : admSel.delete(row.dataset.id);
    row.classList.toggle('is-sel', cb.checked);
    admBulkUI();
  });
  $('admin-select-all').addEventListener('change', (ev)=>{
    state.admViewIds.forEach(id => ev.target.checked ? admSel.add(id) : admSel.delete(id));
    admPaint();
  });
  $('admin-bulk-clear').addEventListener('click', ()=>{ admSel.clear(); admPaint(); });
  $('admin-bulk-notify').addEventListener('click', ()=> openAdminNotifyModal(null, Array.from(admSel)));
  $('admin-bulk-export').addEventListener('click', ()=>{
    const list = state.adminUsersCache.filter(u => admSel.has(u.id));
    if(!list.length){ toast('Select at least one user', true); return; }
    downloadTextFile(`users-selected-${todayISO()}.csv`, 'email,user_id,joined,last_active,banned,email_confirmed,entry_count\n' +
      list.map(u => [u.email||'', u.id, u.created_at||'', u.last_sign_in_at||'', u.banned?'yes':'no', u.email_confirmed_at?'yes':'no', u.entryCount ?? 0].map(csvEscape).join(',')).join('\n'));
  });
  admRenderLog();
}
