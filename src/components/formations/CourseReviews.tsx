import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import EmptyState from '../ui/EmptyState'
import { StarInput, Stars } from '../ui/Stars'
import { useAuth } from '../../hooks/useAuth'
import { useT } from '../../i18n/useT'
import { hasCourseAccess } from '../../lib/courses'
import { averageRating, deleteMyReview, fetchCourseReviews, fetchMyReview, saveMyReview, type PublicReview } from '../../lib/reviews'
import { formatDate } from '../../lib/enrollments'
import { dbErrorMessage } from '../../lib/errors'
import { intlLocale } from '../../i18n/locale'
import StackedDeck from '../ui/StackedDeck'

/** Avis des étudiants sur une formation ; seuls les étudiants qui y ont accès peuvent en écrire un. */
export default function CourseReviews({ bundleId }: { bundleId: string }) {
  const t = useT()
  const { user, isAdmin } = useAuth()
  const [reviews, setReviews] = useState<PublicReview[] | null>(null)
  const [canReview, setCanReview] = useState(false)
  const [mine, setMine] = useState<{ rating: number; comment: string } | null>(null)
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [editing, setEditing] = useState(false)
  const [note, setNote] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  const [version, setVersion] = useState(0)
  const load = useCallback(() => setVersion((v) => v + 1), [])
  useEffect(() => {
    let active = true
    ;(async () => {
      const { data } = await fetchCourseReviews(bundleId)
      const [access, own] = user
        ? await Promise.all([hasCourseAccess(bundleId), fetchMyReview(bundleId, user.id)])
        : [{ allowed: false }, null]
      if (!active) return
      setReviews(data)
      setCanReview((access.allowed && !isAdmin) || own !== null)
      setMine(own)
      if (own) { setRating(own.rating); setComment(own.comment) }
    })()
    return () => { active = false }
  }, [bundleId, user, isAdmin, version])

  async function submit() {
    if (!user || rating < 1) { setNote({ kind: 'err', text: 'Choisissez une note de 1 à 5 étoiles.' }); return }
    const { error } = await saveMyReview(bundleId, user.id, rating, comment.trim().slice(0, 1000), mine !== null)
    if (error) { setNote({ kind: 'err', text: dbErrorMessage(error) }); return }
    setEditing(false); setOpen(false); setNote({ kind: 'ok', text: 'Merci, votre avis est publié.' })
    load()
  }

  async function remove() {
    if (!user) return
    await deleteMyReview(bundleId, user.id)
    setMine(null); setRating(0); setComment(''); setEditing(false)
    load()
  }

  const average = averageRating(reviews ?? [])
  const [open, setOpen] = useState(false)
  const showForm = canReview && (editing || (!mine && open))

  // Bouton toujours visible en haut de la section ; ce qu'il fait dépend de qui regarde.
  let headAction: ReactNode = null
  if (!user) headAction = <Link to="/connexion" className="b b--primary b--sm">{t('Donner mon avis')}</Link>
  else if (canReview && mine && !editing) headAction = <button type="button" className="b b--ghost b--sm" onClick={() => setEditing(true)}>{t('Modifier mon avis')}</button>
  else if (canReview && !mine && !open) headAction = <button type="button" className="b b--primary b--sm" onClick={() => setOpen(true)}>{t('Donner mon avis')}</button>
  const lockedNote = user && !canReview
    ? (isAdmin ? t('Les administrateurs ne publient pas d’avis : ils les modèrent depuis le studio.') : t('Seuls les étudiants inscrits à cette formation peuvent publier un avis.'))
    : !user ? t('Connectez-vous avec un compte inscrit à cette formation pour publier un avis.') : null

  return (
    <section className="detail-card" aria-label={t('Avis des étudiants')}>
      <div className="detail-card__head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <h2>{t('Avis des étudiants')}</h2>
        {headAction}
      </div>
      {lockedNote && <p className="review-locked" role="note">{lockedNote}</p>}

      {reviews && reviews.length > 0 && <RatingSummary reviews={reviews} average={average} />}

      {showForm && (
        <div className="panel" style={{ background: '#f8faff', marginBottom: 16 }}>
          <h3>{mine ? t('Modifier mon avis') : t('Donner mon avis')}</h3>
          <StarInput value={rating} onChange={setRating} />
          <label className="field" style={{ marginTop: 10 }}><span>{t('Commentaire (facultatif)')}</span>
            <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} style={{ minHeight: 80 }} />
          </label>
          <div className="btn-row">
            <button type="button" className="b b--primary" onClick={submit}>{t('Publier')}</button>
            <button type="button" className="b b--ghost" onClick={() => { setEditing(false); setOpen(false) }}>{t('Annuler')}</button>
          </div>
        </div>
      )}
      {note && <p className={'note note--' + note.kind} role="status">{t(note.text)}</p>}

      {reviews === null ? <p role="status">{t('Chargement…')}</p> : reviews.length === 0 ? (
        <EmptyState compact sticker="reviews" title={t('Aucun avis pour l’instant')}
          text={canReview ? t('Soyez le premier à partager votre expérience avec cette formation.') : t('Les étudiants inscrits pourront partager leur expérience ici.')}
          action={canReview && !mine && !open
            ? <button type="button" className="b b--primary b--sm" onClick={() => setOpen(true)}>{t('Écrire le premier avis')}</button>
            : undefined} />
      ) : (
        <StackedDeck label={t('Avis des étudiants')} items={reviews.map((r, i) => (
          <article key={i} className="review-card">
            <Stars value={r.rating} size={18} />
            {r.comment ? <p className="review-card__text">« {r.comment} »</p> : <p className="review-card__text review-card__text--empty">{t('Note sans commentaire')}</p>}
            <footer>
              <span className="review-card__avatar" aria-hidden="true">{r.author.trim().slice(0, 1).toUpperCase()}</span>
              <span><strong>{r.author}{r.is_mine && ' · ' + t('vous')}</strong><small>{formatDate(r.created_at)}</small></span>
            </footer>
            {r.is_mine && !editing && (
              <div className="review-card__actions">
                <button type="button" className="b b--link" onClick={() => setEditing(true)}>{t('Modifier')}</button>
                <button type="button" className="b b--link" onClick={remove}>{t('Supprimer')}</button>
              </div>
            )}
          </article>
        ))} />
      )}
    </section>
  )
}

/** Résumé des notes : moyenne, nombre d'avis et répartition par nombre d'étoiles. */
function RatingSummary({ reviews, average }: { reviews: PublicReview[]; average: number }) {
  const t = useT()
  const counts = [5, 4, 3, 2, 1].map((n) => ({ n, count: reviews.filter((r) => r.rating === n).length }))
  return (
    <div className="rating-summary">
      <div className="rating-summary__score">
        <strong>{new Intl.NumberFormat(intlLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1, numberingSystem: 'latn' }).format(average)}</strong>
        <Stars value={average} />
        <small>{t('{n} avis', { n: reviews.length })}</small>
      </div>
      <ul className="rating-summary__bars" aria-label={t('Répartition des notes')}>
        {counts.map(({ n, count }) => (
          <li key={n}>
            <span>{t('{n} étoiles', { n })}</span>
            <span className="rating-summary__track"><span style={{ width: `${Math.round((count / reviews.length) * 100)}%` }} /></span>
            <span className="rating-summary__count">{count}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
