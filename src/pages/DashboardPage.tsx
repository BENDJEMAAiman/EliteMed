import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import { GradCap } from '../components/ui/Icons'
import { useAuth } from '../hooks/useAuth'
import {
  STATUS_LABELS,
  fetchMyEnrollments,
  fetchLibrary,
  canAttach,
  formatDate,
  formatPrice,
  type Enrollment,
  type EnrollmentStatus,
} from '../lib/enrollments'
import '../styles/home.css'
import './DashboardPage.css'

type Filter = 'all' | EnrollmentStatus

const TABS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'Tous' },
  ...Object.entries(STATUS_LABELS).map(([key, label]) => ({ key: key as EnrollmentStatus, label })),
]

export default function DashboardPage() {
  const { user } = useAuth()
  const [items, setItems] = useState<Enrollment[]>([])
  const [library, setLibrary] = useState<Awaited<ReturnType<typeof fetchLibrary>>['data']>([])
  const [loading, setLoading] = useState(true)
  const [loadedFor, setLoadedFor] = useState('')
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  useEffect(() => {
    document.title = 'Tableau de bord — EliteMed'
  }, [])

  useEffect(() => {
    if (!user) return
    let active = true

    Promise.all([fetchMyEnrollments(user.id), fetchLibrary(user.id)]).then(([orders, rights]) => {
      if (!active) return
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

  return (
    <>
      <Navbar />
      <main className="student-dash">
        <div className="container">
          <header className="student-dash__head">
            <div>
              <h1>Mes inscriptions</h1>
              <p>Consultez vos inscriptions aux formations et leur statut</p>
            </div>
            <Link to="/medecine" className="student-dash__cta">
              <GradCap size={18} />
              Parcourir les formations
            </Link>
          </header>

          {loadedFor === user?.id && library.length > 0 && (
            <section className="student-dash__list" aria-label="Mes formations accessibles">
              <h2>Ma bibliothèque</h2>
              {library.map(e => <article key={e.id} className="student-dash__card">
                <div><h3>{e.bundle.title}</h3>
                  <p>{e.expires_at ? 'Accès jusqu’au ' + formatDate(e.expires_at) : 'Accès sans échéance'}</p>
                </div>
                <Link to={'/contenu/' + e.bundle.id} className="student-dash__card-btn student-dash__card-btn--blue">
                  Accéder au contenu</Link>
              </article>)}
            </section>
          )}
          <div className="student-dash__toolbar">
            <div className="student-dash__tabs" role="tablist" aria-label="Filtrer par statut">
              {TABS.map(({ key, label }) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={filter === key}
                  className={`student-dash__tab ${filter === key ? 'is-active' : ''}`}
                  onClick={() => setFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {loadedFor === user?.id && error && <p className="student-dash__error">{error}</p>}

          {loading || loadedFor !== user?.id ? (
            <div className="student-dash__list" aria-busy="true">
              <div className="student-dash__card student-dash__card--skeleton" />
              <div className="student-dash__card student-dash__card--skeleton" />
            </div>
          ) : visible.length === 0 ? (
            <section className="student-dash__empty">
              <GradCap size={38} className="student-dash__empty-icon" />
              <h2>Aucune inscription</h2>
              <p>Vous n&apos;êtes inscrit à aucune formation pour le moment</p>
              <Link to="/medecine" className="student-dash__empty-btn">
                Parcourir les formations
              </Link>
            </section>
          ) : (
            <div className="student-dash__list">
              {visible.map((e) => (
                <article key={e.id} className="student-dash__card">
                  <div className="student-dash__card-info">
                    <div className="student-dash__card-meta">
                      <span className={`student-dash__status student-dash__status--${e.status}`}>
                        {STATUS_LABELS[e.status]}
                      </span>
                      <span className="student-dash__ref">{e.ref}</span>
                      <span className="student-dash__date">· {formatDate(e.created_at)}</span>
                    </div>
                    <h2>
                      {e.course_title}
                    </h2>
                  </div>
                  <div className="student-dash__card-side">
                    <span className="student-dash__price">{formatPrice(e.price)}</span>
                    {canAttach(e) && (
                      <Link
                        to={`/paiement/${e.id}`}
                        state={{ enrollment: e }}
                        className="student-dash__card-btn student-dash__card-btn--navy"
                      >
                        Finaliser le paiement
                      </Link>
                    )}
                    {!canAttach(e) && <Link to={'/paiement/' + e.id} className="student-dash__card-btn student-dash__card-btn--blue">
                      Détails de la commande
                    </Link>}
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
