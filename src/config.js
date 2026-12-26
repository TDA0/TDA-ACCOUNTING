import { createClient } from '@supabase/supabase-js';
import { state } from './state.js';

// The address and publishable key are public by design: the database rules
// decide what each account can read. Another copy of the app can point at its
// own project through the environment (see .env.example). Setting either one to
// an empty value runs the app on this device only, with no accounts.
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'https://xayzeeehrmwhjakbnnxe.supabase.co';
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_KEY ?? 'sb_publishable_epTwPKcthVnnHtxng7XddA_2DUh8xdG';

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);
export const supabaseClient = isSupabaseConfigured ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;
state.currentUser = null;
state.localOnlyMode = false;

// ================= CONTACT CONFIG =================
// Edit these two addresses any time — they control where "Report a
// bug" and "Contact support" messages get sent. Both buttons open the
// visitor's own email app with the message pre-filled; nothing is
// sent from a server, so no other setup is needed.
export const BUG_REPORT_EMAIL = 'tdaspprt@gmail.com';
export const SUPPORT_EMAIL = 'tdaspprt@gmail.com';
