# EliteMed — Backend test checklist (manual, on the live site)

Use **three browsers or private windows**: **A** = student 1, **B** = student 2, **ADM** = admin
(account with `role = 'admin'` and an authenticator app). Tick each box. "✗ expected" means
the action must FAIL. If it succeeds, that's a security bug.

For the "direct" tests, open the browser DevTools console on the site (F12 → Console). The
Supabase client is not global, so paste this once per tab to get one:

```js
const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2')
const key = Object.keys(localStorage).find(k => k.endsWith('-auth-token'))
const ses = JSON.parse(localStorage.getItem(key) ?? sessionStorage.getItem(key))
const sb = createClient('https://<project-ref>.supabase.co', '<publishable key>',
  { global: { headers: { Authorization: 'Bearer ' + ses.access_token } } })
```
(If the site's CSP blocks esm.sh, run these from a page on another origin such as `about:blank`, pasting the
access token from the site's localStorage. You can also use the Supabase SQL editor with `set role authenticated`.)

---

## 1. Accounts and sign-in

- [ ] Sign up with a new email → "Vérifiez votre e-mail" message; confirmation email arrives; link opens `/connexion`.
- [ ] Sign in **before** confirming → refused with "Confirmez votre adresse e-mail…".
- [ ] Wrong password → "Adresse e-mail ou mot de passe incorrect." (no hint whether the email exists).
- [ ] 6+ wrong passwords quickly → rate-limit message ("Trop de tentatives…").
- [ ] Signup with phone `abc`, name `A`, password `password` → each refused with a French message.
- [ ] Signup with a 300-character name via the console (`sb.auth.signUp({email, password, options:{data:{full_name:'x'.repeat(300)}}})`) → account created, name cut to 150 in `profiles`.
- [ ] Turnstile widget appears on login/signup/forgot (production only, when the site key is set).
- [ ] Forgot password with an unknown email → same neutral message as a known one.
- [ ] Reset link → new password page → weak password refused → strong one accepted → redirected to dashboard.
- [ ] "Rester connecté" **unchecked** → close the whole browser → reopen → signed out. Checked → still signed in.
- [ ] Google sign-in returns to the site, signed in, and a profile row is created.

## 2. Catalogue (visitor, signed out)

- [ ] `/medecine`, `/pharmacie`, `/medecine-dentaire` list only **published, non-archived** courses.
- [ ] Unpublish a course as ADM → it disappears for visitors after refresh.
- [ ] Course page shows the outline (titles) but **no file buttons**.
- [ ] Direct: `sb.from('item_assets').select('*')` as a visitor → empty or error ✗ expected.
- [ ] Direct: `sb.storage.from('content').list()` → nothing ✗ expected.

## 3. Ordering and payment (student A)

- [ ] Join a course → order created, status **En attente**, reference `EM-…`, 48 h deadline shown.
- [ ] Join the same course again → "Vous avez déjà une inscription en cours…" (no duplicate order).
- [ ] Direct: `sb.rpc('create_order',{p_bundle_ids:['<bundle id>'],p_payment_method:'ccp',p_student_name:'A',p_student_phone:'x'})` → refused ✗ expected.
- [ ] Direct: try to insert an order with a price: `sb.from('orders').insert({...})` → refused ✗ expected (prices come from the server only).
- [ ] Upload a receipt: a `.exe` renamed `.pdf`, a 6 MB image → refused. A JPG under 5 MB → status **À vérifier**.
- [ ] "J'ai envoyé le reçu sur WhatsApp/Telegram" → status **À vérifier**, receipt channel shown.
- [ ] Course content page `/contenu/<id>` before approval → "Accès indisponible".
- [ ] Direct: `sb.rpc('has_bundle_access',{p_bundle_id:'<id>'})` → `false`.
- [ ] Order emails (if Resend is configured): one per status change, nothing for B.

## 4. Isolation between students (A vs B)

- [ ] As B, open A's payment page URL `/paiement/<A's order id>` → "Commande introuvable" ✗ expected.
- [ ] As B: `sb.from('orders').select('*')` → only B's orders.
- [ ] As B: `sb.from('profiles').select('*')` → only B's profile.
- [ ] As B: `sb.from('profiles').update({role:'admin'}).eq('id','<B id>')` → refused ✗ expected.
- [ ] As B: `sb.rpc('admin_review_order',{p_order_id:'<A order>',p_status:'approved',p_reason:'x'})` → refused ✗ expected.
- [ ] As B: `sb.storage.from('proofs').list('<A user id>')` → nothing ✗ expected.
- [ ] As B: `sb.rpc('admin_studio_stats')` and visiting `/admin` → refused / redirected ✗ expected.

## 5. Admin review (ADM)

- [ ] `/admin` asks for the authenticator code (first time: QR code to scan). Wrong code refused.
- [ ] Without the code (AAL1), direct `sb.rpc('admin_studio_stats')` → refused ✗ expected.
- [ ] Studio shows counters, top courses, recent activity, students.
- [ ] `/admin/inscriptions` → A's order under **À vérifier** → "Voir le reçu" opens the file.
- [ ] Approve without a reason (cancel the prompt) → nothing happens. With a reason → **Payé**.
- [ ] Approve a **CCP** order that has no receipt yet → refused ("Submit the payment proof…").
- [ ] Approve a **cash** order directly → allowed.
- [ ] Approve with "Durée dérogatoire" = 30 → A's access ends in 30 days (dashboard shows the date).
- [ ] Reject another order with a reason → A sees **Rejeté** and the reason on the payment page.
- [ ] Revoke A's access with a reason → A's `/contenu` page becomes "Accès indisponible" immediately.
- [ ] Every decision appears in "Activité récente" with your name and the reason.
- [ ] Catalogue: change a price → old orders keep the old price, a new order uses the new price.
- [ ] Catalogue: a course with no published item cannot be made visible.

## 6. Paid content delivery (student A with access)

- [ ] `/contenu/<id>` lists the files. Opening a PDF shows **"EliteMed / <account id> / <date>"** on every page.
- [ ] Copy the PDF link, wait **11 minutes**, open it in another browser → refused.
- [ ] A video link keeps working while seeking for a long time (up to 4 h).
- [ ] Copy a fresh link (do not open it), wait 70 seconds → refused (60 s window).
- [ ] Revoke access while a PDF link is still fresh → the link stops working.
- [ ] Direct: `sb.storage.from('content').createSignedUrl('<path>',60)` for a PDF → refused ✗ expected.

## 7. Session limit and rate limit (new protections)

- [ ] Sign in as A in browsers 1, 2, then 3. In browser **1** (the oldest), open a file → message
      "Votre compte est ouvert sur trop d'appareils…" with the button **Déconnecter mes autres appareils**.
- [ ] Click it → browser 1 can open files; browsers 2 and 3 are signed out on their next action.
- [ ] As ADM, studio → "Comptes possiblement partagés" lists A after the step above.
- [ ] In SQL, `update app_settings set value='3' where key='max_asset_opens_per_hour'`, open 4 files as A →
      the 4th shows "Vous avez ouvert beaucoup de fichiers…". Set it back to `120`.

## 8. Account deletion and data rules

- [ ] Delete student B from Supabase → Authentication → Users → B's open orders become **Expiré**,
      their name/phone are blanked on kept orders, their access disappears; the orders stay in the admin list.
- [ ] Admin invite: as ADM, `sb.rpc('admin_create_invite',{p_valid_hours:1000})` → refused; `24` → returns a code.
      As student B, `sb.rpc('redeem_admin_invite',{p_token:'<code>'})` → B becomes admin; reusing the code fails.

## 9. Hosting checks (after deploying)

- [ ] `https://securityheaders.com` on your domain → grade A (CSP, HSTS, X-Frame-Options present).
- [ ] Refreshing a deep URL (e.g. `/admin/catalogue`) loads the page, not a 404.
- [ ] The site cannot be embedded in an `<iframe>` on another domain.
- [ ] From another website's console, `fetch('https://<ref>.supabase.co/functions/v1/get-asset',{method:'POST'})`
      is blocked by CORS once `ALLOWED_ORIGINS` is set.
