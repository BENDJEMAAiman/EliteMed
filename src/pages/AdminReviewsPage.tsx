import { useEffect, useState } from 'react'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import AdminNav from '../components/admin/AdminNav'
import EmptyState from '../components/ui/EmptyState'
import { Stars } from '../components/ui/Stars'
import { useT } from '../i18n/useT'
import { fetchAllReviews, setReviewHidden, type AdminReview } from '../lib/reviews'
import { formatDate } from '../lib/enrollments'
import { dbErrorMessage } from '../lib/errors'
import '../styles/home.css'
import '../styles/admin.css'
import '../styles/pages.css'

export default function AdminReviewsPage() {
  const t = useT()
  const [rows, setRows] = useState<AdminReview[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => { document.title = t('Avis') + ' — EliteMed' }, [t])
  useEffect(() => { fetchAllReviews().then(({ data }) => setRows(data)) }, [])

  async function toggle(r: AdminReview) {
    const { error: failure } = await setReviewHidden(r, !r.hidden_at)
    if (failure) { setError(dbErrorMessage(failure)); return }
    setRows((all) => (all ?? []).map((x) => x === r ? { ...x, hidden_at: r.hidden_at ? null : new Date().toISOString() } : x))
  }

  return (
    <>
      <Navbar />
      <main className="admin pg">
        <div className="container">
          <header className="pg__head"><div><h1>{t('Avis')}</h1><p>{t('Masquez un avis inapproprié : il disparaît de la page publique sans être supprimé.')}</p></div></header>
          <AdminNav />
          {error && <p className="note note--err" role="alert">{t(error)}</p>}
          {rows === null ? <p role="status">{t('Chargement…')}</p> : rows.length === 0 ? (
            <EmptyState sticker="reviews" title={t('Aucun avis pour l’instant')} text={t('Les avis des étudiants apparaîtront ici.')} />
          ) : (
            <ul className="list">
              {rows.map((r) => (
                <li key={r.user_id + r.bundle_id} className="list-row" style={{ opacity: r.hidden_at ? 0.6 : 1 }}>
                  <div className="list-row__main">
                    <strong>{r.bundle?.title ?? '—'}</strong>
                    <Stars value={r.rating} size={14} /> <small>{formatDate(r.created_at)}</small>
                    {r.comment && <p style={{ margin: '6px 0 0' }}>{r.comment}</p>}
                  </div>
                  <div className="list-row__side">
                    {r.hidden_at && <span className="tag tag--off">{t('Masqué')}</span>}
                    <button type="button" className="b b--ghost b--sm" onClick={() => toggle(r)}>{r.hidden_at ? t('Afficher') : t('Masquer')}</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>
      <Footer />
    </>
  )
}
