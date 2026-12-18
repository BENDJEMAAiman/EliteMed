import type { Lang, Vars } from './context'

/** Langue courante pour les fonctions hors composants (dates, prix). */
let current: Lang = 'fr'
export const setLocale = (lang: Lang) => { current = lang }
export const currentLang = () => current
export const intlLocale = () => (current === 'ar' ? 'ar-DZ' : 'fr-FR')

export function fill(text: string, vars?: Vars) {
  if (!vars) return text
  return text.replace(/\{(\w+)\}/g, (all, name: string) => (name in vars ? String(vars[name]) : all))
}
