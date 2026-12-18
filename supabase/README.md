# Backend EliteMed

Appliquer les fichiers de `migrations/` par horodatage. La première migration prend en charge une base Supabase vide et le schéma historique de production. Les données historiques conservées se trouvent dans le schéma privé `elitemed_legacy`. Les anciennes inscriptions payées donnent un accès sans date de fin. Les offres déduites de l’historique sont créées en brouillon. Le fichier `seed.sql` initialise les années, spécialités, modules et leurs associations.

## Développement local

Renseigner `SUPABASE_AUTH_CAPTCHA_SECRET` pour Supabase Auth et `VITE_TURNSTILE_SITE_KEY` pour Vite. Utiliser une paire correspondant aux domaines de l’application. Le client lit uniquement la clé publique. Le retour de récupération local est `http://localhost:5173/reinitialiser-mot-de-passe`.

```sh
supabase start
supabase db reset
supabase test db
deno test --allow-env functions/get-asset/handler_test.ts functions/get-asset/policy_test.ts functions/notify/handler_test.ts
```

Lancer les trois commandes Supabase depuis la racine du projet. Lancer la commande Deno depuis le dossier `supabase`. La suite SQL utilise deux étudiants et un administrateur, puis annule sa transaction.

## Projet hébergé

Pour une base liée, `supabase db dump --linked -f schema-before.sql` exporte le schéma par défaut. Exécuter `diagnostics.sql` dans SQL Editor pour relever la structure et les effectifs. Appliquer les migrations avec `supabase db push`. Consulter `supabase migration list` pour vérifier les versions.

```sh
supabase functions deploy get-asset --no-verify-jwt
supabase functions deploy notify --no-verify-jwt
supabase secrets set ALLOWED_ORIGINS=https://votre-domaine.dz,https://www.votre-domaine.dz
```

`ALLOWED_ORIGINS` limite les sites autorisés à appeler `get-asset` depuis un navigateur (sans cette variable, `*` reste accepté pour le développement local).

### Limites de session et de téléchargement

La migration `20261218000100_web_security.sql` remplace le verrouillage par appareil (non fiable dans un navigateur) : seules les `max_active_sessions` connexions les plus récentes d’un étudiant (2 par défaut) peuvent ouvrir les fichiers payants, et un étudiant ne peut pas ouvrir plus de `max_asset_opens_per_hour` fichiers par heure (120 par défaut). Les deux réglages se modifient dans `public.app_settings` (0 désactive). Après la première ouverture, un lien de PDF reste valable 10 minutes, un lien audio ou vidéo 4 heures. Le studio liste les comptes possiblement partagés (`admin_sharing_signals`).

La fonction `get-asset` demande le JWT utilisateur pour émettre un ticket à ouvrir dans les 60 secondes. Après sa première ouverture, le ticket reste utilisable quelques heures (4 h) pour que les lecteurs audio et vidéo puissent se déplacer dans le média. Elle vérifie les droits à chaque requête, journalise l’accès à la première ouverture et filigrane chaque page des PDF. Les fichiers sont enregistrés dans le bucket privé `content`, les reçus dans `proofs` et les couvertures publiques dans `covers`. Un fichier privé est lié à un élément via `item_assets.storage_path`.

La fonction `notify` utilise les secrets Edge `RESEND_API_KEY`, `NOTIFY_FROM` (expéditeur vérifié) et `NOTIFY_WORKER_SECRET` (valeur aléatoire privée). Enregistrer la même valeur sous `elitemed_notify_secret` dans Vault et l’URL HTTPS complète de la fonction sous `elitemed_notify_url`. Les destinataires sont issus des comptes confirmés. Les tâches `elitemed-notify` et `elitemed-expire-orders` apparaissent dans Supabase Cron. La première traite la file d’envoi chaque minute et la seconde expire les commandes en attente toutes les cinq minutes. Les justificatifs déjà soumis restent disponibles pour la revue.

Dans Auth, activer la confirmation des e-mails, une longueur de mot de passe d’au moins 8, Turnstile et TOTP. Ajouter l’URL de retour exacte à la liste des redirections autorisées. Dans le studio, une session administrateur de niveau AAL2 est requise. L’organisation gère l’abonnement dans Billing.

## Suppression d’un compte

Avant de supprimer définitivement un compte dans Supabase Auth, vérifier les objets Storage qui lui appartiennent. Gérer les fichiers à conserver ou à supprimer via Storage. La suppression retire le profil, les droits d’accès et les notifications en attente. Elle clôture les commandes ouvertes. Les commandes et leurs lignes restent consultables par les administrateurs. Les noms et numéros de téléphone copiés dans les commandes conservées sont effacés. Les justificatifs conservés, les archives et les journaux suivent leur propre politique de conservation.
