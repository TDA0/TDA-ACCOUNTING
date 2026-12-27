import { state } from '../state.js';
import { supabaseClient } from '../config.js';
import { hasHostStorage } from './storage.js';

// ---------- shared storage adapter (admin → everyone notifications) ----------
// Unlike `store` above (private, one value per user), this feed is the
// same for every visitor. Reading works everywhere out of the box;
// writing (i.e. sending) only ever happens from the admin-only "Send
// notification" flow, gated by isAdminUser + the server-side admin
// check in adminCall — see openAdminNotifyModal / the notify-send
// handler further down.
//   • A page host that offers storage: window.storage with shared:true.
//   • Supabase configured: a public `notifications` table, written by
//     the admin-actions Edge Function (extend send_notification there
//     to insert a row — see ADMIN-SETUP.md) and simply read here.
//   • Local-only mode: a plain localStorage key (single device, so
//     this is mostly useful for trying the feature out).
async function supaNotifList(){
  // The database decides what this account may see (see
  // supabase/migrations), so other people's messages never arrive here.
  const { data, error } = await supabaseClient.rpc('my_notifications');
  if(error) throw error;
  return (data || []).map(r => ({ id:r.id, subject:r.subject, body:r.body, targets: r.targets || ['all'], date: r.created_at }));
}
export const sharedStore = {
  async getNotifications(){
    if(supabaseClient && state.currentUser){
      try{ return await supaNotifList(); }catch(e){ return []; }
    }
    if(hasHostStorage()){
      try{ const r = await window.storage.get('notifications', true); return r ? JSON.parse(r.value) : []; }
      catch(e){ return []; }
    }
    try{ const raw = localStorage.getItem('accounting:shared:notifications'); return raw ? JSON.parse(raw) : []; }
    catch(e){ return []; }
  },
  // No-op when Supabase is configured — sending goes through adminCall
  // (server-side, service role) instead, since the anon key shouldn't
  // be able to write a feed every account reads.
  async addNotification(n){
    if(supabaseClient && state.currentUser) return true;
    if(hasHostStorage()){
      try{
        const list = await sharedStore.getNotifications();
        list.unshift(n);
        await window.storage.set('notifications', JSON.stringify(list.slice(0,100)), true);
        return true;
      }catch(e){ return false; }
    }
    try{
      const list = await sharedStore.getNotifications();
      list.unshift(n);
      localStorage.setItem('accounting:shared:notifications', JSON.stringify(list.slice(0,100)));
      return true;
    }catch(e){ return false; }
  },
  // Same no-op-under-Supabase rule as addNotification — editing/deleting
  // a feed everyone reads has to happen server-side there (extend
  // edit_notification / delete_notification on admin-actions).
  async updateNotification(id, patch){
    if(supabaseClient && state.currentUser) return true;
    try{
      const list = await sharedStore.getNotifications();
      const idx = list.findIndex(n=>n.id === id);
      if(idx === -1) return false;
      list[idx] = Object.assign({}, list[idx], patch);
      if(hasHostStorage()) await window.storage.set('notifications', JSON.stringify(list), true);
      else localStorage.setItem('accounting:shared:notifications', JSON.stringify(list));
      return true;
    }catch(e){ return false; }
  },
  async deleteNotification(id){
    if(supabaseClient && state.currentUser) return true;
    try{
      const list = (await sharedStore.getNotifications()).filter(n=>n.id !== id);
      if(hasHostStorage()) await window.storage.set('notifications', JSON.stringify(list), true);
      else localStorage.setItem('accounting:shared:notifications', JSON.stringify(list));
      return true;
    }catch(e){ return false; }
  }
};
