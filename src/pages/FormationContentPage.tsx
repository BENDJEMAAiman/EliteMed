import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import { ArrowLeft, BadgeCheck, BookOpen } from '../components/ui/Icons'
import { useAuth } from '../hooks/useAuth'
import { fetchContentBundle, fetchCourseResources, getAssetLink, hasCourseAccess, type Material } from '../lib/courses'
import '../styles/home.css'
import './FormationContentPage.css'

interface Content {
  reference: string
  owner: string
  title: string
  allowed: boolean
  items: Material[]
  error: string
}
export default function FormationContentPage() {
  const { courseId } = useParams()
  const { user } = useAuth()
  const owner = user?.id
  const [result, setResult] = useState<Content | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [fileError, setFileError] = useState('')
  useEffect(() => {
    document.title = 'Contenu de la formation — EliteMed'
    if (!courseId || !owner) return
    let active = true
    async function load(reference: string, userId: string) {
      const { data: bundle, error } = await fetchContentBundle(reference)
      const state: Content = { reference, owner: userId, title: bundle?.title ?? '', allowed: false, items: [], error: error?.message ?? '' }
      if (bundle) {
        const permission = await hasCourseAccess(bundle.id)
        state.allowed = permission.allowed
        state.error = permission.error?.message ?? ''
        if (permission.allowed) {
          const materials = await fetchCourseResources(bundle.id)
          state.items = materials.data
          state.error = materials.error?.message ?? ''
        }
      }
      if (active) {
        setResult(state)
        if (state.title) document.title = state.title + ' — Contenu — EliteMed'
      }
    }
    void load(courseId, owner)
    return () => { active = false }
  }, [courseId, owner])
  const current = result?.reference === courseId && result?.owner === owner ? result : null
  async function openAsset(id: string) {
    setBusy(id)
    setFileError('')
    const { url, error } = await getAssetLink(id)
    setBusy(null)
    if (!url || error) { setFileError('Ce fichier ne peut pas être ouvert. Vérifiez votre accès, puis réessayez.'); return }
    window.location.assign(url)
  }
  return <>
    <Navbar />
    <main className="content-page"><div className="container">
      <Link to="/dashboard" className="content-page__back"><ArrowLeft size={16} /> Retour au tableau de bord</Link>
      {!current ? <p role="status">Vérification de votre accès…</p>
        : current.error ? <p role="alert">{current.error}</p>
        : !current.allowed ? <h1>Accès indisponible</h1>
        : <>
          <header className="content-page__head">
            <span className="content-badge content-badge--paid"><BadgeCheck size={14} /> Accès activé</span>
            <h1>{current.title}</h1>
          </header>
          {current.items.length === 0 ? <p>Aucun support publié pour le moment.</p> : (
            <section className="content-panel" aria-label="Supports de la formation">
              {current.items.map(item => (
                <article key={item.id}><h2><BookOpen size={18} /> {item.title}</h2>
                  <p>{item.kind.toUpperCase()} · {item.media_type.toUpperCase()}</p>
                  {item.assets.length === 0 ? <p>Aucun fichier disponible.</p> : item.assets.map((asset, index) => (
                    <button type="button" className="content-page__back" key={asset.id} disabled={busy !== null}
                      onClick={() => openAsset(asset.id)}>
                      {busy === asset.id ? 'Ouverture…' : 'Ouvrir le fichier ' + (index + 1)} · {asset.mime_type}
                    </button>
                  ))}
                </article>
              ))}
            </section>
          )}
          {fileError && <p role="alert">{fileError}</p>}
        </>}
    </div></main>
    <Footer />
  </>
}
