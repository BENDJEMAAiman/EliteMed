import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import EmptyState from '../components/ui/EmptyState'
import { useT } from '../i18n/useT'
import '../styles/home.css'
import '../styles/pages.css'

export default function NotFoundPage() {
  const t = useT()
  useEffect(() => { document.title = t('Page introuvable') + ' — EliteMed' }, [t])
  return (
    <>
      <Navbar />
      <main className="pg">
        <div className="container">
          <EmptyState sticker="notFound" title={t('Page introuvable')} text={t('Ce lien n’existe plus ou a été déplacé. Retournez à l’accueil.')}
            action={<><Link to="/" className="b b--primary">{t('Retour à l’accueil')}</Link><Link to="/formations" className="b b--ghost">{t('Voir les formations')}</Link></>} />
        </div>
      </main>
      <Footer />
    </>
  )
}
