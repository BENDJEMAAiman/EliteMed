import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth'
import { claimSession, fetchSessionStatus } from '../../lib/session'
import './SessionGuard.css'

type Notice = { kind: 'replaced' } | { kind: 'device_limit'; max: number } | null

/** Une connexion datant de moins de 2 minutes est considérée comme « neuve ». */
const FRESH_LOGIN_MS = 2 * 60 * 1000
const POLL_MS = 60 * 1000

/**
 * Applique la règle « un seul appareil actif » côté navigateur :
 *  - après une connexion neuve, cet appareil devient la session active ;
 *  - si la session est remplacée ailleurs, on ferme celle-ci avec un message clair.
 * Le serveur applique la même règle sur l'accès au contenu (voir backend-2.sql).
 * Les administrateurs sont exemptés.
 */
export default function SessionGuard() {
  const { user, isAdmin, loading } = useAuth()
  const [notice, setNotice] = useState<Notice>(null)
  const handledUid = useRef<string | null>(null)

  const uid = user?.id
  const lastSignIn = user?.last_sign_in_at

  // 1) À l'ouverture d'une session : enregistrer l'appareil si la connexion est neuve.
  useEffect(() => {
    if (loading) return
    if (!uid || isAdmin) {
      handledUid.current = null
      return
    }
    if (handledUid.current === uid) return
    handledUid.current = uid

    void (async () => {
      const fresh = Date.now() - new Date(lastSignIn ?? 0).getTime() < FRESH_LOGIN_MS

      if (!fresh) {
        // Session déjà ancienne (rechargement de page) : on ne « vole » pas la session active.
        const status = await fetchSessionStatus()
        if (status === 'replaced') {
          setNotice({ kind: 'replaced' })
          await supabase.auth.signOut({ scope: 'local' })
          return
        }
        if (status !== 'unclaimed') return
      }

      const result = await claimSession()
      if (result.status === 'device_limit') {
        setNotice({ kind: 'device_limit', max: result.max })
        await supabase.auth.signOut({ scope: 'local' })
      }
    })()
  }, [uid, isAdmin, loading, lastSignIn])

  // 2) Surveillance régulière : si une autre session a pris la place, on se ferme.
  useEffect(() => {
    if (loading || !uid || isAdmin) return

    const check = async () => {
      if (document.visibilityState !== 'visible') return
      const status = await fetchSessionStatus()
      if (status === 'replaced') {
        setNotice({ kind: 'replaced' })
        // scope « local » : ne ferme surtout pas l'autre session de l'étudiant.
        await supabase.auth.signOut({ scope: 'local' })
      }
    }

    const timer = window.setInterval(check, POLL_MS)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [uid, isAdmin, loading])

  if (!notice) return null

  return (
    <div className="session-guard" role="alertdialog" aria-modal="true" aria-labelledby="sg-title">
      <div className="session-guard__card">
        <h2 id="sg-title">
          {notice.kind === 'replaced' ? 'Session fermée' : "Limite d'appareils atteinte"}
        </h2>
        <p>
          {notice.kind === 'replaced'
            ? 'Votre compte a été ouvert sur un autre appareil. Pour protéger votre accès, une seule session active est autorisée à la fois.'
            : `Votre compte est déjà enregistré sur ${notice.max} appareils. Contactez l'équipe EliteMed pour réinitialiser vos appareils.`}
        </p>
        <div className="session-guard__actions">
          <Link to="/connexion" className="session-guard__btn" onClick={() => setNotice(null)}>
            Se reconnecter
          </Link>
          <button type="button" className="session-guard__link" onClick={() => setNotice(null)}>
            Fermer
          </button>
        </div>
      </div>
    </div>
  )
}
