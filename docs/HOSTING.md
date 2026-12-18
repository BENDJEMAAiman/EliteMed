# Hosting EliteMed

EliteMed is a static React app (built by Vite into `dist/`) plus a Supabase backend
(database, Auth, Storage, Edge Functions). You host the two parts separately.

## 1. Supabase (backend)

1. Create a Supabase project (or use the existing one) and install the Supabase CLI.
2. Link and push the migrations from the project root:
   ```sh
   supabase link --project-ref <your-project-ref>
   supabase db push            # applies supabase/migrations, including 20261218000100_web_security.sql
   supabase migration list     # check that every version is applied
   ```
   Run `supabase/seed.sql` once in the SQL Editor only for a new, empty project.
3. Deploy the Edge Functions and set their secrets:
   ```sh
   supabase functions deploy get-asset --no-verify-jwt
   supabase functions deploy notify --no-verify-jwt
   supabase secrets set ALLOWED_ORIGINS=https://your-domain.com,https://www.your-domain.com
   supabase secrets set RESEND_API_KEY=... NOTIFY_FROM="EliteMed <noreply@your-domain.com>" NOTIFY_WORKER_SECRET=<long random value>
   ```
   In Vault, store the same worker secret as `elitemed_notify_secret` and the function URL
   `https://<project-ref>.supabase.co/functions/v1/notify` as `elitemed_notify_url` (see `supabase/README.md`).
4. Dashboard → **Authentication**:
   - URL Configuration: Site URL `https://your-domain.com`; Redirect URLs `https://your-domain.com/reinitialiser-mot-de-passe`
     and `https://your-domain.com/connexion` (keep the localhost ones for development).
   - Email: confirmations on, *Secure password change* on, minimum length 8, password requirement *letters and digits*.
   - Attack Protection: enable CAPTCHA with Cloudflare Turnstile and paste the **secret** key.
   - Multi-Factor: TOTP enabled (required for the admin studio).
   - Providers → Google: Client ID/secret, and add `https://<project-ref>.supabase.co/auth/v1/callback`
     as an authorised redirect URI in Google Cloud.
   - Custom SMTP (for example Resend) so confirmation and reset emails are not limited to a few per hour.
   - Optional (Pro plan): Sessions → *Single session per user*, *Time-box* and *Inactivity timeout*.
5. Turnstile (Cloudflare dashboard): add your production domain to the widget's hostnames.
6. Backups: Pro plan has daily backups; enable Point-in-Time Recovery if needed and test a restore once (SRS §8).

## 2. Frontend (static site)

Requirements: Node.js 22.12 or newer. Build command `npm run build`, output folder `dist`.

Set these environment variables in the host's dashboard (they are compiled into the bundle, so
rebuild after any change). See `.env.example`:

| Variable | Required | Value |
|---|---|---|
| `VITE_SUPABASE_URL` | yes | `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | yes | Publishable (anon) key. Never the service_role key. |
| `VITE_TURNSTILE_SITE_KEY` | yes in production | Turnstile site key (public). |
| `VITE_PAYMENT_RIP`, `VITE_PAYMENT_CCP`, `VITE_PAYMENT_HOLDER`, `VITE_PAYMENT_WHATSAPP`, `VITE_PAYMENT_TELEGRAM` | yes | Real payment details. The defaults are placeholders. |

### Vercel
Import the folder (or its Git repository). `vercel.json` already sets the build, SPA rewrites,
security headers and caching. Add the variables under *Settings → Environment Variables*.

### Netlify
`netlify.toml`, `public/_redirects` and `public/_headers` are ready. Add the variables under
*Site configuration → Environment variables*. Drag-and-drop of `dist/` also works after a local build.

### Cloudflare Pages
Framework preset *Vite*, build `npm run build`, output `dist`, variable `NODE_VERSION=22.12.0`.
`public/_redirects` and `public/_headers` are picked up automatically.

### Any other static host (Apache, Nginx, cPanel)
Upload the content of `dist/`, rewrite every unknown path to `/index.html`, and copy the headers
from `public/_headers` into the server configuration. Serve over HTTPS only.

## 3. Content Security Policy

The CSP in `vercel.json` / `public/_headers` allows only this site, `*.supabase.co`, Google Fonts
and Cloudflare Turnstile. If you use a Supabase custom domain, a CDN for images, or analytics,
add that origin to the matching directive (`connect-src`, `img-src`, `script-src`) in both files.

## 4. Checklist before going live

- [ ] `npm run check` passes (lint, type check, build).
- [ ] Migrations applied, functions deployed, secrets set (`ALLOWED_ORIGINS` with the real domain).
- [ ] Auth URLs, Turnstile, TOTP, SMTP and Google provider configured for the production domain.
- [ ] Real payment details in the `VITE_PAYMENT_*` variables.
- [ ] Test with two student accounts and one admin: sign up, order, upload a receipt, approve,
      open a PDF (watermark visible), sign in on a third browser and confirm the oldest session is refused.
- [ ] Rotate any key that was ever committed or shared. `.env` is ignored by Git; keep it that way.
- [ ] Backup restore tested once.
