import { useEffect, useState } from 'react'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import AdminNav from '../components/admin/AdminNav'
import EmptyState from '../components/ui/EmptyState'
import { useT } from '../i18n/useT'
import { fetchAuditPage, fetchProfileNames, type AuditEntry } from '../lib/admin'
import { intlLocale } from '../i18n/locale'
import '../styles/home.css'
import '../styles/admin.css'
import '../styles/pages.css'

const SIZE = 50
const ENTITIES: Record<string, string> = {
  '': 'Tout', orders: 'Commandes', entitlements: 'Accès', bundles: 'Formations', bundle_items: 'Supports',
  item_assets: 'Fichiers', profiles: 'Profils', account_status: 'Suspensions', support_requests: 'Support',
  admin_invites: 'Invitations', app_settings: 'Réglages',
}
const ACTIONS: Record<string, string> = {
  insert: 'Création', update: 'Modification', delete: 'Suppression', status_changed: 'Changement de statut',
  proof_changed: 'Reçu joint', answered: 'Réponse', admin_key_used: 'Clé administrateur utilisée',
}
const actionLabel = (action: string) => ACTIONS[action.split('.').pop() ?? ''] ?? action

function summary(a: AuditEntry) {
  const changed = a.old_data && a.new_data
    ? Object.keys(a.new_data).filter((k) => JSON.stringify(a.new_data?.[k]) !== JSON.stringify(a.old_data?.[k]) && k !== 'updated_at')
    : []
  return changed.slice(0, 6).map((k) => `${k}: ${String(a.old_data?.[k] ?? '∅')} → ${String(a.new_data?.[k] ?? '∅')}`).join(' · ')
}

export default function AdminJournalPage() {
  const t = useT()
  const [entity, setEntity] = useState('')
  const [page, setPage] = useState(0)
  const [rows, setRows] = useState<{ key: string; data: AuditEntry[]; count: number } | null>(null)
  const [names, setNames] = useState<Record<string, string>>({})

  useEffect(() => { document.title = t('Journal') + ' — EliteMed' }, [t])
  useEffect(() => {
    let active = true
    fetchAuditPage(page, SIZE, entity).then(async ({ data, count }) => {
      const who = await fetchProfileNames(data.map((a) => a.actor_id ?? ''))
      if (!active) return
      setNames((n) => ({ ...n, ...who }))
      setRows({ key: entity + page, data, count })
    })
    return () => { active = false }
  }, [entity, page])

  const current = rows?.key === entity + page ? rows : null
  const pages = Math.max(1, Math.ceil((current?.count ?? 0) / SIZE))
  const when = (iso: string) => new Date(iso).toLocaleString(intlLocale(), { dateStyle: 'short', timeStyle: 'short', numberingSystem: 'latn' })

  return (
    <>
      <Navbar />
      <main className="admin pg">
        <div className="container">
          <header className="pg__head"><div><h1>{t('Journal')}</h1><p>{t('Toutes les décisions et modifications, avec leur auteur et leur motif.')}</p></div></header>
          <AdminNav />
          <div className="panel">
            <label className="field" style={{ maxWidth: 260 }}><span>{t('Filtrer')}</span>
              <select value={entity} onChange={(e) => { setEntity(e.target.value); setPage(0) }}>
                {Object.entries(ENTITIES).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}
              </select>
            </label>
            {!current ? <p role="status">{t('Chargement…')}</p> : current.data.length === 0 ? (
              <EmptyState compact sticker="queue" title={t('Aucune action enregistrée pour le moment.')} />
            ) : (
              <div className="table-wrap" style={{ marginTop: 14 }}>
                <table className="table">
                  <thead><tr><th>{t('Date')}</th><th>{t('Auteur')}</th><th>{t('Action')}</th><th>{t('Détail')}</th><th>{t('Motif')}</th></tr></thead>
                  <tbody>
                    {current.data.map((a) => (
                      <tr key={a.id}>
                        <td style={{ whiteSpace: 'nowrap' }}>{when(a.created_at)}</td>
                        <td>{a.actor_id ? names[a.actor_id] ?? t('Utilisateur') : t('Système')}</td>
                        <td>{t(actionLabel(a.action))} · {t(ENTITIES[a.entity] ?? a.entity)}</td>
                        <td style={{ fontSize: 12.5, color: 'var(--muted)', maxWidth: 380, overflowWrap: 'anywhere' }}>{summary(a)}</td>
                        <td>{a.reason ?? ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="btn-row">
              <button type="button" className="b b--ghost b--sm" disabled={page === 0} onClick={() => setPage(page - 1)}>{t('Précédent')}</button>
              <span>{t('Page {p} sur {n}', { p: page + 1, n: pages })}</span>
              <button type="button" className="b b--ghost b--sm" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>{t('Suivant')}</button>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </>
  )
}
