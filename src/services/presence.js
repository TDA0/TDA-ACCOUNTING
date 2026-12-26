import { state } from '../state.js';
import { isSupabaseConfigured, supabaseClient } from '../config.js';
import { $ } from '../utils/format.js';
import { admPaint } from '../pages/admin/user-list.js';
import { adminSummaryHtml } from '../pages/admin/user-figures.js';

// ---------- online presence (Supabase Realtime) ----------
// Every signed-in client joins the same presence channel while the app is
// open. Admins read who's currently in that channel to show "online now" —
// there's no separate server poll, it's just who is presently connected.
state.onlineChannel = null;
let onlinePresenceState = {};

export function startPresenceTracking(){
  if(!isSupabaseConfigured || !supabaseClient || !state.currentUser || state.onlineChannel) return;
  state.onlineChannel = supabaseClient.channel('online-users', {
    config: { presence: { key: state.currentUser.id } }
  });
  state.onlineChannel.on('presence', { event: 'sync' }, ()=>{
    onlinePresenceState = state.onlineChannel.presenceState();
    if(state.isAdminUser && $('panel-admin').classList.contains('active')) refreshAdminOnlineCount();
  });
  state.onlineChannel.subscribe(async (status)=>{
    if(status === 'SUBSCRIBED'){
      await state.onlineChannel.track({ online_at: new Date().toISOString() });
    }
  });
}

export function getOnlineUserIds(){
  return Object.keys(onlinePresenceState || {});
}

function refreshAdminOnlineCount(){
  if(!state.adminUsersCache.length) return;
  $('admin-summary-grid').innerHTML = adminSummaryHtml(state.adminUsersCache);
  if($('admin-users-list').children.length) admPaint();
}
