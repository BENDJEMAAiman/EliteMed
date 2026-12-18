import { createContext } from 'react'

export type Lang = 'fr' | 'ar'
export type Vars = Record<string, string | number>

export interface LangValue {
  lang: Lang
  setLang: (lang: Lang) => void
  /** Traduit une phrase française. Les {variables} sont remplacées par vars. */
  t: (french: string, vars?: Vars) => string
}

export const LangContext = createContext<LangValue | undefined>(undefined)
