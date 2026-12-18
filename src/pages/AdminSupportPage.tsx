import { useEffect, useMemo, useState } from 'react'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import AdminNav from '../components/admin/AdminNav'
import EmptyState from '../components/ui/EmptyState'
import { useT } from '../i18n/useT'
import { SUPPORT_KINDS, SUPPORT_STATUS, answerSupportRequest, fetchSupportRequests, type SupportRequest, type SupportStatus } from '../lib/support'
import { fetchUsersOverview, type UserOverview } from '../lib/admin'
import { formatDate } from '../lib/enrollments'
import { dbErrorMessage } from '../lib/errors'
import '../styles/home.css'
import '../styles/admin.css'
import '../styles/pages.css'

const TONE = { open: 'tag--warn', answered: 'tag--ok', closed: 'tag--off' } as const

export default function AdminSupportPage() {
  const t = useT()
  const [rows, setRows] = useState<SupportRequest[] | null>(null)
  const [users, setUsers] = useState<Record<string, UserOverview>>({})
  const [filter, setFilter] = useState<SupportStatus | 'all'>('open')
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  useEffect(() => { document.title = t('Support') + ' — EliteMed' }, [t])
  useEffect(() => {
    Promise.all([fetchSupportRequests(), fetchUsersOverview()]).then(([r, u]) => {
      setRows(r.data)
      setUsers(Object.fromEntries(u.data.map((x) => [x.user_id, x])))
    })
  }, [])

  const visible = useMemo(() => (rows ?? []).filter((r) => filter === 'all' || r.status === filter), [rows, filter])

  async function answer(r: SupportRequest, status: 'answered' | 'closed') {
    setBusy(r.id); setError('')
    const { data, error: failure } = await answerSupportRequest(r.id, drafts[r.id] ?? '', status)
    setBusy('')
    if (failure || !data) { setError(dbErrorMessage(failure)); return }
    setRows((all) => (all ?? []).map((x) => (x.id === r.id ? data : x)))
  }

  return (
    <>
      <Navbar />
      <main className="admin pg">
        <div className="container">
          <header className="pg__head"><div><h1>{t('Support')}</h1><p>{t('Questions, problèmes techniques et demandes de remboursement des étudiants.')}</p></div></header>
          <AdminNav />
          <div className="student-dash__tabs" role="tablist" style={{ marginBottom: 16 }}>
            {(['open', 'answered', 'closed', 'all'] as const).map((k) => (
              <button key={k} type="button" role="tab" aria-selected={filter === k} className={'student-dash__tab ' + (filter === k ? 'is-active' : '')} onClick={() => setFilter(k)}>
                {k === 'all' ? t('Toutes') : t(SUPPORT_STATUS[k])}
              </button>
            ))}
          </div>
          {error && <p className="note note--err" role="alert">{t(error)}</p>}
          {rows === null ? <p role="status">{t('Chargement…')}</p> : visible.length === 0 ? (
            <EmptyState sticker="queue" title={t('Tout est traité')} text={t('Aucune demande dans cette liste.')} />
          ) : (
            <ul className="list">
              {visible.map((r) => {
                const who = r.user_id ? users[r.user_id] : undefined
                return (
                  <li key={r.id} className="panel">
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                      <div>
                        <h3>{r.subject}</h3>
                        <small>{t(SUPPORT_KINDS[r.kind])} · {who?.full_name || t('Compte supprimé')} {who?.email ? '· ' + who.email : ''} · {formatDate(r.created_at)}</small>
                      </div>
                      <span className={'tag ' + TONE[r.status]}>{t(SUPPORT_STATUS[r.status])}</span>
                    </div>
                    <p style={{ whiteSpace: 'pre-line' }}>{r.message}</p>
                    {r.admin_reply && <p className="note note--info" style={{ whiteSpace: 'pre-line' }}>{r.admin_reply}</p>}
                    {r.status !== 'closed' && (
                      <>
                        <label className="field"><span>{t('Réponse')}</span>
                          <textarea value={drafts[r.id] ?? ''} onChange={(e) => setDrafts({ ...drafts, [r.id]: e.target.value })} maxLength={4000} style={{ minHeight: 80 }} />
                        </label>
                        <div className="btn-row">
                          <button type="button" className="b b--primary b--sm" disabled={busy === r.id || !(drafts[r.id] ?? '').trim()} onClick={() => answer(r, 'answered')}>{t('Envoyer la réponse')}</button>
                          <button type="button" className="b b--ghost b--sm" disabled={busy === r.id} onClick={() => answer(r, 'closed')}>{t('Clôturer')}</button>
                        </div>
                      </>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </main>
      <Footer />
    </>
  )
}
