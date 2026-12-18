import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { LangContext, type Lang, type Vars } from './context'
import { fill, setLocale } from './locale'

const KEY = 'elitemed.lang'

function initialLang(): Lang {
  const fromUrl = new URLSearchParams(window.location.search).get('lang')
  if (fromUrl === 'ar' || fromUrl === 'fr') return fromUrl
  try {
    return localStorage.getItem(KEY) === 'ar' ? 'ar' : 'fr'
  } catch {
    return 'fr'
  }
}


export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang)
  // Le dictionnaire arabe (~100 ko) n'est chargé que si l'arabe est choisi.
  const [dict, setDict] = useState<Record<string, string> | null>(null)

  useEffect(() => {
    if (lang !== 'ar' || dict) return
    let active = true
    import('./ar').then((m) => { if (active) setDict(m.AR) })
    return () => { active = false }
  }, [lang, dict])

  useEffect(() => {
    const root = document.documentElement
    root.lang = lang
    root.dir = lang === 'ar' ? 'rtl' : 'ltr'
    setLocale(lang)
    try { localStorage.setItem(KEY, lang) } catch { /* navigation privée */ }
  }, [lang])

  const setLang = useCallback((next: Lang) => {
    setLocale(next)
    setLangState(next)
  }, [])

  const t = useCallback(
    (french: string, vars?: Vars) => fill(lang === 'ar' && dict ? dict[french] ?? french : french, vars),
    [lang, dict],
  )

  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t])
  // Pas d'affichage en français le temps de charger l'arabe (quelques millisecondes).
  if (lang === 'ar' && !dict) return null
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>
}
