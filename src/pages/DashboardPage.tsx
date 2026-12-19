import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import { GradCap } from '../components/ui/Icons'
import EmptyState from '../components/ui/EmptyState'
import { useT } from '../i18n/useT'
import { useAuth } from '../hooks/useAuth'
import {
  STATUS_LABELS,
  fetchMyEnrollments,
  fetchLibrary,
  canAttach,
  formatDate,
  type Enrollment,
  type EnrollmentStatus,
} from '../lib/enrollments'
import { fetchMyProgress, viewerPath, type CourseProgress } from '../lib/courses'
import '../styles/home.css'
import '../styles/pages.css'
import './DashboardPage.css'
import Price from '../components/ui/Price'

type Filter = 'all' | EnrollmentStatus

const TABS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'Tous' },
  ...Object.entries(STATUS_LABELS).map(([key, label]) => ({ key: key as EnrollmentStatus, label })),
]

export default function DashboardPage() {
  const t = useT()
  const { user } = useAuth()
  const [items, setItems] = useState<Enrollment[]>([])
  const [library, setLibrary] = useState<Awaited<ReturnType<typeof fetchLibrary>>['data']>([])
  const [loading, setLoading] = useState(true)
  const [loadedFor, setLoadedFor] = useState('')
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [progress, setProgress] = useState<CourseProgress[]>([])
  const [now] = useState(() => Date.now())

  useEffect(() => {
    document.title = t('Tableau de bord') + ' — EliteMed'
  }, [t])

  useEffect(() => {
    if (!user) return
    let active = true

    Promise.all([fetchMyEnrollments(user.id), fetchLibrary(user.id), fetchMyProgress()]).then(([orders, rights, study]) => {
      if (!active) return
      setProgress(study.data)
      setError(orders.error?.message ?? rights.error?.message ?? '')
      setItems(orders.data)
      setLibrary(rights.data)
      setLoadedFor(user.id)
      setLoading(false)
    })

    return () => {
      active = false
    }
  }, [user])

  const visible = useMemo(() => {
    if (filter === 'all') return items
    return items.filter((e: Enrollment) => e.status === (filter as EnrollmentStatus))
  }, [items, filter])

  const progressOf = (bundleId: string) => progress.find((p) => p.bundle_id === bundleId)
  const resume = useMemo(() => {
    const last = progress.filter((p) => p.last_opened_at && p.last_asset_id)
      .sort((a, b) => (b.last_opened_at ?? '').localeCompare(a.last_opened_at ?? ''))[0]
    const entry = last && library.find((e) => e.bundle.id === last.bundle_id)
    return last && entry ? { last, entry } : null
  }, [progress, library])
  const daysLeft = (iso: string | null) => iso ? Math.ceil((new Date(iso).getTime() - now) / 86_400_000) : null

  return (
    <>
      <Navbar />
      <main className="student-dash">
        <div className="container">
          <header className="student-dash__head">
            <div>
              <h1>{t('Mes inscriptions')}</h1>
              <p>{t('Consultez vos inscriptions aux formations et leur statut')}</p>
            </div>
            <div className="btn-row" style={{ marginTop: 0 }}>
              <Link to="/profil" className="b b--ghost">{t('Mon profil')}</Link>
              <Link to="/support" className="b b--ghost">{t('Aide et support')}</Link>
              <Link to="/formations" className="student-dash__cta">
                <GradCap size={18} />
                {t('Parcourir les formations')}
              </Link>
            </div>
          </header>

          {loadedFor === user?.id && resume && (
            <section className="resume-card" aria-label={t('Reprendre')}>
              <div>
                <small>{t('Reprendre là où vous vous êtes arrêté')}</small>
                <h2>{resume.last.last_item_title}</h2>
                <p>{resume.entry.bundle.title} · {t('ouvert le {date}', { date: formatDate(resume.last.last_opened_at ?? '') })}</p>
              </div>
              <Link className="b b--primary"
                to={viewerPath(resume.entry.bundle.id, resume.last.last_asset_id ?? '', resume.last.last_mime_type ?? '', resume.last.last_item_title ?? '')}>
                {t('Continuer')}
              </Link>
            </section>
          )}

          {loadedFor === user?.id && library.length > 0 && (
            <section className="student-dash__list" aria-label={t('Mes formations accessibles')}>
              <h2>{t('Ma bibliothèque')}</h2>
              {library.map((e) => {
                const p = progressOf(e.bundle.id)
                const pct = p && p.items_total > 0 ? Math.round((p.items_opened / p.items_total) * 100) : 0
                const left = daysLeft(e.expires_at)
                const ending = left !== null && left <= 14
                return (
                  <article key={e.id} className="student-dash__card library-card">
                    <div className="library-card__info">
                      <h3>{e.bundle.title}</h3>
                      <p className={ending ? 'library-card__expiry is-ending' : 'library-card__expiry'}>
                        {e.expires_at
                          ? ending ? t('Expire dans {n} jours ({date})', { n: Math.max(0, left ?? 0), date: formatDate(e.expires_at) })
                            : t('Accès jusqu’au {date}', { date: formatDate(e.expires_at) })
                          : t('Accès sans échéance')}
                        {ending && <> · <Link to={`/${e.bundle.faculty ?? 'medecine'}/${e.bundle.slug}`}>{t('Renouveler')}</Link></>}
                      </p>
                      {p && p.items_total > 0 && (
                        <div className="library-card__progress">
                          <span className="library-card__track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
                            aria-label={t('Progression')}><span style={{ width: pct + '%' }} /></span>
                          <small>{t('{a} sur {b} supports ouverts', { a: p.items_opened, b: p.items_total })}</small>
                        </div>
                      )}
                    </div>
                    <Link to={'/contenu/' + e.bundle.id} className="student-dash__card-btn student-dash__card-btn--blue">
                      {t('Accéder au contenu')}</Link>
                  </article>
                )
              })}
            </section>
          )}
          <div className="student-dash__toolbar">
            <div className="student-dash__tabs" role="tablist" aria-label={t('Filtrer par statut')}>
              {TABS.map(({ key, label }) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={filter === key}
                  className={`student-dash__tab ${filter === key ? 'is-active' : ''}`}
                  onClick={() => setFilter(key)}
                >
                  {t(label)}
                </button>
              ))}
            </div>
          </div>

          {loadedFor === user?.id && error && <p className="student-dash__error">{t('Une erreur est survenue. Réessayez dans un instant.')}</p>}

          {loading || loadedFor !== user?.id ? (
            <div className="student-dash__list" aria-busy="true">
              <div className="student-dash__card student-dash__card--skeleton" />
              <div className="student-dash__card student-dash__card--skeleton" />
            </div>
          ) : visible.length === 0 ? (
            filter === 'all' ? (
              <EmptyState sticker="courses" title={t('Pas encore de formation')}
                text={t('Choisissez votre première formation dans le catalogue pour commencer.')}
                action={<Link to="/formations" className="b b--primary">{t('Parcourir les formations')}</Link>} />
            ) : (
              <EmptyState compact sticker="orders" title={t('Aucune commande')} text={t('Aucune inscription avec ce statut.')} />
            )
          ) : (
            <div className="student-dash__list">
              {visible.map((e) => (
                <article key={e.id} className="student-dash__card">
                  <div className="student-dash__card-info">
                    <div className="student-dash__card-meta">
                      <span className={`student-dash__status student-dash__status--${e.status}`}>
                        {t(STATUS_LABELS[e.status])}
                      </span>
                      <span className="student-dash__ref">{e.ref}</span>
                      <span className="student-dash__date">· {formatDate(e.created_at)}</span>
                    </div>
                    <h2>
                      {e.course_title}
                    </h2>
                  </div>
                  <div className="student-dash__card-side">
                    <span className="student-dash__price"><Price value={e.price} /></span>
                    {canAttach(e) && (
                      <Link
                        to={`/paiement/${e.id}`}
                        state={{ enrollment: e }}
                        className="student-dash__card-btn student-dash__card-btn--navy"
                      >
                        {t('Finaliser le paiement')}
                      </Link>
                    )}
                    {!canAttach(e) && <Link to={'/paiement/' + e.id} className="student-dash__card-btn student-dash__card-btn--blue">
                      {t('Détails de la commande')}
                    </Link>}
                    {e.status === 'approved' && <Link to={'/recu/' + e.id} className="b b--ghost b--sm">{t('Reçu')}</Link>}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </main>
      <Footer />
    </>
  )
}
