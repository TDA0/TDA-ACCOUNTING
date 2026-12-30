// supabase/functions/admin-actions/index.ts
//
// This is the ONLY place admin power lives. It runs on Supabase's servers,
// not in the browser, and is the sole holder of the service role key —
// that key must never appear in the HTML file, because anyone who views
// the page source would then have full read/write access to every user's
// account and financial data.
//
// The app's Admin panel calls this function for every admin action
// (list users, ban/unban, log in as a user, wipe a user's data, read or
// fix another user's ledger). Each call:
//   1. Reads the caller's access token from the Authorization header
//      (supabase-js adds this automatically when you're logged in).
//   2. Looks up which user that token belongs to.
//   3. Checks that user's email against the admin list below.
//   4. Only then performs the requested action, using the service role
//      client (which can see and edit every user's data).
// If any of those checks fail, the function returns a 403 and does nothing.
// There are no exceptions: nothing is answered without a valid session. A
// banned person reads their own ban through the my_ban_info() database
// function instead.

import { createClient } from "npm:@supabase/supabase-js@2.121.0";

// ---- Permanent admins ----
// Set the ADMIN_EMAILS secret (Edge Functions > Secrets) to one or more
// addresses separated by commas. It is not written here because this
// repository is public.
const ADMIN_EMAILS = (Deno.env.get("ADMIN_EMAILS") || "").split(",").map((e) => e.trim()).filter(Boolean);

// ---- Hosts "log in as user" is allowed to send the browser back to ----
// Add every host you actually serve the app from (custom domain, GitHub
// Pages, localhost while testing, etc). This stops the redirectTo the
// client sends from being used to point a real user session link at some
// other domain. Match is by host only (no scheme/path), e.g. "myapp.com"
// or "localhost:5500".
const ALLOWED_REDIRECT_HOSTS = [
  "tda0.github.io",
];
// -----------------------------------------------------------------------

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;

// The project's secret key. Supabase retires the older service-role key in
// early 2027; it is only used where the new keys do not exist yet.
function secretKey(): string {
  try {
    const key = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}").default;
    if (key) return key;
  } catch (_e) { /* fall back below */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
}

// Admin client — full access, used only after the admin check below passes.
const admin = createClient(SUPABASE_URL, secretKey(), { auth: { persistSession: false, autoRefreshToken: false } });

// Only our own site may read the answers in a browser.
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": `https://${ALLOWED_REDIRECT_HOSTS[0]}`,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

// Admins = the ADMIN_EMAILS secret (can never be removed from the UI)
// PLUS anyone in the public.admin_users table (managed by "Make admin" /
// "Remove admin" in the panel). Run admin-setup.sql once to create it.
const BOOTSTRAP_ADMINS = ADMIN_EMAILS.map((e) => e.toLowerCase());
async function loadAdminSet(): Promise<Set<string>> {
  const set = new Set<string>(BOOTSTRAP_ADMINS);
  try {
    const { data, error } = await admin.from("admin_users").select("email");
    if (!error && data) for (const r of data) set.add(String(r.email).toLowerCase());
  } catch (_e) { /* table not created yet: bootstrap admins only */ }
  return set;
}

// Only ever send the browser back to a host on ALLOWED_REDIRECT_HOSTS.
function pickRedirect(redirectTo: unknown): string | null {
  if (typeof redirectTo !== "string" || !redirectTo) return null;
  try {
    const url = new URL(redirectTo);
    if (url.protocol === "https:" && ALLOWED_REDIRECT_HOSTS.includes(url.host)) return redirectTo;
    console.log(`[admin-actions] ignored redirectTo with disallowed address: ${url.protocol}//${url.host}`);
  } catch (_e) { /* not a valid URL */ }
  return null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIN_PASSWORD = 8;
const MOST_PHOTOS = 50; // in one answer
const PAUSE_MS = 3600_000; // how long an admin may switch off someone's two-step sign-in

// Whether the session has passed the second step at sign-in: password and a code from
// a phone. Only read from a token that getUser() has accepted.
function passedSecondStep(token: string): boolean {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(part)).aal === "aal2";
  } catch (_e) { return false; }
}

// The accounts that ask for a code from a phone. A failed read is an error: guessing
// "none" would open an account that is meant to stay shut.
async function secondStepUsers(): Promise<Set<string>> {
  const { data, error } = await admin.rpc("admin_second_step_users");
  if (error) throw error;
  return new Set(data as string[]);
}

// Until when an admin has paused someone's two-step sign-in, or null. The database reads
// the same value, private.second_step_passed(). Only this function can write it.
function pausedUntil(user: any): string | null {
  const until = user.app_metadata?.second_step_paused_until;
  return until && new Date(until) > new Date() ? until : null;
}
async function setPause(userId: string, until: string | null) {
  const { error } = await admin.auth.admin.updateUserById(userId, { app_metadata: { second_step_paused_until: until } });
  if (error) throw error;
}

// Says what is wrong with a request's values, or null when they are fine.
function badInput(action: string, p: Record<string, unknown>): string | null {
  if (p.userId != null && (typeof p.userId !== "string" || !UUID.test(p.userId))) return "That is not a user id.";
  if (action === "user_photos" && !(Array.isArray(p.userIds) && p.userIds.length > 0 && p.userIds.length <= MOST_PHOTOS && p.userIds.every((id) => typeof id === "string" && UUID.test(id)))) return "Choose whose photos to show.";
  if (action === "ban_user" && p.durationHours != null && !(Number(p.durationHours) > 0 && Number(p.durationHours) <= 876000)) return "Choose how long the ban lasts.";
  if (p.reason != null && String(p.reason).length > 1000) return "The reason is too long.";
  if (action === "send_notification" || action === "edit_notification") {
    if (p.subject != null && String(p.subject).length > 300) return "The subject is too long.";
    if (p.body != null && String(p.body).length > 20000) return "The message is too long.";
    if (p.targets != null && !(Array.isArray(p.targets) && p.targets.length > 0 && p.targets.length <= 10000 && p.targets.every((t) => typeof t === "string" && t.length <= 320))) return "Choose who receives it.";
  }
  return null;
}

// Actions on another admin's account, reading their money entries included. Only a
// permanent admin may do these, and nobody may do them to a permanent admin.
const GUARDED = new Set(["ban_user", "unban_user", "admin_set_password", "sign_out_user", "wipe_user_data", "get_user_data", "save_user_entries", "set_admin", "remove_second_step", "pause_second_step", "resume_second_step"]);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "Not found." }, 405);

  let isAdmin = false;
  try {
    const { action, ...payload } = await req.json();

    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.replace("Bearer ", "");
    if (!token) return json({ error: "Not logged in." }, 401);

    // Verify the token and find out who's calling, regardless of what
    // action they're asking for.
    const { data: callerData, error: callerErr } = await admin.auth.getUser(token);
    if (callerErr || !callerData?.user) return json({ error: "Invalid session." }, 401);
    const caller = callerData.user;
    const adminSet = await loadAdminSet();
    // An address counts only once its owner has confirmed it.
    const callerEmail = caller.email_confirmed_at ? (caller.email || "").toLowerCase() : "";
    // A session opened before a ban stays valid for a while, but not for this.
    const isBanned = !!caller.banned_until && new Date(caller.banned_until) > new Date();
    isAdmin = !!callerEmail && !isBanned && adminSet.has(callerEmail);
    const isPermanent = isAdmin && BOOTSTRAP_ADMINS.includes(callerEmail);

    // whoami is safe to answer for anyone — it just says yes/no, and is
    // what the client uses to decide whether to show the Admin tab at all.
    const secondStep = passedSecondStep(token);
    if (action === "whoami") {
      return json(isAdmin ? { isAdmin, secondStep } : { isAdmin });
    }

    if (!isAdmin) return json({ error: "You don't have admin access." }, 403);
    // This page opens every account, so a stolen password must not be enough.
    if (!secondStep) return json({ error: "Turn on two-step sign-in on your Profile first.", code: "second_step" }, 403);

    const problem = badInput(String(action), payload);
    if (problem) return json({ error: problem }, 400);

    if (GUARDED.has(action) && payload.userId && payload.userId !== caller.id) {
      const { data: target, error: targetErr } = await admin.auth.admin.getUserById(payload.userId as string);
      if (targetErr || !target?.user) return json({ error: "Couldn't find that user." }, 404);
      const targetEmail = (target.user.email || "").toLowerCase();
      if (BOOTSTRAP_ADMINS.includes(targetEmail)) return json({ error: "A permanent admin's account can't be opened or changed here." }, 403);
      if ((action === "set_admin" || adminSet.has(targetEmail)) && !isPermanent) {
        return json({ error: "Only a permanent admin can open or change another admin's account." }, 403);
      }
    }
    if (action === "ban_user" && payload.userId === caller.id) return json({ error: "You can't ban your own account." }, 400);

    switch (action) {
      case "list_users": {
        const query = ((payload.query as string) || "").toLowerCase().trim();
        // Page through ALL accounts (a single call only returns 200).
        let users: any[] = [];
        for (let page = 1; page <= 50; page++) {
          const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
          if (error) throw error;
          users = users.concat(data.users);
          if (data.users.length < 200) break;
        }
        if (query) users = users.filter(u => (u.email || "").toLowerCase().includes(query));

        // Counted inside the database. Reading every ledger here to count it let a
        // few very large accounts use up this function's memory, for all admins.
        const { data: counts, error: countError } = await admin.rpc("admin_entry_counts");
        if (countError) console.error("[admin-actions] entry counts:", countError.message);

        const withSecondStep = await secondStepUsers();
        const results = users.map((u) => {
          const meta = u.app_metadata || {};
          const isBanned = !!(u.banned_until && new Date(u.banned_until) > new Date());
          return {
            id: u.id,
            email: u.email,
            created_at: u.created_at,
            last_sign_in_at: u.last_sign_in_at ?? null,
            email_confirmed_at: u.email_confirmed_at ?? null,
            banned: isBanned,
            ban_reason: isBanned ? (meta.ban_reason ?? null) : null,
            ban_until: isBanned ? (meta.ban_forever ? null : (meta.ban_until ?? null)) : null,
            entryCount: counts?.[u.id] ?? 0,
            isAdmin: adminSet.has((u.email || "").toLowerCase()),
            secondStep: withSecondStep.has(u.id),
            secondStepPausedUntil: pausedUntil(u),
          };
        });
        return json({ users: results });
      }

      // Profile photos for the list. The database hands over only pictures of a normal
      // size: a few huge ones would use up this function's memory.
      case "user_photos": {
        const { data, error } = await admin.rpc("admin_user_photos", { ids: payload.userIds });
        if (error) throw error;
        return json({ photos: data ?? {} });
      }

      case "ban_user": {
        const { userId, reason, durationHours } = payload;
        if (!userId) return json({ error: "Missing userId." }, 400);
        const forever = durationHours == null;
        // ~100 years — effectively indefinite until explicitly unbanned.
        const banDurationStr = forever ? "876000h" : `${Number(durationHours)}h`;
        const banUntilISO = forever ? null : new Date(Date.now() + Number(durationHours) * 3600_000).toISOString();
        const { error } = await admin.auth.admin.updateUserById(userId, {
          ban_duration: banDurationStr,
          app_metadata: {
            ban_reason: reason || null,
            ban_until: banUntilISO,
            ban_forever: forever,
          },
        });
        if (error) throw error;
        return json({ ok: true });
      }

      case "unban_user": {
        const { userId } = payload;
        if (!userId) return json({ error: "Missing userId." }, 400);
        const { error } = await admin.auth.admin.updateUserById(userId, {
          ban_duration: "none",
          app_metadata: { ban_reason: null, ban_until: null, ban_forever: false },
        });
        if (error) throw error;
        return json({ ok: true });
      }

      case "admin_set_password": {
        const { userId, password } = payload;
        if (!userId || !password) return json({ error: "Missing userId or password." }, 400);
        if (String(password).length < MIN_PASSWORD) return json({ error: `Password must be at least ${MIN_PASSWORD} characters.` }, 400);
        const { error } = await admin.auth.admin.updateUserById(userId, { password: String(password) });
        if (error) throw error;
        console.log(`[admin-actions] ${caller.email} set a new password for ${userId}`);
        return json({ ok: true });
      }

      case "impersonate_user": {
        const { userId, redirectTo } = payload;
        if (!userId) return json({ error: "Missing userId." }, 400);
        const { data: targetData, error: targetErr } = await admin.auth.admin.getUserById(userId);
        if (targetErr || !targetData?.user?.email) return json({ error: "Couldn't find that user." }, 404);

        // Guardrail: don't let one admin quietly open a session as another
        // admin account. Remove this block if that's actually something
        // you want to allow.
        const targetEmail = targetData.user.email.toLowerCase();
        if (adminSet.has(targetEmail)) {
          return json({ error: "Refusing to impersonate another admin account." }, 403);
        }

        // The link would only lead to the question for a code.
        if (!pausedUntil(targetData.user) && (await secondStepUsers()).has(userId.toLowerCase())) {
          return json({ error: "This account has two-step sign-in. Pause that first in the account's window, under Access." }, 403);
        }

        // Without this, generateLink falls back to the project's Site URL
        // (Auth settings in the Supabase dashboard) — which may not be
        // where this copy of the app is actually hosted, so the signed-in
        // tab can land on the wrong page instead of back in the app. The
        // client sends its own location.origin + pathname as redirectTo;
        // ALLOWED_REDIRECT_HOSTS below is a light allowlist so a caller
        // can't point a generated session link at an arbitrary domain.
        const finalRedirect = pickRedirect(redirectTo) ?? `${SUPABASE_URL}/`;

        const { data, error } = await admin.auth.admin.generateLink({
          type: "magiclink",
          email: targetData.user.email,
          options: { redirectTo: finalRedirect },
        });
        if (error) throw error;

        // Log this for your own audit trail — who impersonated whom, when.
        console.log(`[admin-actions] ${caller.email} logged in as ${targetData.user.email} at ${new Date().toISOString()}`);

        return json({ link: data.properties.action_link });
      }

      case "resend_confirmation": {
        const { userId } = payload;
        if (!userId) return json({ error: "Missing userId." }, 400);
        const { data: targetData, error: targetErr } = await admin.auth.admin.getUserById(userId);
        if (targetErr || !targetData?.user?.email) return json({ error: "Couldn't find that user." }, 404);
        if (targetData.user.email_confirmed_at) {
          return json({ error: "This account's email is already confirmed." }, 400);
        }
        // generateLink("signup") needs a password and never sends mail;
        // auth.resend() re-sends the real confirmation email.
        const emailRedirectTo = pickRedirect(payload.redirectTo);
        const { error } = await admin.auth.resend({
          type: "signup",
          email: targetData.user.email,
          ...(emailRedirectTo ? { options: { emailRedirectTo } } : {}),
        });
        if (error) throw error;
        console.log(`[admin-actions] ${caller.email} resent confirmation email to ${targetData.user.email} at ${new Date().toISOString()}`);
        return json({ ok: true });
      }

      case "set_admin": {
        const { userId, isAdmin: makeAdmin } = payload;
        if (!userId) return json({ error: "Missing userId." }, 400);
        const { data: targetData, error: targetErr } = await admin.auth.admin.getUserById(userId);
        if (targetErr || !targetData?.user?.email) return json({ error: "Couldn't find that user." }, 404);
        const targetEmail = targetData.user.email.toLowerCase();
        if (makeAdmin) {
          // Otherwise someone who only has their password could add a phone of their own and get in.
          if (!(await secondStepUsers()).has(userId.toLowerCase())) return json({ error: "Ask them to turn on two-step sign-in on their Profile first." }, 400);
          const { error } = await admin.from("admin_users").upsert({ email: targetEmail }, { onConflict: "email" });
          if (error) throw new Error("Couldn't save admin (run admin-setup.sql first): " + error.message);
        } else {
          if (BOOTSTRAP_ADMINS.includes(targetEmail)) {
            return json({ error: "This is a permanent admin — remove them from the ADMIN_EMAILS secret instead." }, 400);
          }
          if (targetEmail === (caller.email || "").toLowerCase()) {
            return json({ error: "You can't remove your own admin access." }, 400);
          }
          const { error } = await admin.from("admin_users").delete().eq("email", targetEmail);
          if (error) throw error;
        }
        console.log(`[admin-actions] ${caller.email} ${makeAdmin ? "made" : "removed"} admin: ${targetEmail}`);
        return json({ ok: true });
      }

      // For someone who lost their phone and their setup key.
      case "remove_second_step": {
        const { userId } = payload;
        if (!userId) return json({ error: "Missing userId." }, 400);
        const { data, error } = await admin.auth.admin.mfa.listFactors({ userId });
        if (error) throw error;
        for (const factor of data.factors) {
          const { error: removeErr } = await admin.auth.admin.mfa.deleteFactor({ userId, id: factor.id });
          if (removeErr) throw removeErr;
        }
        await setPause(userId, null); // or it would count for a phone set up within the hour
        console.log(`[admin-actions] ${caller.email} turned off two-step sign-in for ${userId}`);
        return json({ ok: true });
      }

      // To open an account that asks for a code. The person's phone stays set up, and the
      // pause ends by itself, so that a forgotten one leaves nobody unprotected.
      case "pause_second_step": {
        const { userId } = payload;
        if (!userId) return json({ error: "Missing userId." }, 400);
        const { data, error } = await admin.auth.admin.getUserById(userId);
        if (error || !data?.user) return json({ error: "Couldn't find that user." }, 404);
        if (adminSet.has((data.user.email || "").toLowerCase())) {
          return json({ error: "An admin's two-step sign-in can't be paused." }, 403);
        }
        if (!(await secondStepUsers()).has(userId.toLowerCase())) return json({ error: "This account has no two-step sign-in." }, 400);
        const until = new Date(Date.now() + PAUSE_MS).toISOString();
        await setPause(userId, until);
        console.log(`[admin-actions] ${caller.email} paused two-step sign-in for ${userId} until ${until}`);
        return json({ ok: true, until });
      }

      case "resume_second_step": {
        const { userId } = payload;
        if (!userId) return json({ error: "Missing userId." }, 400);
        await setPause(userId, null);
        console.log(`[admin-actions] ${caller.email} turned two-step sign-in back on for ${userId}`);
        return json({ ok: true });
      }

      case "sign_out_user": {
        const { userId } = payload;
        if (!userId) return json({ error: "Missing userId." }, 400);
        const { error } = await admin.rpc("admin_revoke_sessions", { uid: userId });
        if (error) throw new Error("Couldn't revoke sessions (run admin-setup.sql first): " + error.message);
        console.log(`[admin-actions] ${caller.email} signed out all sessions for ${userId}`);
        return json({ ok: true });
      }

      case "delete_user": {
        const { userId } = payload;
        if (!userId) return json({ error: "Missing userId." }, 400);
        const { data: targetData, error: targetErr } = await admin.auth.admin.getUserById(userId);
        if (targetErr || !targetData?.user) return json({ error: "Couldn't find that user." }, 404);
        const targetEmail = (targetData.user.email || "").toLowerCase();
        if (adminSet.has(targetEmail)) {
          return json({ error: "Refusing to delete an admin account." }, 403);
        }
        // Remove their ledger data first, then the auth account itself.
        const { error: dataErr } = await admin.from("kv_store").delete().eq("user_id", userId);
        if (dataErr) throw dataErr;
        const { error: authErr } = await admin.auth.admin.deleteUser(userId);
        if (authErr) throw authErr;
        console.log(`[admin-actions] ${caller.email} permanently deleted account ${targetEmail || userId} at ${new Date().toISOString()}`);
        return json({ ok: true });
      }

      case "wipe_user_data": {
        const { userId } = payload;
        if (!userId) return json({ error: "Missing userId." }, 400);
        const { error } = await admin.from("kv_store").delete().eq("user_id", userId);
        if (error) throw error;
        console.log(`[admin-actions] ${caller.email} wiped all data for user ${userId} at ${new Date().toISOString()}`);
        return json({ ok: true });
      }

      // ---- In-app notifications (no email — just the shared inbox everyone
      // reads via the 🔔 bell). Writing here uses the service-role client,
      // which is why the client-side sharedStore.addNotification/update/
      // delete are no-ops when Supabase is configured: the anon key isn't
      // allowed to write a feed every account reads, only to read it. ----
      case "send_notification": {
        const { targets, subject, body } = payload;
        if (!Array.isArray(targets) || !targets.length) return json({ error: "Missing targets." }, 400);
        if (!subject || !body) return json({ error: "Missing subject or body." }, 400);
        const { data, error } = await admin
          .from("notifications")
          .insert({ id: crypto.randomUUID(), subject: String(subject), body: String(body), targets })
          .select("id")
          .single();
        if (error) throw error;
        console.log(`[admin-actions] ${caller.email} sent notification "${subject}" to ${targets.join(", ")}`);
        return json({ ok: true, id: data.id, sent: targets.length });
      }

      case "edit_notification": {
        const { id, subject, body, targets } = payload;
        if (!id) return json({ error: "Missing id." }, 400);
        const patch: Record<string, unknown> = {};
        if (subject != null) patch.subject = String(subject);
        if (body != null) patch.body = String(body);
        if (targets != null) patch.targets = targets;
        const { error } = await admin.from("notifications").update(patch).eq("id", id);
        if (error) throw error;
        return json({ ok: true });
      }

      case "delete_notification": {
        const { id } = payload;
        if (!id) return json({ error: "Missing id." }, 400);
        const { error } = await admin.from("notifications").delete().eq("id", id);
        if (error) throw error;
        return json({ ok: true });
      }

      case "get_user_data": {
        const { userId } = payload;
        if (!userId) return json({ error: "Missing userId." }, 400);
        const [entriesRow, catsRow, profileRow] = await Promise.all([
          admin.from("kv_store").select("value,updated_at").eq("user_id", userId).eq("key", "entries").maybeSingle(),
          admin.from("kv_store").select("value").eq("user_id", userId).eq("key", "categories").maybeSingle(),
          admin.from("kv_store").select("value").eq("user_id", userId).eq("key", "profile").maybeSingle(),
        ]);
        // A failed read must not look like an empty ledger: the next save
        // would then replace the real one.
        if (entriesRow.error) throw entriesRow.error;
        return json({
          entries: entriesRow.data?.value || [],
          entriesUpdatedAt: entriesRow.data?.updated_at ?? null,
          categories: catsRow.data?.value || null,
          profile: profileRow.data?.value || null,
        });
      }

      // Saves only over the version the admin was looking at. Without this,
      // entries the user added in the meantime would be lost.
      case "save_user_entries": {
        const { userId, entries, expectedUpdatedAt } = payload;
        if (!userId || !Array.isArray(entries)) return json({ error: "Missing userId or entries." }, 400);
        if (expectedUpdatedAt === undefined) {
          return json({ error: "This page is out of date. Reload it and try again." }, 400);
        }
        const updated_at = new Date().toISOString();
        const update = admin.from("kv_store").update({ value: entries, updated_at }).eq("user_id", userId).eq("key", "entries");
        const { data, error } = await (expectedUpdatedAt === null
          ? update.is("updated_at", null)
          : update.eq("updated_at", expectedUpdatedAt)).select("updated_at");
        if (error) throw error;
        let saved = data?.[0];
        if (!saved && expectedUpdatedAt === null) {
          // This user had no entries yet. The insert fails if they have some by now.
          const { data: added, error: addError } = await admin
            .from("kv_store").insert({ user_id: userId, key: "entries", value: entries, updated_at }).select("updated_at");
          if (addError && addError.code !== "23505") throw addError;
          saved = added?.[0];
        }
        if (!saved) return json({ error: "This user's entries changed in the meantime.", code: "entries_changed" }, 409);
        return json({ ok: true, entriesUpdatedAt: saved.updated_at });
      }

      default:
        return json({ error: "Unknown action." }, 400);
    }
  } catch (e) {
    console.error("[admin-actions]", e);
    // Details of a failure are for admins only.
    return json({ error: isAdmin ? e?.message || String(e) : "Something went wrong." }, 500);
  }
});
