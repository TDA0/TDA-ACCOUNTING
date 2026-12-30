import { knownError, plainError } from '../../services/plain-error.js';
import { state } from '../../state.js';
import { isSupabaseConfigured, supabaseClient } from '../../config.js';
import { admLogRead, admLogWrite, admRenderLog } from './activity-log.js';

async function adminCallRaw(action, payload){
  if(!isSupabaseConfigured || !supabaseClient || !state.currentUser){
    throw knownError("Admin actions need cloud sync to be turned on and you to be logged in.");
  }
  const { data, error } = await supabaseClient.functions.invoke('admin-actions', {
    body: { action, ...(payload||{}) }
  });
  if(error){
    // supabase-js hides the server's message behind a generic
    // "non-2xx status code" error — dig the real one out of the response.
    // A 500 is a fault of its own, not an answer: those words are for the server's log.
    let answer = null;
    try{ if(error.context?.status !== 500) answer = await error.context.json(); }catch(_e){ /* no answer to show */ }
    if(answer?.error) throw knownError(answer.error, { code: answer.code });
    throw error;
  }
  if(data && data.error) throw knownError(data.error);
  return data;
}

const ADM_QUIET = new Set(['whoami','list_users','user_photos','get_user_data']);
export async function adminCall(action, payload){
  let ok = true, err = '';
  try{ return await adminCallRaw(action, payload); }
  catch(e){ ok = false; err = plainError(e); throw e; }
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
