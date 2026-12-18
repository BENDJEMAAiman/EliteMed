import { useContext } from 'react'
import { LangContext } from './context'

export function useLang() {
  const ctx = useContext(LangContext)
  if (!ctx) throw new Error('useLang must be used inside <LangProvider>')
  return ctx
}

/** Raccourci : const t = useT(); t('Bonjour'). */
export const useT = () => useLang().t
