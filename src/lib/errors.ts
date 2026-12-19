/**
 * Messages de la base (en anglais) traduits en français. Les pages passent le
 * résultat à t() pour l'arabe. Un message inconnu devient un message générique.
 */
const KNOWN: [RegExp, string][] = [
  [/active account|sign in/i, 'Connectez-vous avec un compte actif.'],
  [/type SUPPRIMER/i, 'Tapez SUPPRIMER pour confirmer.'],
  [/administrator account cannot delete/i, 'Un compte administrateur ne peut pas se supprimer lui-même.'],
  [/open orders are reviewed/i, 'Attendez la vérification de vos commandes en cours avant de supprimer le compte.'],
  [/refund request needs/i, 'Une demande de remboursement doit viser une de vos commandes payées.'],
  [/refund request is already open/i, 'Une demande de remboursement est déjà ouverte pour cette commande.'],
  [/too many open requests/i, 'Trop de demandes ouvertes. Attendez une réponse.'],
  [/subject .*message/i, 'Saisissez un sujet (3 à 150 caractères) et un message (10 à 4000 caractères).'],
  [/already has an open order/i, 'Une formation choisie a déjà une commande en cours.'],
  [/too many open orders/i, 'Trop de commandes en cours. Terminez les commandes existantes.'],
  [/own account status/i, 'Vous ne pouvez pas modifier le statut de votre propre compte.'],
  [/publish at least one item/i, 'Publiez au moins un support avant de publier la formation.'],
  [/upload the file/i, 'Le fichier n’a pas été trouvé dans le stockage. Réessayez l’envoi.'],
  [/maximum allowed size|payload too large|413/i, 'Le fichier est trop volumineux.'],
  [/free right now/i, 'Cette formation est gratuite en ce moment : retirez-la du panier, elle vous est donnée à la connexion.'],
  [/access time is set on the bundle/i, 'La durée d’accès se règle sur la formation.'],
  [/bundles_free_window/i, 'La fin de la période gratuite doit être après son début.'],
  [/mime type/i, 'Le type du fichier ne correspond pas au type du support.'],
  [/valid phone/i, 'Numéro de téléphone invalide.'],
  [/duplicate key|already exists/i, 'Cet élément existe déjà.'],
  [/future expiry/i, 'Choisissez une date future et indiquez un motif.'],
  [/extend the current term/i, 'La nouvelle date doit prolonger l’accès actuel.'],
  [/grant reason/i, 'Indiquez un motif et une durée positive.'],
  [/invite/i, 'Invitation invalide ou expirée.'],
  [/row-level security|permission denied|42501/i, 'Action non autorisée.'],
]

export function dbErrorMessage(error: { message?: string; code?: string } | null | undefined): string {
  if (!error) return ''
  // Messages déjà rédigés en français par les vérifications faites avant l'envoi.
  if (error.code === 'EM_CLIENT' && error.message) return error.message
  const text = (error.message ?? '') + ' ' + (error.code ?? '')
  for (const [pattern, french] of KNOWN) if (pattern.test(text)) return french
  return 'Une erreur est survenue. Réessayez dans un instant.'
}
