import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import EmptyState from '../components/ui/EmptyState'
import { useT } from '../i18n/useT'
import { redeemInvite } from '../lib/admin'
import '../styles/home.css'
import '../styles/pages.css'

/** Lien d'invitation administrateur : /admin/invitation#<jeton>. */
export default function InvitePage() {
  const t = useT()
  const [params] = useSearchParams()
  const token = (window.location.hash.slice(1) || params.get('jeton') || '').trim()
  const [state, setState] = useState<'idle' | 'busy' | 'ok' | 'err'>('idle')

  useEffect(() => { document.title = t('Invitation administrateur') + ' — EliteMed' }, [t])

  async function accept() {
    setState('busy')
    const { error } = await redeemInvite(token)
    setState(error ? 'err' : 'ok')
  }

  return (
    <>
      <Navbar />
      <main className="pg">
        <div className="container">
          {state === 'ok' ? (
            <EmptyState sticker="queue" title={t('Vous êtes administrateur')}
              text={t('Déconnectez-vous puis reconnectez-vous : le studio vous demandera de configurer la double authentification.')}
              action={<Link to="/admin" className="b b--primary">{t('Ouvrir le studio')}</Link>} />
          ) : !/^[0-9a-f]{64}$/.test(token) || state === 'err' ? (
            <EmptyState sticker="locked" title={t('Invitation invalide ou expirée')} text={t('Demandez un nouveau lien à un administrateur.')} />
          ) : (
            <EmptyState sticker="locked" title={t('Invitation administrateur')}
              text={t('Ce lien donne le rôle administrateur au compte connecté. Il ne fonctionne qu’une fois.')}
              action={<button type="button" className="b b--primary" disabled={state === 'busy'} onClick={accept}>{t('Accepter l’invitation')}</button>} />
          )}
        </div>
      </main>
      <Footer />
    </>
  )
}
