# Security measures: what was planned, why it does not work on the web, what replaces it

The original plan is in `archive/backend-2/` (requirement S-24 and US-14) and in the SRS (section 9).
Server-side measures (row-level security, private storage, payment review, audit log, admin MFA)
were already sound and are kept. The measures below are the ones a browser cannot enforce.

| Planned measure | Why it is not feasible in a browser | Replacement (status) |
|---|---|---|
| **One device per student** (device ID in `localStorage`, max 2 registered devices) | A website cannot identify a device. `localStorage` is wiped by private browsing, by clearing data, by a second browser on the same PC, and can be copied between machines. Students get locked out; sharers are not stopped. | **Concurrent-session limit on the server** (implemented). Only the 2 most recent sign-ins of a student can open paid files. An older session gets a clear message and a "Déconnecter mes autres appareils" button (Supabase `signOut({ scope: 'others' })`). A session revoked in Supabase loses file access at once. Setting: `app_settings.max_active_sessions` (0 = off). |
| **Single active session** (polling `session_status` from the page, then signing out) | The check ran in JavaScript the user controls: removing the component, blocking the request or using the API directly skipped it. | Same server-side check as above, applied inside `issue_asset_ticket`, which every file opening must go through. Optional extra: Supabase Pro plan setting *Auth → Sessions → Single session per user*, plus *Time-box* and *Inactivity timeout*. |
| **PDF viewer that hides the toolbar** (`#toolbar=0`) and **watermark drawn over the iframe** | Browser PDF viewers ignore or allow bypassing these flags; the overlay is HTML on top of the page and disappears with the developer tools or a direct download. | **Watermark burned into the PDF on the server** (already present, improved): every page carries the account ID and the download date, so a leaked copy is traceable to one account and day. |
| **60-second signed links** | A link valid for hours after first opening can be shared. | Tickets still expire 60 s after issue. After the first opening, **PDFs and documents now die after 10 minutes**; only audio/video keep 4 hours (needed for seeking). Every request re-checks the entitlement. (implemented) |
| **Blocking screenshots, screen recording, printing, right-click, copy** | Impossible on the web: the OS, other apps, a phone camera or the developer tools always win. Blocking right-click only annoys honest users. | Deterrence and traceability instead: visible per-account watermark, per-student **opening rate limit** (`max_asset_opens_per_hour`, default 120) against bulk downloading, access log of every opening, and the studio list **"Comptes possiblement partagés"** (many sessions or IP addresses) so an admin can act. (implemented) |
| **True DRM** (no copy at all) | Needs a DRM video service (Widevine/FairPlay through e.g. Mux, Cloudflare Stream, Vimeo OTT) and still does not protect PDFs. The SRS lists it as a later release. | Optional later: host videos on a DRM-capable service with signed playback tokens. |

## Other enforcement added

- Names and phone numbers are validated in the forms **and** in the database (signup metadata is cleaned,
  `create_order` refuses invalid contacts, profile edits are normalised, size limits on every row).
- A student can hold at most 10 open orders; an order holds at most 20 bundles.
- Admin invites are valid for at most 7 days.
- Receipt uploads are checked for type (JPG, PNG, WEBP, PDF) and 5 MB before upload (the storage bucket enforces the same).
- Passwords: at least 8 characters with a letter and a digit (browser + Supabase `password_requirements`);
  changing a password needs a recent sign-in (`secure_password_change`).
- Auth error messages are translated and generic; the password-reset form no longer reveals whether an address has an account.
- "Rester connecté" now works: unchecked, the session lives only until the browser is closed.
- The file function can be limited to your own site with the `ALLOWED_ORIGINS` secret.
- Security headers for hosting (CSP, HSTS, frame blocking, nosniff, referrer and permissions policy): `vercel.json`, `public/_headers`.

## Tests

`supabase/tests/database/web_security.test.sql` (23 checks) covers the session limit, rate limit, ticket lifetimes,
sharing signals, contact validation and invite cap. `supabase/functions/get-asset/policy_test.ts` covers the error codes
and the origin allow-list. All earlier database tests (158 checks) and function tests still pass.
