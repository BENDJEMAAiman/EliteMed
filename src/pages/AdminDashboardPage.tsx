import { useEffect, useMemo, useState } from 'react'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import StatCard from '../components/admin/StatCard'
import EnrollmentCard from '../components/admin/EnrollmentCard'
import { BadgeCheck, Clock, Receipt, Search } from '../components/ui/Icons'
import { useEnrollments } from '../hooks/useEnrollments'
import { STATUS_LABELS, type EnrollmentStatus } from '../lib/enrollments'
import '../styles/home.css'
import '../styles/formations.css'
import '../styles/admin.css'
import AdminNav from '../components/admin/AdminNav'
import EmptyState from '../components/ui/EmptyState'
import { useT } from '../i18n/useT'
import { dbErrorMessage } from '../lib/errors'
import '../styles/pages.css'

type Filter = 'all' | EnrollmentStatus

const TABS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'Tous' },
  { key: 'pending', label: STATUS_LABELS.pending },
  { key: 'submitted', label: STATUS_LABELS.submitted },
  { key: 'approved', label: STATUS_LABELS.approved },
  { key: 'rejected', label: STATUS_LABELS.rejected },
  { key: 'expired', label: STATUS_LABELS.expired },
]

const normalize = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export default function AdminDashboardPage() {
  const t = useT()
  const { items, loading, error, busyId, setStatus, access, revoke } = useEnrollments()
  const [filter, setFilter] = useState<Filter>('submitted')
  const [query, setQuery] = useState('')

  useEffect(() => {
    document.title = t('Gestion des inscriptions') + ' — EliteMed'
  }, [t])

  const count = (s: EnrollmentStatus) => items.filter((e) => e.status === s).length

  const visible = useMemo(() => {
    const q = normalize(query.trim())
    return items.filter((e) => {
      if (filter !== 'all' && e.status !== filter) return false
      if (!q) return true
      return normalize(`${e.student_name ?? ''} ${e.ref} ${e.course_title} ${e.student_phone ?? ''}`).includes(q)
    })
  }, [items, filter, query])

  const toggle = (f: Filter) => setFilter((cur) => (cur === f ? 'all' : f))

  return (
    <>
      <Navbar />
      <main className="admin">
        <div className="container">
          <header className="admin__head">
            <h1>
              {t('Gestion des inscriptions')} <span className="admin__badge">{t('Administration')}</span>
            </h1>
            <p>
              {t('Validez ou rejetez les demandes en attente et confirmez le paiement après vérification manuelle du reçu.')}
            </p>
          </header>
          <AdminNav />

          <section className="admin__stats" aria-label={t('Statistiques')}>
            <StatCard
              index={0}
              label={t('EN ATTENTE')}
              value={count('pending')}
              hint={t('Demandes à traiter')}
              tone="yellow"
              icon={<Clock size={20} />}
              active={filter === 'pending'}
              onClick={() => toggle('pending')}
            />
            <StatCard
              index={1}
              label={t('À VÉRIFIER')}
              value={count('submitted')}
              hint={t('Reçu à vérifier')}
              tone="blue"
              icon={<Receipt size={20} />}
              active={filter === 'submitted'}
              onClick={() => toggle('submitted')}
            />
            <StatCard
              index={2}
              label={t('PAYÉES')}
              value={count('approved')}
              hint={t('Accès activés')}
              tone="navy"
              icon={<BadgeCheck size={20} />}
              active={filter === 'approved'}
              onClick={() => toggle('approved')}
            />
          </section>

          <section className="admin__toolbar">
            <div className="admin__tabs" role="tablist" aria-label={t('Filtrer par statut')}>
              {TABS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={filter === tab.key}
                  className={`admin__tab ${filter === tab.key ? 'is-active' : ''}`}
                  onClick={() => setFilter(tab.key)}
                >
                  {t(tab.label)}
                </button>
              ))}
            </div>

            <div className="search admin__search">
              <Search size={15} />
              <input
                type="search"
                value={query}
                placeholder={t('Rechercher étudiant ou réf…')}
                aria-label={t('Rechercher étudiant ou référence')}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </section>

          {error && (
            <p className="admin__error" role="alert">
              {t(dbErrorMessage({ message: error }))}
            </p>
          )}

          <section className="admin__list" aria-live="polite">
            {loading ? (
              Array.from({ length: 3 }).map((_, i) => <div key={i} className="request request--skeleton" />)
            ) : visible.length === 0 ? (
              filter === 'submitted' || filter === 'pending'
                ? <EmptyState sticker="queue" title={t('Tout est traité')} text={t('Aucune demande d’inscription en attente de vérification.')} />
                : <EmptyState compact sticker="search" title={t('Aucun résultat')} text={t('Aucune demande ne correspond à ce filtre.')} />
            ) : (
              visible.map((e, i) => (
                <EnrollmentCard
                  key={e.id}
                  enrollment={e}
                  index={i}
                  busy={busyId === e.id}
                  onChange={setStatus}
                  access={access}
                  onRevoke={revoke}
                />
              ))
            )}
          </section>
        </div>
      </main>
      <Footer />
    </>
  )
}
