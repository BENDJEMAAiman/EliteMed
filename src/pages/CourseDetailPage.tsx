import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import {
  ArrowLeft,
  BookOpen,
  CheckSquare,
  Clock,
  Lock,
  PlayCircle,
} from '../components/ui/Icons'
import EmptyState from '../components/ui/EmptyState'
import { LEVEL_BADGES } from '../data/formations'
import { useResolvedCourse } from '../hooks/useResolvedCourse'
import { claimFreeBundles, fetchPreviewAssets, hasCourseAccess, viewerPath, type PreviewAsset } from '../lib/courses'
import { formatDate } from '../lib/enrollments'
import { useAuth } from '../hooks/useAuth'
import { KIND_LABELS, MEDIA_LABELS } from '../data/content'
import type { ItemKind, MediaType } from '../lib/admin'
import CourseReviews from '../components/formations/CourseReviews'
import { useT } from '../i18n/useT'
import { cart, useCart } from '../lib/cart'
import '../styles/home.css'
import '../styles/pages.css'
import './CourseDetailPage.css'
import Price from '../components/ui/Price'

export default function CourseDetailPage() {
  const { faculty: facultyKey, courseId } = useParams()
  const { resolved, loading, error } = useResolvedCourse(facultyKey, courseId)
  const t = useT()
  const cartLines = useCart()
  const [previews, setPreviews] = useState<{ bundleId: string; rows: PreviewAsset[] } | null>(null)
  const bundleRef = resolved?.bundleId
  const hasPreview = resolved?.items.some((i) => i.is_preview) ?? false

  useEffect(() => {
    if (!bundleRef || !hasPreview) return
    let active = true
    fetchPreviewAssets(bundleRef).then(({ data }) => { if (active) setPreviews({ bundleId: bundleRef, rows: data }) })
    return () => { active = false }
  }, [bundleRef, hasPreview])

  const previewByItem = useMemo(() => {
    const map = new Map<string, PreviewAsset>()
    if (previews && previews.bundleId === bundleRef) for (const p of previews.rows) if (!map.has(p.item_id)) map.set(p.item_id, p)
    return map
  }, [previews, bundleRef])

  useEffect(() => {
    document.title = resolved
      ? `${resolved.course.title} — EliteMed`
      : t('Formation introuvable') + ' — EliteMed'
  }, [resolved, t])

  if (loading) {
    return <main className="pg"><p role="status" className="container">{t('Chargement de la formation…')}</p></main>
  }

  if (!resolved) {
    return (
      <>
        <Navbar />
        <main className="pg"><div className="container">
          <EmptyState sticker="notFound" title={t('Formation introuvable')}
            text={error ? t('Le catalogue est indisponible pour le moment.') : t('Ce module n’existe pas, est masqué ou a été déplacé.')}
            action={<Link to="/formations" className="b b--primary">{t('Retour aux formations')}</Link>} />
        </div></main>
        <Footer />
      </>
    )
  }

  const { faculty, course, price, accessDays, items, outlineError, bundleId, freeUntil } = resolved
  const freeLabel = freeUntil ? t('Gratuit jusqu’au {date}', { date: formatDate(new Date(Date.parse(freeUntil) - 1).toISOString()) }) : ''
  const inCart = cartLines.some((l) => l.id === bundleId)
  // Le panier est le seul parcours d'achat : chaque bouton d'achat passe par lui.
  const addToCart = () => cart.add({ id: bundleId, slug: course.id, faculty: faculty.key, title: course.title, price, accessDays })

  return (
    <>
      <Navbar />
      <main className="course-detail">
        <div className="container">
          <Link to={`/${faculty.key}`} className="course-detail__back">
            <ArrowLeft size={16} />
            {t('Retour aux formations')}
          </Link>

          <div className="course-detail__grid">
            {/* Colonne principale : description, métriques, acquis et programme */}
            <div className="course-detail__main">
              <div className="course-detail__badges">
                <span className="course-detail__pill">
                  {[course.yearLabel && t(course.yearLabel), t(faculty.name)].filter(Boolean).join(' • ').toUpperCase()}
                </span>
                {course.level && <span className="course-detail__level">{t(LEVEL_BADGES[course.level])}</span>}
              </div>

              <h1>{course.title}</h1>
              {course.text && <p className="course-detail__overview">{course.text}</p>}

              <div className="course-detail__metrics">
                <div className="metric-box">
                  <Clock size={16} />
                  <span>{t('Durée d’accès')}</span>
                  <strong>{t('{n} jours', { n: accessDays })}</strong>
                </div>
                {!outlineError && <div className="metric-box">
                  <BookOpen size={16} />
                  <span>{t('Ressources')}</span>
                  <strong>{items.length}</strong>
                </div>}
              </div>

              {outlineError && <p role="alert">{t('Le programme est temporairement indisponible.')}</p>}
              {items.length > 0 && <section className="detail-card">
                <div className="detail-card__head">
                  <h2>{t('Programme du module')}</h2>
                </div>

                <p className="syllabus-summary">
                  {items.length === 1 ? t('1 support') : t('{n} supports', { n: items.length })}
                  {previewByItem.size > 0 && <> · <span className="syllabus-free">{t('{n} en aperçu gratuit', { n: previewByItem.size })}</span></>}
                </p>
                <ol className="syllabus-list">
                  {items.map((item, index) => {
                    const preview = previewByItem.get(item.id)
                    return (
                      <li key={item.id} className="syllabus-item">
                        <div className="syllabus-item__left">
                          <span className="syllabus-item__num">{index + 1}</span>
                          {item.kind === 'exam' || item.kind === 'qcm' ? <CheckSquare size={18} />
                            : item.media_type === 'video' ? <PlayCircle size={18} /> : <BookOpen size={18} />}
                          <span className="syllabus-item__text">
                            <strong>{item.title}</strong>
                            <small>{t(KIND_LABELS[item.kind as ItemKind] ?? 'Autre')} · {t(MEDIA_LABELS[item.media_type as MediaType] ?? 'Autre')}</small>
                          </span>
                        </div>
                        {preview ? (
                          <Link className="syllabus-item__preview"
                            to={viewerPath(bundleId, preview.asset_id, preview.mime_type, item.title, `/${faculty.key}/${course.id}`)}>
                            {t('Aperçu gratuit')}
                          </Link>
                        ) : <span className="syllabus-item__meta" title={t('Réservé aux inscrits')}><Lock size={14} /><span className="sr-only">{t('Réservé aux inscrits')}</span></span>}
                      </li>
                    )
                  })}
                </ol>
              </section>}
              <CourseReviews bundleId={bundleId} />
            </div>

            {/* Colonne droite : carte tarifaire fixe au scroll */}
            <aside className="course-detail__aside">
              <div className="pricing-card">
                {freeUntil ? <>
                  <span className="pricing-card__badge free-tag">{freeLabel}</span>
                  <div className="pricing-card__price"><s className="pricing-card__was"><Price value={price} /></s> {t('Gratuit')}</div>
                  <p className="pricing-card__period">{t('Accès pendant {n} jours, sans paiement', { n: accessDays })}</p>
                  <FreeAction bundleId={bundleId} />
                </> : <>
                  <span className="pricing-card__badge">{t('Tarif étudiant')}</span>
                  <div className="pricing-card__price"><Price value={price} /></div>
                  <p className="pricing-card__period">
                    {t('Accès pendant {n} jours à compter de la validation du paiement', { n: accessDays })}
                  </p>
                  <CartAction inCart={inCart} count={cartLines.length} onAdd={addToCart} onRemove={() => cart.remove(bundleId)} />
                </>}
              </div>
            </aside>
          </div>
        </div>

        {/* Barre d'achat fixée en bas de l'écran sur téléphone (même action que la carte tarifaire) */}
        <div className="buy-bar" role="region" aria-label={t('Achat')}>
          <div><strong>{freeUntil ? t('Gratuit') : <Price value={price} />}</strong><small>{freeUntil ? freeLabel : t('{n} jours d’accès', { n: accessDays })}</small></div>
          {freeUntil ? <FreeAction bundleId={bundleId} compact /> : inCart
            ? <Link to="/panier" className="b b--primary">{t('Voir le panier ({n})', { n: cartLines.length })}</Link>
            : <button type="button" className="b b--primary" onClick={addToCart}>{t('Ajouter au panier')}</button>}
        </div>

        {/* Bandeau d'appel à l'action en bas de page */}
        <section className="course-detail__banner">
          <div className="container course-detail__banner-inner">
            <h2>{t('Prêt à commencer votre parcours d’apprentissage ?')}</h2>
            <p>
              {t('Rejoignez les étudiants en sciences de la santé qui renforcent leurs connaissances médicales avec nos formations conçues par des experts.')}
            </p>
            <div className="course-detail__banner-actions">
              {freeUntil ? <FreeAction bundleId={bundleId} banner /> : inCart
                ? <Link to="/panier" className="btn btn--light">{t('Voir le panier ({n})', { n: cartLines.length })}</Link>
                : <button type="button" className="btn btn--light" onClick={addToCart}>{t('Ajouter au panier')}</button>}
              <Link to={`/${faculty.key}`} className="btn btn--outline">
                {t('Parcourir d’autres formations')}
              </Link>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  )
}

/** Formation en période gratuite : pas de panier, l'accès est donné au compte connecté. */
function FreeAction({ bundleId, compact, banner }: { bundleId: string; compact?: boolean; banner?: boolean }) {
  const t = useT()
  const { user } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const cls = banner ? 'btn btn--light' : compact ? 'b b--primary' : 'pricing-card__cta'
  if (!user) {
    return <Link to="/connexion" state={{ from: location.pathname }} className={cls}>{t('Se connecter pour l’obtenir gratuitement')}</Link>
  }
  async function open() {
    setBusy(true); setError('')
    cart.remove(bundleId)
    const { error: failure } = await claimFreeBundles()
    const { allowed } = await hasCourseAccess(bundleId)
    setBusy(false)
    if (allowed) navigate('/contenu/' + bundleId)
    else setError(failure ? t('Une erreur est survenue. Réessayez dans un instant.') : t('Cette formation n’est plus disponible gratuitement pour votre compte.'))
  }
  return <>
    <button type="button" className={cls} disabled={busy} onClick={() => void open()}>{busy ? t('Ouverture…') : t('Accéder gratuitement')}</button>
    {error && !compact && <p className="pricing-card__incart" role="alert">{error}</p>}
  </>
}

/** Action d'achat unique : ajouter au panier, puis aller au panier (ou retirer). */
function CartAction({ inCart, count, onAdd, onRemove }: { inCart: boolean; count: number; onAdd: () => void; onRemove: () => void }) {
  const t = useT()
  if (!inCart) {
    return <button type="button" className="pricing-card__cta" onClick={onAdd}>{t('Ajouter au panier')}</button>
  }
  return (
    <>
      <Link to="/panier" className="pricing-card__cta">{t('Voir le panier ({n})', { n: count })}</Link>
      <p className="pricing-card__incart">
        {t('Cette formation est dans votre panier.')}{' '}
        <button type="button" className="b b--link" onClick={onRemove}>{t('Retirer')}</button>
      </p>
    </>
  )
}
