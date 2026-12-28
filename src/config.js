import { createClient } from '@supabase/supabase-js';
import { state } from './state.js';

// The database is never written in these files: a copy of the code has none
// until its owner sets up their own (see docs/OWN-DATABASE.md). The live site's
// is filled in while publishing. Without one, the app runs on this device only.
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || '';
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_KEY || '';
// The one host the published site runs on. A saved copy of that site, opened
// anywhere else, gets no database.
const SITE_HOST = import.meta.env.VITE_SITE_HOST || '';
const onOwnSite = !SITE_HOST || location.host === SITE_HOST.toLowerCase();

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY && onOwnSite);
export const supabaseClient = isSupabaseConfigured ? createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { detectSessionInUrl: false }, // sign-in links go through services/sign-in-link.js, which asks first
}) : null;
state.currentUser = null;
state.localOnlyMode = false;

// Kept equal to the minimum length set in Supabase and in admin-actions.
export const MIN_PASSWORD_LENGTH = 8;

// ================= CONTACT CONFIG =================
// Edit these two addresses any time — they control where "Report a
// bug" and "Contact support" messages get sent. Both buttons open the
// visitor's own email app with the message pre-filled; nothing is
// sent from a server, so no other setup is needed.
export const BUG_REPORT_EMAIL = 'tdaspprt@gmail.com';
export const SUPPORT_EMAIL = 'tdaspprt@gmail.com';
