// Links from emails (confirm an address, reset a password) and "Log in as user"
// open the site with a session in the address. Anyone can make such a link for
// their own account and send it to someone else, who would then type their
// figures into a stranger's account. So nobody is signed in by a link to another
// account than the one already open without being asked.
import { askConfirm } from '../components/confirm.js';
import { finishOpening } from '../components/loading.js';
import { toast } from '../components/toast.js';
import { isSupabaseConfigured, supabaseClient } from '../config.js';
import { viewAsTarget } from '../pages/admin/view-as-banner.js';

// Taken out of the address at once, so the session is not left in the browser's history.
function takeFromAddress(){
  const part = new URLSearchParams(location.hash.slice(1));
  if(!part.has('access_token') && !part.has('error_code')) return null;
  history.replaceState(null, '', location.pathname + location.search);
  return { access_token: part.get('access_token'), refresh_token: part.get('refresh_token') || '', type: part.get('type') };
}
const link = isSupabaseConfigured ? takeFromAddress() : null;

async function refuse(){
  await finishOpening();
  toast('This link no longer works. Ask for a new one.', true);
  return false;
}

/* Signs in with the link the site was opened with, if there is one and the
   person agrees. Returns true when it is for choosing a new password. */
export async function useSignInLink(){
  if(!link) return false;
  if(!link.access_token) return refuse(); // the database sent back an error: used already, or too old
  const { data } = await supabaseClient.auth.getSession();
  const here = data?.session?.user;
  // The database says whose link it is; what the link itself claims is not trusted.
  const { data: checked, error } = await supabaseClient.auth.getUser(link.access_token);
  const owner = checked?.user;
  if(error || !owner) return refuse();
  if(owner.id !== here?.id && owner.id !== viewAsTarget()){
    await finishOpening(); // the question must not be behind the loading screen
    const question = here ? `This link opens the account ${owner.email}, not yours. Continue only if you asked for it yourself.`
      : `This link opens the account ${owner.email}. Continue only if you asked for it yourself.`;
    if(!(await askConfirm('Sign in with this link?', question, 'Sign in'))) return false;
  }
  const { data: opened, error: refused } = await supabaseClient.auth.setSession({ access_token: link.access_token, refresh_token: link.refresh_token });
  if(refused || opened?.user?.id !== owner.id) return refuse();
  return link.type === 'recovery';
}
