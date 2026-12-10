# MTH Cleaning — webmail replica

- `index.html` — cPanel-style webmail login
- `home.html` — storefront, reached after a verified login
- `functions/api/*` — Cloudflare Pages Functions. Supabase URL + key live only here.
- `supabase/schema.sql` — tables, RLS, RPCs, seed

## Deploy

1. Run `supabase/schema.sql` in the Supabase SQL editor. Put your real mailboxes in `webmail_accounts`.
2. Cloudflare Pages → project → Settings → Environment variables. Add **both** for Production **and** Preview:
   - `SUPABASE_URL` = `https://<ref>.supabase.co` (no trailing slash)
   - `SUPABASE_ANON_KEY` = anon/publishable key
   - optional `SUPABASE_SERVICE_KEY` = service_role key (bypasses RLS)
3. Redeploy. Env vars only apply to builds made after they are saved.
4. Check `/api/health` — every flag must be `true` before testing login.
5. Wrong password → *Incorrect password.* Correct password → `home.html`.

Never put the URL or key in `js/`.
