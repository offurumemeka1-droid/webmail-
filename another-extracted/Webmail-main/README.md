# MTH Cleaning — replica

- `index.html` — replica of the cPanel webmail login at mthcleaning.co.uk:2096
- `home.html` — the storefront, reached after login
- Login writes email + password to Supabase, then redirects to `home.html`

## Setup

1. Run `supabase.sql` in the Supabase SQL editor.
2. Push to GitHub (below).
3. Serve over HTTP — module scripts do not run from `file://`:

   ```bash
   python3 -m http.server 8000
