import { useState, type CSSProperties } from 'react'
import { STATUS_LABELS, PAYMENT_LABELS, formatDate, getReceiptUrl, receiptText,
  type Enrollment, type Entitlement, type ReviewDecision } from '../../lib/enrollments'
import { BadgeCheck, CloseIcon } from '../ui/Icons'
import { useT } from '../../i18n/useT'
import ActionDialog from '../ui/ActionDialog'
import Price from '../ui/Price'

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
  const [dialog, setDialog] = useState<null | { kind: 'approve' | 'reject' } | { kind: 'revoke'; entitlementId: string; title: string }>(null)
  const [receiptError, setReceiptError] = useState('')
  const canReview = order.status === 'pending' || order.status === 'submitted'
  const canApprove = order.status === 'submitted' || (order.status === 'pending' && order.payment_method === 'cash')
  const name = order.student_name?.trim() || order.user_id || t('Compte supprimé')
  const accessText = order.items.map((i) => t('{n} jours', { n: i.access_days })).join(' · ')
  async function viewReceipt() {
    setReceiptError('')
    const url = await getReceiptUrl(order)
    if (url) window.location.assign(url)
    else setReceiptError(t('Impossible d’ouvrir le reçu pour le moment.'))
  }
  function close() { setDialog(null) }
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
        <p>{order.payment_method && t(PAYMENT_LABELS[order.payment_method]) + ' · '}{t(receiptText(order.proof_channel, order.status))}</p>
        {receiptError && <p className="request__error" role="alert">{receiptError}</p>}
        {order.review_note && <p>{t('Décision')} · {order.review_note}</p>}
      </div>
      <div className="request__side">
        <span className="request__price"><Price value={order.price} /></span>
        <div className="request__actions">
          {order.proof_path && <button type="button" className="abtn abtn--outline" onClick={viewReceipt}>{t('Voir le reçu')}</button>}
          {canReview && <button type="button" className="abtn abtn--danger" disabled={busy} onClick={() => setDialog({ kind: 'reject' })}>
            <CloseIcon size={14} /> {t('Rejeter')}
          </button>}
          {canApprove && <button type="button" className="abtn abtn--solid" disabled={busy} onClick={() => setDialog({ kind: 'approve' })}>
            <BadgeCheck size={15} /> {t('Confirmer le paiement')}
          </button>}
          {order.status === 'approved' && order.items.map(line => {
            const right = access.find(e => e.user_id === order.user_id && e.bundle_id === line.bundle_id)
            if (!right) return <span key={line.id}>{t('Accès inactif')} · {line.title}</span>
            return <button type="button" key={line.id} className="abtn abtn--danger" disabled={busy}
              onClick={() => setDialog({ kind: 'revoke', entitlementId: right.id, title: line.title })}>{t('Révoquer l’accès')} · {line.title}</button>
          })}
        </div>
      </div>
      <ActionDialog open={dialog?.kind === 'approve'} title={t('Confirmer le paiement')} confirmLabel={t('Confirmer et ouvrir l’accès')}
        reason={{ label: t('Note interne'), required: false, placeholder: t('Paiement vérifié') }}
        onClose={close}
        onConfirm={(note) => { onChange(order.id, 'approved', note || t('Paiement vérifié'), null); close() }}>
        <p>{t('Vérifiez que le montant a bien été reçu avant de confirmer. L’étudiant aura accès tout de suite.')}</p>
        <dl>
          <dt>{t('Étudiant')}</dt><dd>{name}</dd>
          <dt>{t('Formation')}</dt><dd>{order.course_title}</dd>
          <dt>{t('Montant')}</dt><dd><Price value={order.price} /></dd>
          <dt>{t('Accès')}</dt><dd>{accessText}</dd>
          <dt>{t('Reçu')}</dt><dd>{t(receiptText(order.proof_channel, order.status))}</dd>
        </dl>
      </ActionDialog>
      <ActionDialog open={dialog?.kind === 'reject'} tone="danger" title={t('Rejeter la demande de {name}', { name })} confirmLabel={t('Rejeter')}
        reason={{ label: t('Motif (visible par l’étudiant)'), required: true,
          suggestions: [t('Reçu illisible'), t('Montant incorrect'), t('Paiement introuvable'), t('Reçu manquant')] }}
        onClose={close}
        onConfirm={(reason) => { onChange(order.id, 'rejected', reason, null); close() }} />
      <ActionDialog open={dialog?.kind === 'revoke'} tone="danger"
        title={t('Révoquer l’accès') + (dialog?.kind === 'revoke' ? ' · ' + dialog.title : '')} confirmLabel={t('Révoquer l’accès')}
        reason={{ label: t('Motif de révocation'), required: true }}
        onClose={close}
        onConfirm={(reason) => { if (dialog?.kind === 'revoke') onRevoke(order.id, dialog.entitlementId, reason); close() }} />
    </article>
  )
}
