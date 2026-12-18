import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import '../../pages/AuthPage.css'
import { useT } from '../../i18n/useT'

const factorName = 'EliteMed Studio'

type Factor = { id: string; friendly_name?: string }
type Check = {
  token: string
  verified?: boolean
  factors?: Factor[]
  unfinished?: string
  error?: string
}

export default function AdminMfaGate({ token, children }: { token: string; children: ReactNode }) {
  const t = useT()
  const [check, setCheck] = useState<Check | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [selected, setSelected] = useState('')
  const [enrollment, setEnrollment] = useState<{ id: string; qr: string; secret: string } | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    async function checkSession() {
      const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel(token)
      if (assurance.error) throw assurance.error
      if (assurance.data.currentLevel === 'aal2') {
        if (active) setCheck({ token, verified: true })
        return
      }
      const factors = await supabase.auth.mfa.listFactors()
      if (factors.error) throw factors.error
      if (!active) return
      const unfinished = factors.data.all.find(f =>
        f.factor_type === 'totp' && f.status === 'unverified' && f.friendly_name === factorName
      )
      setCheck({ token, factors: factors.data.totp, unfinished: unfinished?.id })
    }
    checkSession().catch(() => {
      if (active) setCheck({ token, error: 'Impossible de vérifier le niveau de sécurité de la session.' })
    })
    return () => { active = false }
  }, [token, attempt])

  if (check?.token !== token) return <p className="route-loading" role="status">{t('Vérification de la session…')}</p>
  if (check.verified) return <>{children}</>

  const factors = check.factors ?? []
  const factorId = enrollment?.id ?? factors.find(f => f.id === selected)?.id ?? factors[0]?.id

  async function enroll() {
    setBusy(true)
    setError('')
    try {
      // Reprendre un appairage abandonné uniquement à la demande de cet administrateur.
      if (check?.unfinished) {
        const removed = await supabase.auth.mfa.unenroll({ factorId: check.unfinished })
        if (removed.error) throw removed.error
      }
      const result = await supabase.auth.mfa.enroll({
        factorType: 'totp', friendlyName: factorName, issuer: 'EliteMed',
      })
      if (result.error) throw result.error
      setEnrollment({ id: result.data.id, qr: result.data.totp.qr_code, secret: result.data.totp.secret })
    } catch {
      setError("La configuration a échoué. Réessayez après avoir vérifié votre connexion.")
      setAttempt(n => n + 1)
    } finally {
      setBusy(false)
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault()
    if (!factorId || !/^\d{6}$/.test(code)) return
    setBusy(true)
    setError('')
    try {
      const result = await supabase.auth.mfa.challengeAndVerify({ factorId, code })
      if (result.error) throw result.error
      setCode('')
      setEnrollment(null)
      // AuthProvider reçoit MFA_CHALLENGE_VERIFIED et fournit le nouveau JWT.
    } catch {
      setError('Vérification impossible. Saisissez le code actuel de votre application.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-panel"><div className="auth-card">
        <h1>{t('Vérification administrateur')}</h1>
        {check.error ? <>
          <p className="error-message" role="alert">{check.error}</p>
          <button className="primary-button" onClick={() => setAttempt(n => n + 1)}>{t('Réessayer')}</button>
        </> : factorId ? <form onSubmit={verify}>
          {enrollment && <>
            <p>{t('Scannez ce QR code dans votre application d’authentification.')}</p>
            <img src={enrollment.qr} width="180" height="180" alt={t('QR code de configuration TOTP')} />
            <details><summary>{t('Saisir la clé manuellement')}</summary><code>{enrollment.secret}</code></details>
          </>}
          {factors.length > 1 && <>
            <label htmlFor="admin-factor">{t('Application d’authentification')}</label>
            <select id="admin-factor" value={factorId} onChange={e => setSelected(e.target.value)}>
              {factors.map((f, i) => <option key={f.id} value={f.id}>{f.friendly_name || `Application ${i + 1}`}</option>)}
            </select>
          </>}
          <label htmlFor="admin-code">{t('Code à six chiffres')}</label>
          <input id="admin-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}"
            maxLength={6} required value={code} onChange={e => setCode(e.target.value)} />
          <button className="primary-button" disabled={busy || code.length !== 6}>{t('Vérifier')}</button>
        </form> : <>
          <p className="subtitle">{t('Associez une application d’authentification pour accéder au studio.')}</p>
          <button className="primary-button" onClick={enroll} disabled={busy}>
            {check.unfinished ? t('Remplacer la configuration en attente') : t('Configurer mon application')}
          </button>
        </>}
        {error && <p className="error-message" role="alert">{t(error)}</p>}
        <p className="bottom-text"><Link to="/">{t('Retour à l’accueil')}</Link></p>
      </div></div>
      <div className="auth-blue-panel" />
    </main>
  )
}
