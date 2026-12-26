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
    let msg = error.message || 'Admin request failed';
    try{
      if(error.context && typeof error.context.json === 'function'){
        const b = await error.context.json();
        if(b && b.error) msg = b.error;
      }
    }catch(_e){ /* keep generic message */ }
    throw new Error(msg);
  }
  if(data && data.error) throw new Error(data.error);
  return data;
}

// Same as adminCall but usable from the logged-out auth screen (e.g. to
// look up a banned account's reason before anyone has a session). The
// admin-actions function must allow this one action ('get_ban_info')
// without requiring an admin session — see the note in the chat reply.
export async function publicAdminCall(action, payload){
  if(!isSupabaseConfigured || !supabaseClient) return null;
  try{
    const { data, error } = await supabaseClient.functions.invoke('admin-actions', {
      body: { action, ...(payload||{}) }
    });
    if(error) return null;
    return data;
  } catch(e){ return null; }
}
