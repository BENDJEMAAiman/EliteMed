import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import { BadgeCheck, Clock, Receipt } from '../components/ui/Icons'
import { STATUS_LABELS, formatDate, formatPrice, type EnrollmentStatus } from '../lib/enrollments'
import {
  fetchAuditLog,
  fetchProfileNames,
  fetchStudioStats,
  fetchUsersOverview,
  type AuditEntry,
  type StudioStats,
  type UserOverview,
} from '../lib/admin'
import '../styles/home.css'
import '../styles/formations.css'
import '../styles/admin.css'
import './AdminStudioPage.css'

const statusLabel = (s: unknown) =>
  typeof s === 'string' && s in STATUS_LABELS ? STATUS_LABELS[s as EnrollmentStatus] : String(s ?? '')

/** Phrase lisible pour une ligne du journal d'audit. */
function describeAudit(a: AuditEntry): string {
  switch (a.action) {
    case 'orders.insert':
    case 'enrollment.created':
      return `Nouvelle demande ${String(a.new_data?.ref ?? '')}`.trim()
    case 'order.status_changed':
    case 'enrollment.status_changed':
      return `${String(a.new_data?.ref ?? 'Inscription')} : ${statusLabel(a.old_data?.status)} → ${statusLabel(a.new_data?.status)}`
    case 'order.proof_changed':
    case 'enrollment.receipt_attached':
      return 'Reçu de paiement joint'
    default:
      if (a.entity === 'entitlements') return 'Accès étudiant modifié'
      if (a.entity === 'bundles' || a.entity === 'bundle_items' || a.entity === 'courses') return 'Catalogue modifié'
      if (a.entity === 'course_resources') return 'Liens Drive / QCM modifiés'
      return a.action
  }
}

export default function AdminStudioPage() {
  const [stats, setStats] = useState<StudioStats | null>(null)
  const [users, setUsers] = useState<UserOverview[]>([])
  const [audit, setAudit] = useState<AuditEntry[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    document.title = 'Studio — EliteMed'
  }, [])

  useEffect(() => {
    let active = true
    ;(async () => {
      const [s, u, a] = await Promise.all([fetchStudioStats(), fetchUsersOverview(), fetchAuditLog(8)])
      if (!active) return

      const failure = s.error ?? u.error ?? a.error
      setError(failure?.message ?? '')
      setStats(s.data)
      setUsers(u.data)
      setAudit(a.data)

      const authors = await fetchProfileNames(a.data.map((x) => x.actor_id ?? ''))
      if (!active) return
      setNames(authors)
      setLoading(false)
    })()

    return () => {
      active = false
    }
  }, [])

  const topMax = Math.max(1, ...(stats?.top_courses ?? []).map((c) => c.paid))

  return (
    <>
      <Navbar />
      <main className="admin studio">
        <div className="container">
          <header className="admin__head">
            <h1>
              Studio EliteMed <span className="admin__badge">Administration</span>
            </h1>
            <p>Vue d’ensemble de l’activité, accès rapides et suivi des comptes.</p>
          </header>

          {error && (
            <p className="admin__error" role="alert">
              {error}
            </p>
          )}

          {/* Raccourcis */}
          <section className="studio__shortcuts" aria-label="Raccourcis">
            <Link to="/admin/catalogue" className="studio-shortcut">
              <Receipt size={20} />
              <span>
                <strong>Gérer le catalogue</strong>
                <small>Prix, niveaux et visibilité des formations</small>
              </span>
            </Link>
            <Link to="/admin/inscriptions" className="studio-shortcut studio-shortcut--primary">
              <Clock size={20} />
              <span>
                <strong>{stats ? stats.pending : '—'} demande(s) à traiter</strong>
                <small>Ouvrir la file d’inscriptions</small>
              </span>
            </Link>
            <Link to="/admin/inscriptions" className="studio-shortcut">
              <Receipt size={20} />
              <span>
                <strong>{stats ? stats.confirmed : '—'} reçu(s) à vérifier</strong>
                <small>Confirmer les paiements</small>
              </span>
            </Link>
            <Link to="/" className="studio-shortcut">
              <BadgeCheck size={20} />
              <span>
                <strong>Voir le site public</strong>
                <small>Tel que les étudiants le voient</small>
              </span>
            </Link>
          </section>

          {/* Compteurs */}
          <section className="studio__tiles" aria-label="Chiffres clés">
            <div className="studio-tile">
              <span>Chiffre d’affaires</span>
              <strong>{stats ? formatPrice(stats.revenue_total) : '—'}</strong>
              <small>{stats ? `${formatPrice(stats.revenue_30d)} sur 30 jours` : ''}</small>
            </div>
            <div className="studio-tile">
              <span>Inscriptions payées</span>
              <strong>{stats ? stats.paid : '—'}</strong>
              <small>{stats ? `${stats.rejected} rejetée(s)` : ''}</small>
            </div>
            <div className="studio-tile">
              <span>Étudiants inscrits</span>
              <strong>{stats ? stats.students : '—'}</strong>
              <small>{stats ? `+${stats.new_students_7d} cette semaine` : ''}</small>
            </div>
          </section>

          <div className="studio__cols">
            {/* Top formations */}
            <section className="studio-card" aria-label="Formations les plus achetées">
              <h2>Formations les plus achetées</h2>
              {loading ? (
                <p className="studio-empty">Chargement…</p>
              ) : !stats || stats.top_courses.length === 0 ? (
                <p className="studio-empty">Aucune inscription payée pour le moment.</p>
              ) : (
                <ul className="studio-bars">
                  {stats.top_courses.map((c) => (
                    <li key={c.course_title}>
                      <div className="studio-bars__row">
                        <span>{c.course_title}</span>
                        <strong>{c.paid}</strong>
                      </div>
                      <div className="studio-bars__track">
                        <div
                          className="studio-bars__fill"
                          style={{ width: `${(c.paid / topMax) * 100}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Journal d'audit */}
            <section className="studio-card" aria-label="Activité récente">
              <h2>Activité récente</h2>
              {loading ? (
                <p className="studio-empty">Chargement…</p>
              ) : audit.length === 0 ? (
                <p className="studio-empty">Aucune action enregistrée pour le moment.</p>
              ) : (
                <ul className="studio-feed">
                  {audit.map((a) => (
                    <li key={a.id}>
                      <span className="studio-feed__what">{describeAudit(a)}</span>
                      <span className="studio-feed__meta">
                        {a.actor_id ? (names[a.actor_id] ?? 'Utilisateur') : 'Système'} ·{' '}
                        {formatDate(a.created_at)}
                      </span>
                      {a.reason && <span className="studio-feed__reason">Motif : {a.reason}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Étudiants */}
          <section className="studio-card" aria-label="Étudiants">
            <h2>Étudiants</h2>
            {loading ? (
              <p className="studio-empty">Chargement…</p>
            ) : users.length === 0 ? (
              <p className="studio-empty">Aucun compte.</p>
            ) : (
              <ul className="studio-users">
                {users.map((u) => (
                  <li key={u.user_id}>
                    <div className="studio-users__who">
                      <strong>{u.full_name || 'Sans nom'}</strong>
                      <small>{u.email}</small>
                    </div>
                    <div className="studio-users__nums">
                      <span>
                        {u.paid_enrollments}/{u.total_enrollments} payée(s)
                      </span>
                      <span>
                        {u.last_sign_in_at ? `Vu le ${formatDate(u.last_sign_in_at)}` : 'Jamais connecté'}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </main>
      <Footer />
    </>
  )
}
