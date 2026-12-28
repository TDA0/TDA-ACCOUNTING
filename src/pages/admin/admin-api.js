import { state } from '../../state.js';
import { isSupabaseConfigured, supabaseClient } from '../../config.js';
import { admLogRead, admLogWrite, admRenderLog } from './activity-log.js';

export async function adminCallRaw(action, payload){
  if(!isSupabaseConfigured || !supabaseClient || !state.currentUser){
    throw new Error("Admin actions need cloud sync to be turned on and you to be logged in.");
  }
  const { data, error } = await supabaseClient.functions.invoke('admin-actions', {
    body: { action, ...(payload||{}) }
  });
  if(error){
    // supabase-js hides the server's message behind a generic
    // "non-2xx status code" error — dig the real one out of the response.
    let msg = error.message || 'Admin request failed', code;
    try{
      if(error.context && typeof error.context.json === 'function'){
        const b = await error.context.json();
        if(b && b.error){ msg = b.error; code = b.code; }
      }
    }catch(_e){ /* keep generic message */ }
    throw Object.assign(new Error(msg), { code });
  }
  if(data && data.error) throw new Error(data.error);
  return data;
}

const ADM_QUIET = new Set(['whoami','list_users','user_photos','get_user_data']);
export async function adminCall(action, payload){
  let ok = true, err = '';
  try{ return await adminCallRaw(action, payload); }
  catch(e){ ok = false; err = e.message || String(e); throw e; }
  finally{
    if(!ADM_QUIET.has(action)){
      const u = payload && payload.userId && state.adminUsersCache.find(x => x.id === payload.userId);
      let target = u ? (u.email || u.id) : ((payload && payload.userId) || '');
      if(!target && payload){
        if(payload.subject) target = '“' + payload.subject + '”';
        else if(payload.targets) target = payload.targets.length + ' recipient' + (payload.targets.length === 1 ? '' : 's');
      }
      const log = admLogRead();
      log.unshift({ t: Date.now(), action, target, ok, err });
      admLogWrite(log);
      try{ admRenderLog(); }catch(e){}
    }
  }
}
