import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import EmptyState from '../components/ui/EmptyState'
import { useAuth } from '../hooks/useAuth'
import { useT } from '../i18n/useT'
import { cart, cartTotal, useCart } from '../lib/cart'
import { createEnrollment, fetchCurrentEntitlements, PAYMENT_LABELS, type PaymentMethod } from '../lib/enrollments'
import { fetchProfile } from '../lib/account'
import { dbErrorMessage } from '../lib/errors'
import '../styles/home.css'
import '../styles/pages.css'
import Price from '../components/ui/Price'

export default function CartPage() {
  const t = useT()
  const lines = useCart()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [method, setMethod] = useState<PaymentMethod>('baridimob')
  const [owned, setOwned] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => { document.title = t('Mon panier') + ' — EliteMed' }, [t])
  useEffect(() => {
    if (!user) return
    fetchCurrentEntitlements(user.id).then(({ data }) => setOwned(data.map((e) => e.bundle_id)))
  }, [user])

  const payable = lines.filter((l) => !owned.includes(l.id))

  async function checkout() {
    if (!user) { navigate('/connexion', { state: { from: '/panier' } }); return }
    setBusy(true); setError('')
    const { profile } = await fetchProfile(user.id)
    const { data, error: failure } = await createEnrollment(payable.map((l) => l.id), method, profile?.full_name ?? '', profile?.phone ?? '')
    setBusy(false)
    if (failure || !data) { setError(dbErrorMessage(failure)); return }
    cart.clear()
    navigate('/paiement/' + data.id, { state: { enrollment: data } })
  }

  return (
    <>
      <Navbar />
      <main className="pg">
        <div className="container">
          <header className="pg__head">
            <div>
              <h1>{t('Mon panier')}</h1>
              <p>{t('Regroupez plusieurs formations et payez-les en une seule fois.')}</p>
            </div>
          </header>
          {lines.length === 0 ? (
            <EmptyState sticker="courses" title={t('Votre panier est vide')}
              text={t('Ajoutez des formations depuis le catalogue pour les payer ensemble.')}
              action={<Link to="/formations" className="b b--primary">{t('Parcourir les formations')}</Link>} />
          ) : (
            <div className="pg__grid">
              <ul className="list">
                {lines.map((l) => (
                  <li key={l.id} className="list-row">
                    <div className="list-row__main">
                      <strong><Link to={`/${l.faculty}/${l.slug}`}>{l.title}</Link></strong>
                      <small>{t('Accès {n} jours', { n: l.accessDays })}</small>
                      {owned.includes(l.id) && <div><span className="tag tag--ok">{t('Déjà dans votre bibliothèque')}</span></div>}
                    </div>
                    <div className="list-row__side">
                      <strong><Price value={l.price} /></strong>
                      <button type="button" className="b b--ghost b--sm" onClick={() => cart.remove(l.id)}>{t('Retirer')}</button>
                    </div>
                  </li>
                ))}
              </ul>
              <aside className="panel">
                <h2>{t('Récapitulatif')}</h2>
                <div className="summary-row"><span>{t('{n} formation(s)', { n: payable.length })}</span><span><Price value={cartTotal(payable)} /></span></div>
                <div className="summary-row summary-row--total"><span>{t('Total')}</span><span><Price value={cartTotal(payable)} /></span></div>
                <label className="field" style={{ marginTop: 14 }}><span>{t('Mode de paiement')}</span>
                  <select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
                    {(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((m) => <option key={m} value={m}>{t(PAYMENT_LABELS[m])}</option>)}
                  </select>
                </label>
                <div className="btn-row">
                  <button type="button" className="b b--primary" style={{ flex: 1 }} disabled={busy || payable.length === 0} onClick={checkout}>
                    {busy ? t('Création de la commande…') : t('Passer la commande')}
                  </button>
                </div>
                {error && <p className="note note--err" role="alert">{t(error)}</p>}
                <p style={{ fontSize: 13, marginTop: 12 }}>{t('Vous enverrez ensuite un seul reçu pour toute la commande.')}</p>
                <button type="button" className="b b--link" onClick={() => cart.clear()}>{t('Vider le panier')}</button>
              </aside>
            </div>
          )}
        </div>
      </main>
      <Footer />
    </>
  )
}
