import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import EmptyState from '../components/ui/EmptyState'
import { useT } from '../i18n/useT'
import { getAssetLink, type AssetDenial } from '../lib/courses'
import { supabase } from '../lib/supabase'
import '../styles/home.css'
import '../styles/pages.css'

/** Lecteur intégré : PDF (filigrané par le serveur), vidéo, audio ou image. */
export default function ViewerPage() {
  const t = useT()
  const { courseId, assetId } = useParams()
  const [params] = useSearchParams()
  const mime = params.get('type') ?? ''
  const title = params.get('titre') ?? ''
  const [state, setState] = useState<{ id: string; url?: string; denial?: AssetDenial } | null>(null)
  const [signedOut, setSignedOut] = useState(false)

  useEffect(() => { document.title = (title || t('Lecture')) + ' — EliteMed' }, [title, t])
  useEffect(() => {
    if (!assetId) return
    let active = true
    getAssetLink(assetId).then((r) => { if (active) setState({ id: assetId, ...r }) })
    return () => { active = false }
  }, [assetId, signedOut])

  const current = state?.id === assetId ? state : null
  const retour = params.get('retour') ?? ''
  // Retour interne uniquement (chemin relatif au site), sinon les supports de la formation.
  const back = /^\/[^/\\]/.test(retour) ? retour : '/contenu/' + (courseId ?? '')
  const backLabel = back.startsWith('/contenu/') ? t('Retour aux supports') : t('Retour à la formation')

  async function signOutOthers() {
    const { error } = await supabase.auth.signOut({ scope: 'others' })
    if (!error) { setState(null); setSignedOut((v) => !v) }
  }

  return (
    <>
      <Navbar />
      <main className="pg" style={{ paddingTop: 24 }}>
        <div className="container">
          <div className="pg__head" style={{ marginBottom: 14 }}>
            <div>
              <Link to={back} className="pg__back" style={{ marginBottom: 6 }}>← {backLabel}</Link>
              {title && <h1 style={{ fontSize: 22 }}>{title}</h1>}
            </div>
            {current?.url && <a className="b b--ghost b--sm" href={current.url} target="_blank" rel="noopener noreferrer">{t('Ouvrir dans un nouvel onglet')}</a>}
          </div>
          {!current ? <div className="viewer"><span className="spinner" role="status" aria-label={t('Chargement')} /></div>
            : current.denial ? (
              <EmptyState sticker="locked"
                title={current.denial === 'session_limit' ? t('Trop d’appareils connectés') : current.denial === 'rate_limited' ? t('Trop de fichiers ouverts') : t('Fichier indisponible')}
                text={current.denial === 'session_limit'
                  ? t('Seules vos deux connexions les plus récentes peuvent ouvrir les supports.')
                  : current.denial === 'rate_limited' ? t('Patientez quelques minutes, puis réessayez.') : t('Vérifiez votre accès à la formation, puis réessayez.')}
                action={current.denial === 'session_limit'
                  ? <button type="button" className="b b--primary" onClick={signOutOthers}>{t('Déconnecter mes autres appareils')}</button>
                  : <Link to={back} className="b b--ghost">{backLabel}</Link>} />
            ) : (
              <div className="viewer">
                {mime.startsWith('video/') ? <video src={current.url} controls controlsList="nodownload" playsInline />
                  : mime.startsWith('audio/') ? <audio src={current.url} controls controlsList="nodownload" />
                  : mime.startsWith('image/') ? <img src={current.url} alt={title} />
                  : <iframe src={current.url} title={title || t('Document')} />}
              </div>
            )}
          <p className="note note--info no-print">{t('Chaque document est marqué avec votre identifiant de compte. Le partage de vos supports est interdit et entraîne la suspension du compte.')}</p>
        </div>
      </main>
    </>
  )
}
