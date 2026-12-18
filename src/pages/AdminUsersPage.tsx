import { useEffect, useMemo, useState } from 'react'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import AdminNav from '../components/admin/AdminNav'
import EmptyState from '../components/ui/EmptyState'
import { useT } from '../i18n/useT'
import {
  extendAccess, fetchAdminCourses, fetchUserEntitlements, fetchUsersOverview, grantAccess, setAccountStatus,
  type AdminCourse, type UserEntitlement, type UserOverview,
} from '../lib/admin'
import { revokeAccess, formatDate } from '../lib/enrollments'
import { dbErrorMessage } from '../lib/errors'
import '../styles/home.css'
import '../styles/admin.css'
import '../styles/pages.css'

const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export default function AdminUsersPage() {
  const t = useT()
  const [users, setUsers] = useState<UserOverview[] | null>(null)
  const [courses, setCourses] = useState<AdminCourse[]>([])
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<UserOverview | null>(null)
  const [rights, setRights] = useState<UserEntitlement[]>([])
  const [grantBundle, setGrantBundle] = useState('')
  const [grantDays, setGrantDays] = useState('')
  const [reason, setReason] = useState('')
  const [extendTo, setExtendTo] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [now] = useState(() => Date.now())
  const [note, setNote] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  useEffect(() => { document.title = t('Comptes') + ' — EliteMed' }, [t])
  useEffect(() => {
    Promise.all([fetchUsersOverview(), fetchAdminCourses()]).then(([u, c]) => { setUsers(u.data); setCourses(c.data) })
  }, [])

  const visible = useMemo(() => {
    const q = normalize(query.trim())
    return (users ?? []).filter((u) => !q || normalize([u.full_name, u.email, u.phone].join(' ')).includes(q))
  }, [users, query])

  async function open(u: UserOverview) {
    setSelected(u); setNote(null); setReason(''); setGrantBundle(''); setGrantDays('')
    const { data } = await fetchUserEntitlements(u.user_id)
    setRights(data)
  }

  async function run(action: () => PromiseLike<{ error: { message?: string } | null }>, ok: string) {
    if (!reason.trim()) { setNote({ kind: 'err', text: 'Indiquez un motif : il est enregistré dans le journal.' }); return }
    setBusy(true); setNote(null)
    const { error } = await action()
    setBusy(false)
    if (error) { setNote({ kind: 'err', text: dbErrorMessage(error) }); return }
    setNote({ kind: 'ok', text: ok })
    if (selected) {
      const [{ data }, u] = await Promise.all([fetchUserEntitlements(selected.user_id), fetchUsersOverview()])
      setRights(data); setUsers(u.data)
      setSelected(u.data.find((x) => x.user_id === selected.user_id) ?? selected)
    }
  }

  const rightState = (r: UserEntitlement) => r.revoked_at ? ['tag--err', 'Révoqué']
    : r.expires_at && Date.parse(r.expires_at) <= now ? ['tag--off', 'Expiré'] : ['tag--ok', 'Actif']

  return (
    <>
      <Navbar />
      <main className="admin pg">
        <div className="container">
          <header className="pg__head"><div><h1>{t('Comptes')}</h1><p>{t('Rechercher un étudiant, gérer ses accès ou suspendre son compte.')}</p></div></header>
          <AdminNav />
          <div className="pg__grid pg__grid--split">
            <section className="panel">
              <label className="field"><span>{t('Rechercher')}</span>
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Nom, e-mail ou téléphone')} />
              </label>
              {users === null ? <p role="status">{t('Chargement…')}</p> : visible.length === 0 ? (
                <EmptyState compact sticker="search" title={t('Aucun résultat')} text={t('Essayez un autre nom ou une autre adresse.')} />
              ) : (
                <ul className="list" style={{ marginTop: 14, maxHeight: 640, overflowY: 'auto' }}>
                  {visible.map((u) => (
                    <li key={u.user_id}>
                      <button type="button" className="list-row" style={{ width: '100%', textAlign: 'start', cursor: 'pointer', borderColor: selected?.user_id === u.user_id ? 'var(--blue)' : undefined }} onClick={() => open(u)}>
                        <span className="list-row__main"><strong>{u.full_name || t('Sans nom')}</strong><small>{u.email}</small></span>
                        <span className="list-row__side">
                          {u.role === 'admin' && <span className="tag">{t('Admin')}</span>}
                          {u.status !== 'active' && <span className="tag tag--err">{t('Suspendu')}</span>}
                          <small>{t('{p}/{n} payée(s)', { p: u.paid_enrollments, n: u.total_enrollments })}</small>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="panel">
              {!selected ? <EmptyState compact sticker="search" title={t('Choisissez un compte')} text={t('Ses accès et ses actions apparaîtront ici.')} /> : (
                <>
                  <h2>{selected.full_name || t('Sans nom')}</h2>
                  <p>{selected.email}{selected.phone ? ' · ' + selected.phone : ''}<br />
                    {t('Inscrit le {date}', { date: formatDate(selected.created_at) })} · {selected.last_sign_in_at ? t('Vu le {date}', { date: formatDate(selected.last_sign_in_at) }) : t('Jamais connecté')}</p>
                  <label className="field"><span>{t('Motif (obligatoire, enregistré dans le journal)')}</span>
                    <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
                  </label>

                  <h3 style={{ marginTop: 20 }}>{t('Accès aux formations')}</h3>
                  {rights.length === 0 ? <p>{t('Aucun accès.')}</p> : (
                    <ul className="list">
                      {rights.map((r) => {
                        const [tone, label] = rightState(r)
                        return (
                          <li key={r.id} className="list-row">
                            <div className="list-row__main">
                              <strong>{r.bundle?.title ?? '—'}</strong>
                              <small>{r.expires_at ? t('jusqu’au {date}', { date: formatDate(r.expires_at) }) : t('sans échéance')}</small>
                            </div>
                            <div className="list-row__side">
                              <span className={'tag ' + tone}>{t(label)}</span>
                              {!r.revoked_at && r.expires_at && (
                                <>
                                  <input type="date" aria-label={t('Nouvelle date de fin')} value={extendTo[r.id] ?? ''} onChange={(e) => setExtendTo({ ...extendTo, [r.id]: e.target.value })} style={{ minHeight: 34 }} />
                                  <button type="button" className="b b--ghost b--sm" disabled={busy || !extendTo[r.id]}
                                    onClick={() => run(() => extendAccess(r.id, new Date(extendTo[r.id] + 'T23:59:59').toISOString(), reason.trim()), 'Accès prolongé.')}>{t('Prolonger')}</button>
                                </>
                              )}
                              {!r.revoked_at && (
                                <button type="button" className="b b--ghost b--sm" disabled={busy}
                                  onClick={() => run(() => revokeAccess(r.id, reason.trim()), 'Accès révoqué.')}>{t('Révoquer')}</button>
                              )}
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  )}

                  <h3 style={{ marginTop: 20 }}>{t('Accorder un accès manuel')}</h3>
                  <div className="form-grid">
                    <label className="field"><span>{t('Formation')}</span>
                      <select value={grantBundle} onChange={(e) => setGrantBundle(e.target.value)}>
                        <option value="">{t('Choisir…')}</option>
                        {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                      </select>
                    </label>
                    <label className="field"><span>{t('Durée en jours (vide = durée de la formation)')}</span>
                      <input type="number" min={1} value={grantDays} onChange={(e) => setGrantDays(e.target.value)} />
                    </label>
                  </div>
                  <div className="btn-row">
                    <button type="button" className="b b--primary" disabled={busy || !grantBundle}
                      onClick={() => run(() => grantAccess(selected.user_id, grantBundle, reason.trim(), grantDays ? Number(grantDays) : null), 'Accès accordé.')}>{t('Accorder l’accès')}</button>
                  </div>

                  {selected.role !== 'admin' && (
                    <>
                      <h3 style={{ marginTop: 20 }}>{t('Statut du compte')}</h3>
                      <p>{selected.status === 'active' ? t('Suspendre déconnecte l’étudiant partout et bloque ses accès jusqu’à la réactivation.') : t('Ce compte est suspendu.')}</p>
                      <button type="button" className={'b ' + (selected.status === 'active' ? 'b--danger' : 'b--navy')} disabled={busy}
                        onClick={() => run(() => setAccountStatus(selected.user_id, selected.status === 'active' ? 'suspended' : 'active', reason.trim()),
                          selected.status === 'active' ? 'Compte suspendu.' : 'Compte réactivé.')}>
                        {selected.status === 'active' ? t('Suspendre le compte') : t('Réactiver le compte')}
                      </button>
                    </>
                  )}
                  {note && <p className={'note note--' + note.kind} role={note.kind === 'err' ? 'alert' : 'status'}>{t(note.text)}</p>}
                </>
              )}
            </section>
          </div>
        </div>
      </main>
      <Footer />
    </>
  )
}
