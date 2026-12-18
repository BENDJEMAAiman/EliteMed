import { useState, type CSSProperties } from 'react'
import { STATUS_LABELS, PAYMENT_LABELS, formatDate, formatPrice, getReceiptUrl, receiptText,
  type Enrollment, type Entitlement, type ReviewDecision } from '../../lib/enrollments'
import { BadgeCheck, CloseIcon } from '../ui/Icons'
import { useT } from '../../i18n/useT'

interface Props {
  enrollment: Enrollment
  access: Entitlement[]
  index: number
  busy: boolean
  onChange: (id: string, status: ReviewDecision, note: string, duration?: number | null) => void
  onRevoke: (orderId: string, entitlementId: string, reason: string) => void
}
export default function EnrollmentCard({ enrollment: order, access, index, busy, onChange, onRevoke }: Props) {
  const t = useT()
  const [days, setDays] = useState('')
  const canReview = order.status === 'pending' || order.status === 'submitted'
  const canApprove = order.status === 'submitted' || (order.status === 'pending' && order.payment_method === 'cash')
  const name = order.student_name?.trim() || order.user_id || t('Compte supprimé')
  function review(decision: ReviewDecision) {
    const reason = window.prompt(t('Motif de la décision pour {name}', { name }))
    if (!reason?.trim()) return
    onChange(order.id, decision, reason.trim(), decision === 'approved' && days ? Number(days) : null)
  }
  async function viewReceipt() {
    const url = await getReceiptUrl(order)
    if (url) window.location.assign(url)
    else window.alert(t('Impossible d’ouvrir le reçu pour le moment.'))
  }
  return (
    <article className={'request' + (busy ? ' is-busy' : '')} style={{ '--i': index } as CSSProperties}>
      <div className="request__info">
        <div className="request__head">
          <span className={'status status--' + order.status}>{t(STATUS_LABELS[order.status])}</span>
          <span className="request__ref">{order.ref}</span>
          <span className="request__date">· {formatDate(order.created_at)}</span>
        </div>
        <h3>{order.course_title}</h3>
        <p>{name}{order.student_phone && ' · ' + order.student_phone}</p>
        <p>{order.payment_method && t(PAYMENT_LABELS[order.payment_method]) + ' · '}{t(receiptText(order.proof_channel))}</p>
        {order.review_note && <p>{t('Décision')} · {order.review_note}</p>}
      </div>
      <div className="request__side">
        <span className="request__price">{formatPrice(order.price)}</span>
        <div className="request__actions">
          {order.proof_path && <button type="button" className="abtn abtn--outline" onClick={viewReceipt}>{t('Voir le reçu')}</button>}
          {canReview && <button type="button" className="abtn abtn--danger" disabled={busy} onClick={() => review('rejected')}>
            <CloseIcon size={14} /> {t('Rejeter')}
          </button>}
          {canApprove && <>
            <label>{t('Durée dérogatoire (jours)')}
              <input type="number" min={1} step={1} placeholder={t('Durée achetée')} value={days}
                onChange={event => setDays(event.target.value)} />
            </label>
            <button type="button" className="abtn abtn--solid"
              disabled={busy || (days !== '' && (!Number.isInteger(Number(days)) || Number(days) < 1))}
              onClick={() => review('approved')}><BadgeCheck size={15} /> {t('Confirmer le paiement')}</button>
          </>}
          {order.status === 'approved' && order.items.map(line => {
            const right = access.find(e => e.user_id === order.user_id && e.bundle_id === line.bundle_id)
            if (!right) return <span key={line.id}>{t('Accès inactif')} · {line.title}</span>
            return <button type="button" key={line.id} className="abtn abtn--danger" disabled={busy}
              onClick={() => {
                const note = window.prompt(t('Motif de révocation') + ' · ' + line.title)
                if (note?.trim()) onRevoke(order.id, right.id, note.trim())
              }}>{t('Révoquer l’accès')} · {line.title}</button>
          })}
        </div>
      </div>
    </article>
  )
}
