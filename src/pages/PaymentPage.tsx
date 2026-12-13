import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import { ArrowLeft, Clock, MessageSquare, Send } from '../components/ui/Icons'
import { PAYMENT_INFO } from '../data/formations'
import { useAuth } from '../hooks/useAuth'
import { STATUS_LABELS, PAYMENT_LABELS, attachProof, canAttach, fetchEnrollmentById,
  formatDate, formatPrice, receiptText, uploadReceipt, type Enrollment } from '../lib/enrollments'
import '../styles/home.css'
import './PaymentPage.css'

export default function PaymentPage() {
  const { enrollmentId } = useParams()
  const { user } = useAuth()
  const [result, setResult] = useState<{ id: string; owner: string; order: Enrollment | null; error: string } | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const owner = user?.id
  useEffect(() => {
    document.title = 'Paiement — EliteMed'
    if (!enrollmentId || !owner) return
    let active = true
    fetchEnrollmentById(enrollmentId).then(({ data, error: failure }) => {
      if (active) setResult({ id: enrollmentId, owner, order: data?.user_id === owner ? data : null, error: failure?.message ?? '' })
    })
    return () => { active = false }
  }, [enrollmentId, owner])
  const current = result?.id === enrollmentId && result?.owner === owner ? result : null
  const order = current?.order
  async function submit(channel: 'upload' | 'whatsapp' | 'telegram') {
    if (!order || !owner || busy) return
    setMessage('')
    setError('')
    if (channel === 'upload' && (!file || file.size > 5 * 1024 * 1024)) {
      setError('Sélectionnez un fichier de 5 Mo maximum.')
      return
    }
    setBusy(true)
    const response = channel === 'upload' && file ? await uploadReceipt(order, owner, file) : await attachProof(order, channel)
    setBusy(false)
    if (response.error) { setError(response.error.message); return }
    setResult({ id: order.id, owner, order: response.data, error: '' })
    setFile(null)
    setMessage('Reçu déclaré. Votre paiement est en cours de vérification.')
  }
  const note = order ? encodeURIComponent('Bonjour EliteMed, voici mon reçu pour la commande ' + order.ref + ' (' + formatPrice(order.price) + ').') : ''
  return (
    <>
      <Navbar />
      <main className="payment-page"><div className="container">
        <Link to="/dashboard" className="payment-page__back"><ArrowLeft size={16} /> Retour au tableau de bord</Link>
        <header className="payment-page__head"><h1>Votre commande</h1></header>
        {!current ? <p role="status">Chargement de la commande…</p> : !order ? (
          <div className="payment-card" role="alert"><h2>Commande introuvable</h2><p>{current.error}</p></div>
        ) : (
          <div className="payment-page__grid">
            <section className="payment-card">
              <div className="payment-card__top">
                <span className={'payment-status payment-status--' + order.status}><Clock size={13} /> {STATUS_LABELS[order.status]}</span>
                <span className="payment-card__ref">{order.ref}</span>
              </div>
              <h2>{order.course_title}</h2>
              <div className="payment-card__meta">
                {order.items.map(line => <div key={line.id}><span>{line.title}</span><strong>{formatPrice(line.unit_price)}</strong></div>)}
                <div><span>Étudiant</span><strong>{order.student_name || user?.email}</strong></div>
                <div><span>Date de demande</span><strong>{formatDate(order.created_at)}</strong></div>
                {order.payment_method && <div><span>Mode de paiement</span><strong>{PAYMENT_LABELS[order.payment_method]}</strong></div>}
                <div><span>Total</span><strong className="payment-card__price">{formatPrice(order.price)}</strong></div>
                {order.status === 'pending' && <div><span>Échéance</span><strong>{new Date(order.expires_at).toLocaleString('fr-FR')}</strong></div>}
              </div>
            </section>
            <aside className="payment-side">
              {canAttach(order) ? <>
                <h3>{order.payment_method === 'cash' ? 'Paiement en espèces' : 'Envoyer votre reçu'}</h3>
                {order.payment_method === 'cash'
                  ? <p>Présentez votre référence lors du règlement. L’administration validera le paiement.</p>
                  : <div className="payment-side__details">
                      {order.payment_method !== 'ccp' && <div><span>RIP BaridiMob</span><strong>{PAYMENT_INFO.rip}</strong></div>}
                      {order.payment_method !== 'baridimob' && <div><span>Compte CCP</span><strong>{PAYMENT_INFO.ccp}</strong></div>}
                      <div><span>Titulaire</span><strong>{PAYMENT_INFO.holder}</strong></div>
                    </div>}
                <div className="payment-side__upload">
                  <label htmlFor="receipt-file">Téléverser le reçu</label>
                  <input id="receipt-file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf"
                    onChange={event => setFile(event.target.files?.[0] ?? null)} />
                  <button type="button" className="payment-side__btn payment-side__btn--navy" disabled={busy || !file}
                    onClick={() => submit('upload')}>Déposer le reçu</button>
                </div>
                <p>Pour un envoi par messagerie, joignez votre reçu et votre référence, puis confirmez l’envoi ici.</p>
                <div className="payment-side__actions">
                  <a href={'https://wa.me/' + PAYMENT_INFO.whatsappPhone + '?text=' + note} target="_blank" rel="noreferrer"
                    className="payment-side__btn payment-side__btn--navy"><MessageSquare size={16} /> Ouvrir WhatsApp</a>
                  <button type="button" className="payment-side__btn" disabled={busy}
                    onClick={() => submit('whatsapp')}>J’ai envoyé le reçu sur WhatsApp</button>
                  <a href={'https://t.me/' + PAYMENT_INFO.telegramHandle + '?text=' + note} target="_blank" rel="noreferrer"
                    className="payment-side__btn payment-side__btn--blue"><Send size={16} /> Ouvrir Telegram</a>
                  <button type="button" className="payment-side__btn" disabled={busy}
                    onClick={() => submit('telegram')}>J’ai envoyé le reçu sur Telegram</button>
                </div>
              </> : <h3>{STATUS_LABELS[order.status]}</h3>}
              {order.proof_channel && <p>{receiptText(order.proof_channel)}</p>}
              {order.review_note && <p>Décision · {order.review_note}</p>}
              {message && <p className="payment-side__ok" role="status">{message}</p>}
              {error && <p className="payment-side__err" role="alert">{error}</p>}
            </aside>
          </div>
        )}
      </div></main>
      <Footer />
    </>
  )
}
