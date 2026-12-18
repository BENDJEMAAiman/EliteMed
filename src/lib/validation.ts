/**
 * Validation côté navigateur. Elle sert uniquement le confort de saisie :
 * la base revalide les mêmes règles (contraintes et fonctions RPC).
 */

export const NAME_MAX = 120
export const PASSWORD_MIN = 8
export const RECEIPT_MAX_BYTES = 5 * 1024 * 1024
export const RECEIPT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const

/** Espaces multiples réduits, bords retirés. */
export const cleanText = (value: string) => value.replace(/\s+/g, ' ').trim()

export function validateName(value: string, label = 'Le nom'): string | null {
  const name = cleanText(value)
  if (name.length < 2) return `${label} doit contenir au moins 2 caractères.`
  if (name.length > NAME_MAX) return `${label} ne doit pas dépasser ${NAME_MAX} caractères.`
  if (/[<>{}[\]\\/@#$%^*=|~`]/.test(name) || /\d/.test(name)) return `${label} contient des caractères non autorisés.`
  return null
}

/** Retire espaces, tirets, points et parenthèses : « +213 555-12 34 56 » → « +213555123456 ». */
export const normalizePhone = (value: string) => value.replace(/[\s().-]/g, '')

/** Numéro algérien (05/06/07 ou fixe 0XX) ou international au format +XXXXXXXX. */
export function validatePhone(value: string, required: boolean): string | null {
  const phone = normalizePhone(value)
  if (!phone) return required ? 'Le numéro de téléphone est obligatoire.' : null
  if (/^(?:\+213|00213|0)[1-9]\d{7,8}$/.test(phone) || /^\+[1-9]\d{7,14}$/.test(phone)) return null
  return 'Numéro de téléphone invalide (ex. 0555 12 34 56 ou +213 555 12 34 56).'
}

export function validatePassword(password: string, confirm?: string): string | null {
  if (password.length < PASSWORD_MIN) return `Le mot de passe doit contenir au moins ${PASSWORD_MIN} caractères.`
  if (password.length > 72) return 'Le mot de passe ne doit pas dépasser 72 caractères.'
  if (!/[A-Za-zÀ-ÿ]/.test(password) || !/\d/.test(password)) {
    return 'Le mot de passe doit contenir au moins une lettre et un chiffre.'
  }
  if (confirm !== undefined && password !== confirm) return 'Les mots de passe ne correspondent pas.'
  return null
}

export function validateReceipt(file: File | null): string | null {
  if (!file) return 'Sélectionnez un fichier.'
  if (file.size === 0) return 'Le fichier est vide.'
  if (file.size > RECEIPT_MAX_BYTES) return 'Le fichier dépasse 5 Mo.'
  if (!(RECEIPT_TYPES as readonly string[]).includes(file.type)) {
    return 'Formats acceptés : JPG, PNG, WEBP ou PDF.'
  }
  return null
}

/** Messages Supabase Auth traduits ; les autres restent génériques pour ne rien divulguer. */
export function authErrorMessage(error: { message?: string; code?: string; status?: number }): string {
  const code = error.code ?? ''
  const message = (error.message ?? '').toLowerCase()
  if (code === 'invalid_credentials' || message.includes('invalid login credentials')) {
    return 'Adresse e-mail ou mot de passe incorrect.'
  }
  if (code === 'email_not_confirmed' || message.includes('email not confirmed')) {
    return 'Confirmez votre adresse e-mail avant de vous connecter (vérifiez vos spams).'
  }
  if (code === 'user_already_exists' || message.includes('already registered')) {
    return 'Un compte existe déjà avec cette adresse e-mail.'
  }
  if (code === 'weak_password' || message.includes('password should')) {
    return 'Mot de passe trop faible. Utilisez au moins 8 caractères avec lettres et chiffres.'
  }
  if (code === 'same_password') return 'Choisissez un mot de passe différent de l’ancien.'
  if (code.startsWith('captcha') || message.includes('captcha')) {
    return 'La vérification de sécurité a échoué. Réessayez.'
  }
  if (error.status === 429 || code.includes('rate_limit') || message.includes('rate limit')) {
    return 'Trop de tentatives. Patientez quelques minutes avant de réessayer.'
  }
  if (code === 'reauthentication_needed') return 'Reconnectez-vous puis réessayez.'
  return 'Une erreur est survenue. Réessayez dans un instant.'
}
