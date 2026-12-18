import { createClient, type SupportedStorage } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

if (!supabaseUrl || !supabaseKey) {
  // Échec explicite au lieu d'une page blanche silencieuse en production.
  throw new Error(
    'Configuration manquante : définissez VITE_SUPABASE_URL et VITE_SUPABASE_PUBLISHABLE_KEY ' +
      '(fichier .env en local, variables d’environnement chez l’hébergeur), puis relancez le build.',
  )
}
if (import.meta.env.PROD && !supabaseUrl.startsWith('https://')) {
  throw new Error('VITE_SUPABASE_URL doit utiliser HTTPS en production.')
}

const REMEMBER_KEY = 'em_remember'

function safe<T>(run: () => T, fallback: T): T {
  try {
    return run()
  } catch {
    return fallback
  }
}

/** « Rester connecté » : décoché, la session vit dans sessionStorage et disparaît à la fermeture du navigateur. */
export function setRememberMe(remember: boolean) {
  safe(() => localStorage.setItem(REMEMBER_KEY, remember ? '1' : '0'), undefined)
}

const remembers = () => safe(() => localStorage.getItem(REMEMBER_KEY) !== '0', true)

const authStorage: SupportedStorage = {
  getItem: key => safe(() => (remembers() ? localStorage : sessionStorage).getItem(key), null),
  setItem: (key, value) => {
    safe(() => {
      const [target, other] = remembers() ? [localStorage, sessionStorage] : [sessionStorage, localStorage]
      target.setItem(key, value)
      other.removeItem(key)
    }, undefined)
  },
  removeItem: key => {
    safe(() => {
      localStorage.removeItem(key)
      sessionStorage.removeItem(key)
    }, undefined)
  },
}

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    storage: authStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
})
