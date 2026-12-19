import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import EmptyState from '../components/ui/EmptyState'
import logo from '../assets/logo.png'
import { useT } from '../i18n/useT'
import { CONTACT } from '../data/home'
import { PAYMENT_LABELS, STATUS_LABELS, fetchEnrollmentById, formatDate, type Enrollment } from '../lib/enrollments'
import '../styles/home.css'
import '../styles/pages.css'
import Price from '../components/ui/Price'

export default function ReceiptPage() {
  const t = useT()
  const { orderId } = useParams()
  const [order, setOrder] = useState<Enrollment | null | undefined>(undefined)

  useEffect(() => { document.title = t('Reçu') + ' — EliteMed' }, [t])
  useEffect(() => {
    if (!orderId) return
    fetchEnrollmentById(orderId).then(({ data }) => setOrder(data))
  }, [orderId])

  return (
    <>
      <Navbar />
      <main className="pg">
        <div className="container">
          <Link to="/dashboard" className="pg__back no-print">← {t('Retour au tableau de bord')}</Link>
          {order === undefined ? <p role="status">{t('Chargement…')}</p>
            : !order || order.status !== 'approved' ? (
              <EmptyState sticker="orders" title={t('Reçu indisponible')}
                text={t('Le reçu est disponible une fois le paiement validé par l’équipe.')} />
            ) : (
              <article className="receipt">
                <div className="receipt__top">
                  <div className="receipt__brand"><img src={logo} alt="" /> EliteMed</div>
                  <div style={{ textAlign: 'end' }}>
                    <strong>{t('Reçu de paiement')}</strong><br />
                    <small dir="ltr">{order.ref}</small>
                  </div>
                </div>
                <div className="summary-row"><span>{t('Étudiant')}</span><span>{order.student_name || '—'}</span></div>
                <div className="summary-row"><span>{t('Date de la commande')}</span><span>{formatDate(order.created_at)}</span></div>
                <div className="summary-row"><span>{t('Mode de paiement')}</span><span>{order.payment_method ? t(PAYMENT_LABELS[order.payment_method]) : '—'}</span></div>
                <div className="summary-row"><span>{t('Statut')}</span><span>{t(STATUS_LABELS[order.status])}</span></div>
                <table className="table" style={{ marginTop: 18 }}>
                  <thead><tr><th>{t('Formation')}</th><th>{t('Accès')}</th><th style={{ textAlign: 'end' }}>{t('Prix')}</th></tr></thead>
                  <tbody>
                    {order.items.map((i) => (
                      <tr key={i.id}><td>{i.title}</td><td>{t('{n} jours', { n: i.access_days })}</td><td style={{ textAlign: 'end' }}><Price value={Number(i.unit_price)} /></td></tr>
                    ))}
                  </tbody>
                </table>
                <div className="summary-row summary-row--total"><span>{t('Total payé')}</span><span><Price value={order.price} /></span></div>
                <p style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 24 }}>
                  EliteMed · {t(CONTACT.address)} · <span dir="ltr">{CONTACT.email}</span>
                </p>
                <div className="btn-row no-print">
                  <button type="button" className="b b--primary" onClick={() => window.print()}>{t('Imprimer ou enregistrer en PDF')}</button>
                  <Link to={'/support?type=remboursement&commande=' + order.id} className="b b--ghost">{t('Demander un remboursement')}</Link>
                </div>
              </article>
            )}
        </div>
      </main>
      <Footer />
    </>
  )
}
