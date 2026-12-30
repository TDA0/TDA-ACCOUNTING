# Set up your own database

A copy of this code is not connected to any database. It works on one device without accounts. Follow these steps to add accounts and sync, using a [Supabase](https://supabase.com) project that belongs to you.

## 1. Create the project

1. Create a new project in Supabase.
2. Open **SQL Editor** and run these files, in this order:
   1. `supabase/setup.sql`
   2. `supabase/migrations/20261226_private_notifications.sql`
   3. `supabase/migrations/20261227_my_ban_info.sql`
   4. `supabase/migrations/20261227_tighten_access.sql`
   5. `supabase/migrations/20261228_admin_entry_counts.sql`
   6. `supabase/migrations/20261229_account_limits.sql`
   7. `supabase/migrations/20261229_second_step.sql`
   8. `supabase/migrations/20261229_second_step_pause.sql`
   9. `supabase/migrations/20261230_daily_backup.sql` (a copy of everyone's data each night, kept 30 days)
   10. `supabase/migrations/20261230_backup_limits.sql`
3. Under **Authentication**, keep email confirmation on, set the Site URL to the address where your copy will run, set the minimum password length to 8, and turn on "Require current password when updating".
4. Under **Realtime** settings, turn off "Allow public access".

## 2. Connect your copy

You need the project's URL and its **publishable** key, both in the Supabase project settings.

**On your computer:** copy `.env.example` to `.env.local` and fill in both values. Git ignores that file.

**On GitHub Pages:** in your repository, set Pages to publish from GitHub Actions. Then open Settings > Secrets and variables > Actions > Secrets and add `SUPABASE_URL` and `SUPABASE_KEY`. The next push to `main` publishes your site with them.

Never use a secret or service-role key here. Everything in these two values reaches the browser of every visitor. The rules in `setup.sql` are what keeps each account's data private.

## 3. Keep bots off the sign-in page (optional)

Supabase limits how often one address may try to sign in. A robot check also stops bots that change address. It uses Cloudflare Turnstile, which is free. Keep this order, or nobody can sign in:

1. In the Cloudflare dashboard, open Turnstile, add a widget in Managed mode and enter the host your copy runs on. You get a site key and a secret key.
2. Add the **site key** as the repository secret `TURNSTILE_SITE_KEY` (on your computer: `VITE_TURNSTILE_SITE_KEY` in `.env.local`), then publish again and wait until the new site is live.
3. In Supabase, open Authentication > Attack Protection, turn on Captcha protection, choose Turnstile and paste the **secret key** there. It goes nowhere else.

To turn it off, do step 3 the other way round first.

## 4. Turn on the Admin page (optional)

1. In `supabase/functions/admin-actions/index.ts`, replace the host in `ALLOWED_REDIRECT_HOSTS` with your own.
2. Deploy that function to your project with the name `admin-actions`.
3. Turn off "Verify JWT with legacy secret" in its settings: the function checks every caller itself. In its secrets, set `ADMIN_EMAILS` to your email address.
4. Sign in to the site, open Profile and turn on two-step sign-in. The Admin page stays shut until then. If an admin loses both the phone and the setup key, delete that user's MFA factor in the Supabase dashboard.
5. To see every notification that was sent, also add your address to the `admin_users` table.

## Contact addresses

"Report a bug" and "Contact support" write to the addresses at the end of `src/config.js`. Change them to yours.
