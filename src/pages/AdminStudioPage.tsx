import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import { ArrowRight, PlusSquare, Receipt } from '../components/ui/Icons'
import { STATUS_LABELS, fetchOrdersToVerify, formatDate, formatPrice, receiptText, type Enrollment, type EnrollmentStatus } from '../lib/enrollments'
import {
  fetchAuditLog,
  fetchProfileNames,
  fetchStudioStats,
  fetchUsersOverview,
  fetchSharingSignals,
  type AuditEntry,
  type SharingSignal,
  type StudioStats,
  type UserOverview,
} from '../lib/admin'
import '../styles/home.css'
import '../styles/formations.css'
import '../styles/admin.css'
import './AdminStudioPage.css'
import '../styles/pages.css'
import AdminNav from '../components/admin/AdminNav'
import InvitesPanel from '../components/admin/InvitesPanel'
import { useT } from '../i18n/useT'
import Price from '../components/ui/Price'

const statusLabel = (s: unknown): string =>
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
  const t = useT()
  const [stats, setStats] = useState<StudioStats | null>(null)
  const [users, setUsers] = useState<UserOverview[]>([])
  const [audit, setAudit] = useState<AuditEntry[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [sharing, setSharing] = useState<SharingSignal[]>([])
  const [loading, setLoading] = useState(true)
  const [toVerify, setToVerify] = useState<{ rows: Enrollment[]; count: number } | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    document.title = t('Studio') + ' — EliteMed'
  }, [t])

  useEffect(() => {
    let active = true
    ;(async () => {
      const [s, u, a, sh, v] = await Promise.all([fetchStudioStats(), fetchUsersOverview(), fetchAuditLog(8), fetchSharingSignals(), fetchOrdersToVerify()])
      if (!active) return
      setToVerify({ rows: v.data, count: v.count })
      // Le signal de partage est facultatif : son échec ne masque pas le reste du studio.
      setSharing(sh.data)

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
              {t('Studio EliteMed')} <span className="admin__badge">{t('Administration')}</span>
            </h1>
            <p>{t('Vue d’ensemble de l’activité, accès rapides et suivi des comptes.')}</p>
          </header>
          <AdminNav />

          {error && (
            <p className="admin__error" role="alert">
              {t('Une erreur est survenue. Réessayez dans un instant.')}
            </p>
          )}

          {/* Les deux actions principales : vérifier les paiements, créer une formation */}
          <section className="studio__priority" aria-label={t('Actions principales')}>
            <div className="priority-card priority-card--pay">
              <div className="priority-card__head">
                <span className="priority-card__icon"><Receipt size={22} /></span>
                <div>
                  <h2>{t('Paiements à vérifier')}</h2>
                  <p>{stats ? t('{n} demande(s) attendent encore un reçu', { n: stats.pending }) : ''}</p>
                </div>
                <strong className="priority-card__count">{toVerify ? toVerify.count : '—'}</strong>
              </div>
              {toVerify && toVerify.rows.length > 0 ? (
                <ul className="priority-list">
                  {toVerify.rows.map((o) => (
                    <li key={o.id}>
                      <span>
                        <strong>{o.student_name?.trim() || t('Compte supprimé')}</strong>
                        <small>{o.course_title}</small>
                      </span>
                      <span className="priority-list__meta">
                        <Price value={o.price} />
                        <small>{t(receiptText(o.proof_channel, o.status))} · {formatDate(o.created_at)}</small>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="priority-card__empty">{toVerify ? t('Aucun paiement à vérifier. Tout est à jour.') : t('Chargement…')}</p>
              )}
              <Link to="/admin/inscriptions" className="priority-card__cta">
                {toVerify && toVerify.count > 0 ? t('Vérifier les paiements') : t('Ouvrir les inscriptions')} <ArrowRight size={16} />
              </Link>
            </div>

            <div className="priority-card priority-card--create">
              <div className="priority-card__head">
                <span className="priority-card__icon"><PlusSquare size={22} /></span>
                <div>
                  <h2>{t('Nouvelle formation')}</h2>
                  <p>{t('Détails, prix, couverture, chapitres et fichiers sur une seule page, créés en un clic.')}</p>
                </div>
              </div>
              <Link to="/admin/contenu/nouveau" className="priority-card__cta priority-card__cta--light">
                {t('Créer une formation')} <ArrowRight size={16} />
              </Link>
              <div className="priority-card__links">
                <Link to="/admin/catalogue">{t('Gérer le catalogue')}</Link>
                <Link to="/">{t('Voir le site public')}</Link>
              </div>
            </div>
          </section>

          {/* Compteurs */}
          <section className="studio__tiles" aria-label={t('Chiffres clés')}>
            <div className="studio-tile">
              <span>{t('Chiffre d’affaires')}</span>
              <strong>{stats ? <Price value={stats.revenue_total} /> : '—'}</strong>
              <small translate="no">{stats ? t('{amount} sur 30 jours', { amount: formatPrice(stats.revenue_30d) }) : ''}</small>
            </div>
            <div className="studio-tile">
              <span>{t('Inscriptions payées')}</span>
              <strong>{stats ? stats.paid : '—'}</strong>
              <small>{stats ? t('{n} rejetée(s)', { n: stats.rejected }) : ''}</small>
            </div>
            <div className="studio-tile">
              <span>{t('Étudiants inscrits')}</span>
              <strong>{stats ? stats.students : '—'}</strong>
              <small>{stats ? t('+{n} cette semaine', { n: stats.new_students_7d }) : ''}</small>
            </div>
          </section>

          <div className="studio__cols">
            {/* Top formations */}
            <section className="studio-card" aria-label={t('Formations les plus achetées')}>
              <h2>{t('Formations les plus achetées')}</h2>
              {loading ? (
                <p className="studio-empty">{t('Chargement…')}</p>
              ) : !stats || stats.top_courses.length === 0 ? (
                <p className="studio-empty">{t('Aucune inscription payée pour le moment.')}</p>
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
            <section className="studio-card" aria-label={t('Activité récente')}>
              <h2>{t('Activité récente')}</h2>
              {loading ? (
                <p className="studio-empty">{t('Chargement…')}</p>
              ) : audit.length === 0 ? (
                <p className="studio-empty">{t('Aucune action enregistrée pour le moment.')}</p>
              ) : (
                <ul className="studio-feed">
                  {audit.map((a) => (
                    <li key={a.id}>
                      <span className="studio-feed__what">{t(describeAudit(a))}</span>
                      <span className="studio-feed__meta">
                        {a.actor_id ? (names[a.actor_id] ?? t('Utilisateur')) : t('Système')} ·{' '}
                        {formatDate(a.created_at)}
                      </span>
                      {a.reason && <span className="studio-feed__reason">{t('Motif')} : {a.reason}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Partage de compte */}
          {sharing.length > 0 && (
            <section className="studio-card" aria-label={t('Comptes possiblement partagés')}>
              <h2>{t('Comptes possiblement partagés (30 jours)')}</h2>
              <p className="studio-empty" style={{ marginBottom: 12 }}>
                {t('Plusieurs sessions actives ou adresses IP. Seules les connexions les plus récentes ouvrent les supports. Contactez l’étudiant ou suspendez le compte depuis l’onglet Comptes.')}
              </p>
              <ul className="studio-users">
                {sharing.map((u) => (
                  <li key={u.user_id}>
                    <div className="studio-users__who">
                      <strong>{u.full_name || t('Sans nom')}</strong>
                      <small>{u.email}</small>
                    </div>
                    <div className="studio-users__nums">
                      <span>{t('{n} session(s) active(s) · {ip} IP', { n: u.live_sessions, ip: u.distinct_ips })}</span>
                      <span>{t('{n} fichier(s) ouvert(s)', { n: u.opens_in_period })}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Étudiants */}
          <section className="studio-card" aria-label={t('Étudiants')}>
            <h2>{t('Étudiants récents')} <Link to="/admin/comptes" style={{ fontSize: 14, fontWeight: 600 }}>{t('Tout voir')}</Link></h2>
            {loading ? (
              <p className="studio-empty">{t('Chargement…')}</p>
            ) : users.length === 0 ? (
              <p className="studio-empty">{t('Aucun compte.')}</p>
            ) : (
              <ul className="studio-users">
                {users.slice(0, 10).map((u) => (
                  <li key={u.user_id}>
                    <div className="studio-users__who">
                      <strong>{u.full_name || t('Sans nom')}</strong>
                      <small>{u.email}</small>
                    </div>
                    <div className="studio-users__nums">
                      <span>
                        {t('{p}/{n} payée(s)', { p: u.paid_enrollments, n: u.total_enrollments })}
                      </span>
                      <span>
                        {u.last_sign_in_at ? t('Vu le {date}', { date: formatDate(u.last_sign_in_at) }) : t('Jamais connecté')}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <InvitesPanel />
        </div>
      </main>
      <Footer />
    </>
  )
}
