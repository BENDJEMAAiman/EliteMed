# Admin key

The admin key is an optional field on the sign-in and sign-up pages ("J’ai une clé administrateur").
When the key is right, the account gets the admin role and the browser opens `/admin`.

## How it is protected

- Only the SHA-256 hash of the key is stored, in the private `elitemed_private.admin_key` table.
  The key itself is never in the code, the repository or the database.
- The check runs on the server only (`public.redeem_admin_key`). The page never learns the hash.
- 5 wrong keys per account per hour, and 50 wrong keys per hour across all accounts, block
  further attempts until the hour has passed.
- Each successful use is written to the journal (`/admin/journal`, "Clé administrateur utilisée").
- A new admin must still set up an authenticator app (scan a QR code) before any admin page
  or admin action works. This slows down a misuse but does not stop it: someone who has
  the key can set up their own authenticator app on their own account.
- Suspended accounts cannot use the key, and an existing admin cannot use it again.

## Set or change the key

1. Pick a new key of at least 16 characters (long and random is best).
2. Compute its SHA-256 hash on your computer. In Windows PowerShell:

   ```powershell
   $key = 'EM-ADMIN-PUT-YOUR-NEW-KEY-HERE'
   -join ([Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($key)) | ForEach-Object { $_.ToString('x2') })
   ```

3. In the Supabase dashboard, open **SQL Editor** and run, with the 64-character hash:

   ```sql
   select elitemed_private.set_admin_key_hash('<64-character hash>');
   ```

The old key stops working immediately. Running the command again with a new hash replaces it.

## Turn the key off

```sql
select elitemed_private.disable_admin_key();
```

Turn it back on by setting a hash again.

## Admin key or invite link?

| | Admin key | Invite link (`/admin`, "Inviter un administrateur") |
| --- | --- | --- |
| Uses | Unlimited, until you change it | One account, then it is spent |
| Lifetime | Until you change or turn it off | 1 hour to 7 days |
| Best for | Setting up your own accounts | Adding another person |

If the key leaks, anyone who has it can become an admin (after the authenticator step).
Change it as soon as you have created the admin accounts you need, or turn it off and use invite links.
