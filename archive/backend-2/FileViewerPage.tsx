import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft } from '../components/ui/Icons'
import { useAuth } from '../hooks/useAuth'
import { fetchCourseFile, getFileSignedUrl, type CourseFile } from '../lib/files'
import './FileViewerPage.css'

type ViewState = 'loading' | 'ready' | 'denied' | 'error'

/**
 * Lecteur de PDF : le fichier n'est jamais exposé par une URL permanente.
 * Chaque ouverture demande au serveur un lien signé valable 60 secondes, et
 * uniquement si l'inscription est payée et la session active.
 * Un filigrane avec l'e-mail de l'étudiant couvre la page (dissuasion).
 */
export default function FileViewerPage() {
  const { fileId } = useParams()
  const { user } = useAuth()

  const [file, setFile] = useState<CourseFile | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [state, setState] = useState<ViewState>('loading')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    document.title = 'Lecture du document — EliteMed'
  }, [])

  useEffect(() => {
    if (!fileId) return

    let active = true
    ;(async () => {
      const { data: row } = await fetchCourseFile(fileId)
      if (!active) return
      if (!row) {
        setState('denied')
        return
      }

      const { url: signed, error } = await getFileSignedUrl(row.storage_path, 60)
      if (!active) return
      if (error || !signed) {
        setState('error')
        return
      }

      setFile(row)
      setUrl(signed)
      setState('ready')
    })()

    return () => {
      active = false
    }
  }, [fileId, reloadKey])

  const reload = () => {
    setState('loading')
    setReloadKey((k) => k + 1)
  }

  const watermark = user?.email ?? 'EliteMed'

  return (
    <div className="viewer">
      <header className="viewer__bar">
        <Link to={file ? `/contenu/${file.course_id}` : '/dashboard'} className="viewer__back">
          <ArrowLeft size={16} />
          Retour
        </Link>
        <h1>{file?.title ?? 'Document'}</h1>
        <button type="button" className="viewer__reload" onClick={reload}>
          Actualiser
        </button>
      </header>

      <main className="viewer__stage">
        {state === 'loading' && (
          <p className="viewer__msg" role="status" aria-busy="true">
            Ouverture du document…
          </p>
        )}

        {state === 'denied' && (
          <div className="viewer__msg" role="alert">
            <p>Ce document n&apos;est pas accessible avec votre compte.</p>
            <Link to="/dashboard" className="link-arrow">← Voir mes inscriptions</Link>
          </div>
        )}

        {state === 'error' && (
          <div className="viewer__msg" role="alert">
            <p>Impossible d&apos;ouvrir le document pour le moment.</p>
            <button type="button" className="viewer__reload" onClick={reload}>
              Réessayer
            </button>
          </div>
        )}

        {state === 'ready' && url && (
          <>
            <iframe
              title={file?.title ?? 'Document'}
              src={`${url}#toolbar=0&navpanes=0`}
              className="viewer__frame"
            />
            <div className="viewer__watermark" aria-hidden="true">
              {Array.from({ length: 30 }).map((_, i) => (
                <span key={i}>{watermark}</span>
              ))}
            </div>
          </>
        )}
      </main>
    </div>
  )
}
