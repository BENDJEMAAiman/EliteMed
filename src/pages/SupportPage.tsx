import { useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import EmptyState from '../components/ui/EmptyState'
import { useAuth } from '../hooks/useAuth'
import { useT } from '../i18n/useT'
import { CONTACT } from '../data/home'
import {
  SUPPORT_KINDS, SUPPORT_STATUS, fetchSupportRequests, submitSupportRequest, type SupportKind, type SupportRequest,
} from '../lib/support'
import { fetchMyEnrollments, formatDate, type Enrollment } from '../lib/enrollments'
import { dbErrorMessage } from '../lib/errors'
import '../styles/home.css'
import '../styles/pages.css'

const STATUS_TONE = { open: 'tag--warn', answered: 'tag--ok', closed: 'tag--off' } as const

export default function SupportPage() {
  const t = useT()
  const { user } = useAuth()
  const [params] = useSearchParams()
  const [requests, setRequests] = useState<SupportRequest[] | null>(null)
  const [orders, setOrders] = useState<Enrollment[]>([])
  const [kind, setKind] = useState<SupportKind>(params.get('type') === 'remboursement' ? 'refund' : 'question')
  const [orderId, setOrderId] = useState(params.get('commande') ?? '')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  useEffect(() => { document.title = t('Aide et support') + ' — EliteMed' }, [t])
  useEffect(() => {
    if (!user) return
    let active = true
    Promise.all([fetchSupportRequests(), fetchMyEnrollments(user.id)]).then(([r, o]) => {
      if (!active) return
      setRequests(r.data); setOrders(o.data)
    })
    return () => { active = false }
  }, [user])

  const eligible = kind === 'refund' ? orders.filter((o) => o.status === 'approved') : orders

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (subject.trim().length < 3 || message.trim().length < 10) {
      setNote({ kind: 'err', text: 'Saisissez un sujet (3 à 150 caractères) et un message (10 à 4000 caractères).' })
      return
    }
    if (kind === 'refund' && !orderId) { setNote({ kind: 'err', text: 'Choisissez la commande concernée.' }); return }
    setBusy(true); setNote(null)
    const { data, error } = await submitSupportRequest(kind, subject, message, orderId || null)
    setBusy(false)
    if (error || !data) { setNote({ kind: 'err', text: dbErrorMessage(error) }); return }
    setRequests((r) => [data, ...(r ?? [])])
    setSubject(''); setMessage('')
    setNote({ kind: 'ok', text: 'Demande envoyée. Nous vous répondons ici, en général sous 48 heures.' })
  }

  return (
    <>
      <Navbar />
      <main className="pg">
        <div className="container">
          <header className="pg__head">
            <div>
              <h1>{t('Aide et support')}</h1>
              <p>{t('Une question, un souci technique ou un remboursement : écrivez-nous ici.')}</p>
            </div>
          </header>
          <div className="pg__grid">
            <div className="pg__stack">
              <form className="panel" onSubmit={submit} noValidate>
                <h2>{t('Nouvelle demande')}</h2>
                <div className="form-grid">
                  <label className="field"><span>{t('Type de demande')}</span>
                    <select value={kind} onChange={(e) => { setKind(e.target.value as SupportKind); setOrderId('') }}>
                      {(Object.keys(SUPPORT_KINDS) as SupportKind[]).map((k) => <option key={k} value={k}>{t(SUPPORT_KINDS[k])}</option>)}
                    </select>
                  </label>
                  <label className="field"><span>{kind === 'refund' ? t('Commande concernée') : t('Commande (facultatif)')}</span>
                    <select value={orderId} onChange={(e) => setOrderId(e.target.value)}>
                      <option value="">{kind === 'refund' ? t('Choisir une commande payée') : t('Aucune')}</option>
                      {eligible.map((o) => <option key={o.id} value={o.id}>{o.ref} · {o.course_title}</option>)}
                    </select>
                  </label>
                  <label className="field full"><span>{t('Sujet')}</span>
                    <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={150} />
                  </label>
                  <label className="field full"><span>{t('Message')}</span>
                    <textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={4000} />
                    <small>{t('{n} / 4000 caractères', { n: message.length })}</small>
                  </label>
                </div>
                {kind === 'refund' && <p className="note note--info">{t('Un remboursement est étudié au cas par cas : expliquez la raison. Votre accès reste actif pendant l’examen de la demande.')}</p>}
                <div className="btn-row"><button className="b b--primary" disabled={busy}>{busy ? t('Envoi…') : t('Envoyer la demande')}</button></div>
                {note && <p className={'note note--' + note.kind} role={note.kind === 'err' ? 'alert' : 'status'}>{t(note.text)}</p>}
              </form>

              <section className="panel" aria-label={t('Mes demandes')}>
                <h2>{t('Mes demandes')}</h2>
                {requests === null ? <p role="status">{t('Chargement…')}</p> : requests.length === 0 ? (
                  <EmptyState compact sticker="queue" title={t('Aucune demande pour le moment')} text={t('Vos échanges avec l’équipe apparaîtront ici.')} />
                ) : (
                  <ul className="list">
                    {requests.map((r) => (
                      <li key={r.id} className="list-row" style={{ alignItems: 'flex-start' }}>
                        <div className="list-row__main">
                          <strong>{r.subject}</strong>
                          <small>{t(SUPPORT_KINDS[r.kind])} · {formatDate(r.created_at)}</small>
                          <p style={{ whiteSpace: 'pre-line', margin: '8px 0 0' }}>{r.message}</p>
                          {r.admin_reply && (
                            <p className="note note--info" style={{ whiteSpace: 'pre-line' }}><strong>{t('Réponse de l’équipe')} :</strong> {r.admin_reply}</p>
                          )}
                        </div>
                        <span className={'tag ' + STATUS_TONE[r.status]}>{t(SUPPORT_STATUS[r.status])}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
            <aside className="panel">
              <h2>{t('Nous contacter autrement')}</h2>
              <p>{t('E-mail')} : <a href={'mailto:' + CONTACT.email}>{CONTACT.email}</a></p>
              <p>{t('Téléphone')} : <a href={'tel:' + CONTACT.phone.replace(/\s/g, '')} dir="ltr">{CONTACT.phone}</a></p>
              <h3 style={{ marginTop: 18 }}>{t('Questions fréquentes')}</h3>
              <p><strong>{t('Quand mon accès est-il activé ?')}</strong><br />{t('Dès que l’équipe a vérifié votre reçu, en général sous 24 heures.')}</p>
              <p><strong>{t('Je ne peux pas ouvrir un fichier.')}</strong><br />{t('Seuls vos deux appareils les plus récents ouvrent les supports. Déconnectez les autres depuis la page du cours.')}</p>
            </aside>
          </div>
        </div>
      </main>
      <Footer />
    </>
  )
}
