import { state } from '../../state.js';
import { isSupabaseConfigured, supabaseClient } from '../../config.js';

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
