import { intlLocale } from '../i18n/locale'
import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import { ArrowLeft, Clock, MessageSquare, Send } from '../components/ui/Icons'
import { PAYMENT_INFO } from '../data/formations'
import { useAuth } from '../hooks/useAuth'
import { STATUS_LABELS, PAYMENT_LABELS, attachProof, canAttach, fetchEnrollmentById,
  formatDate, formatPrice, receiptText, uploadReceipt, type Enrollment } from '../lib/enrollments'
import { RECEIPT_TYPES, validateReceipt } from '../lib/validation'
import '../styles/home.css'
import './PaymentPage.css'
import { useT } from '../i18n/useT'
import Price from '../components/ui/Price'

export default function PaymentPage() {
  const t = useT()
  const { enrollmentId } = useParams()
  const { user } = useAuth()
  const [result, setResult] = useState<{ id: string; owner: string; order: Enrollment | null; error: string } | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState('')
  const owner = user?.id
  const previewUrl = useMemo(() => file && file.type.startsWith('image/') ? URL.createObjectURL(file) : '', [file])
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl) }, [previewUrl])
  async function copy(label: string, value: string) {
    try { await navigator.clipboard.writeText(value); setCopied(label); window.setTimeout(() => setCopied(''), 2000) } catch { /* presse-papiers indisponible */ }
  }
  const copyRow = (label: string, value: string) => (
    <div><span>{t(label)}</span>
      <span className="payment-side__copy"><strong>{value}</strong>
        <button type="button" onClick={() => copy(label, value)} aria-label={t('Copier : {x}', { x: t(label) })}>
          {copied === label ? t('Copié') : t('Copier')}
        </button>
      </span>
    </div>
  )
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
    if (channel === 'upload') {
      const invalid = validateReceipt(file)
      if (invalid) { setError(invalid); return }
    }
    setBusy(true)
    const response = channel === 'upload' && file ? await uploadReceipt(order, owner, file) : await attachProof(order, channel)
    setBusy(false)
    if (response.error) {
      setError('Le reçu n’a pas pu être enregistré. Vérifiez le fichier (JPG, PNG, WEBP ou PDF, 5 Mo max) et le délai de paiement, puis réessayez.')
      return
    }
    setResult({ id: order.id, owner, order: response.data, error: '' })
    setFile(null)
    setMessage('Reçu déclaré. Votre paiement est en cours de vérification.')
  }
  const note = order ? encodeURIComponent('Bonjour EliteMed, voici mon reçu pour la commande ' + order.ref + ' (' + formatPrice(order.price) + ').') : ''
  return (
    <>
      <Navbar />
      <main className="payment-page"><div className="container">
        <Link to="/dashboard" className="payment-page__back"><ArrowLeft size={16} /> {t('Retour au tableau de bord')}</Link>
        <header className="payment-page__head"><h1>{t('Votre commande')}</h1></header>
        {order && <PaymentSteps status={order.status} />}
        {!current ? <p role="status">{t('Chargement de la commande…')}</p> : !order ? (
          <div className="payment-card" role="alert"><h2>{t('Commande introuvable')}</h2><p>{current.error}</p></div>
        ) : (
          <div className="payment-page__grid">
            <section className="payment-card">
              <div className="payment-card__top">
                <span className={'payment-status payment-status--' + order.status}><Clock size={13} /> {t(STATUS_LABELS[order.status])}</span>
                <span className="payment-card__ref">{order.ref}</span>
              </div>
              <h2>{order.course_title}</h2>
              <div className="payment-card__meta">
                {order.items.map(line => <div key={line.id}><span>{line.title}</span><strong><Price value={line.unit_price} /></strong></div>)}
                <div><span>{t('Étudiant')}</span><strong>{order.student_name || user?.email}</strong></div>
                <div><span>{t('Date de demande')}</span><strong>{formatDate(order.created_at)}</strong></div>
                {order.payment_method && <div><span>{t('Mode de paiement')}</span><strong>{t(PAYMENT_LABELS[order.payment_method])}</strong></div>}
                <div><span>{t('Total')}</span><strong className="payment-card__price"><Price value={order.price} /></strong></div>
                {order.status === 'pending' && <div><span>{t('Échéance')}</span><strong>{new Date(order.expires_at).toLocaleString(intlLocale(), { numberingSystem: 'latn' })}</strong></div>}
              </div>
            </section>
            <aside className="payment-side">
              {canAttach(order) ? <>
                <h3>{order.payment_method === 'cash' ? t('Paiement en espèces') : t('Envoyer votre reçu')}</h3>
                {order.payment_method === 'cash'
                  ? <p>{t('Présentez votre référence lors du règlement. L’administration validera le paiement.')}</p>
                  : <div className="payment-side__details">
                      {order.payment_method !== 'ccp' && copyRow('RIP BaridiMob', PAYMENT_INFO.rip)}
                      {order.payment_method !== 'baridimob' && copyRow('Compte CCP', PAYMENT_INFO.ccp)}
                      <div><span>{t('Titulaire')}</span><strong>{PAYMENT_INFO.holder}</strong></div>
                      {copyRow('Montant exact', String(order.price))}
                      {copyRow('Référence à indiquer', order.ref)}
                    </div>}
                <div className="payment-side__upload">
                  <label htmlFor="receipt-file">{t('Téléverser le reçu')}</label>
                  <div className="payment-side__pick">
                    <label className="payment-side__btn">
                      <input type="file" accept="image/*" capture="environment" className="sr-only"
                        onChange={event => setFile(event.target.files?.[0] ?? null)} />
                      {t('Prendre une photo')}
                    </label>
                    <label className="payment-side__btn">
                      <input id="receipt-file" type="file" accept={RECEIPT_TYPES.join(',')} className="sr-only"
                        onChange={event => setFile(event.target.files?.[0] ?? null)} />
                      {t('Choisir un fichier')}
                    </label>
                  </div>
                  {file && (
                    <div className="payment-side__preview">
                      {previewUrl ? <img src={previewUrl} alt={t('Aperçu du reçu')} /> : <span className="payment-side__pdf">PDF</span>}
                      <span>{file.name}</span>
                      <button type="button" className="b b--link" onClick={() => setFile(null)}>{t('Retirer')}</button>
                    </div>
                  )}
                  <button type="button" className="payment-side__btn payment-side__btn--navy" disabled={busy || !file}
                    onClick={() => submit('upload')}>{t('Déposer le reçu')}</button>
                </div>
                <p>{t('Pour un envoi par messagerie, joignez votre reçu et votre référence, puis confirmez l’envoi ici.')}</p>
                <div className="payment-side__actions">
                  <a href={'https://wa.me/' + PAYMENT_INFO.whatsappPhone + '?text=' + note} target="_blank" rel="noreferrer"
                    className="payment-side__btn payment-side__btn--navy"><MessageSquare size={16} /> {t('Ouvrir WhatsApp')}</a>
                  <button type="button" className="payment-side__btn" disabled={busy}
                    onClick={() => submit('whatsapp')}>{t('J’ai envoyé le reçu sur WhatsApp')}</button>
                  <a href={'https://t.me/' + PAYMENT_INFO.telegramHandle + '?text=' + note} target="_blank" rel="noreferrer"
                    className="payment-side__btn payment-side__btn--blue"><Send size={16} /> {t('Ouvrir Telegram')}</a>
                  <button type="button" className="payment-side__btn" disabled={busy}
                    onClick={() => submit('telegram')}>{t('J’ai envoyé le reçu sur Telegram')}</button>
                </div>
              </> : <h3>{t(STATUS_LABELS[order.status])}</h3>}
              {order.proof_channel && <p>{t(receiptText(order.proof_channel))}</p>}
              {order.review_note && <p>{t('Décision')} · {order.review_note}</p>}
              {message && <p className="payment-side__ok" role="status">{t(message)}</p>}
              {error && <p className="payment-side__err" role="alert">{t(error)}</p>}
            </aside>
          </div>
        )}
      </div></main>
      <Footer />
    </>
  )
}

/** Suivi en trois étapes : payer, envoyer le reçu, accès activé. */
function PaymentSteps({ status }: { status: Enrollment['status'] }) {
  const t = useT()
  if (status === 'rejected' || status === 'expired') return null
  const reached = status === 'approved' ? 3 : status === 'submitted' ? 2 : 1
  const steps = ['Payer', 'Envoyer le reçu', 'Accès activé']
  return (
    <ol className="pay-steps" aria-label={t('Étapes du paiement')}>
      {steps.map((label, i) => {
        const n = i + 1
        const state = n < reached || reached === 3 ? 'done' : n === reached ? 'current' : 'todo'
        return (
          <li key={label} className={'pay-steps__step is-' + state} aria-current={state === 'current' ? 'step' : undefined}>
            <span className="pay-steps__dot">{state === 'done' ? '✓' : n}</span>
            <span>{t(label)}</span>
          </li>
        )
      })}
    </ol>
  )
}
