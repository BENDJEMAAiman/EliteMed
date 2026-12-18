import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import { useT } from '../i18n/useT'
import { CONTACT, FEATURES } from '../data/home'
import '../styles/home.css'
import '../styles/pages.css'

const STEPS = [
  ['Choisissez une formation', 'Parcourez le catalogue par faculté et par année, puis ajoutez les modules qui vous intéressent.'],
  ['Payez comme vous préférez', 'BaridiMob, virement CCP ou espèces. Envoyez ensuite votre reçu depuis la plateforme, WhatsApp ou Telegram.'],
  ['Accédez à vos supports', 'Dès que l’équipe a vérifié le reçu, les cours, PDF et vidéos s’ouvrent depuis votre tableau de bord.'],
]

export default function AboutPage() {
  const t = useT()
  useEffect(() => { document.title = t('À propos') + ' — EliteMed' }, [t])
  return (
    <>
      <Navbar />
      <main className="pg">
        <div className="container">
          <header className="pg__head">
            <div>
              <h1>{t('À propos d’EliteMed')}</h1>
              <p>{t('Une plateforme de tutorat créée par des étudiants en sciences de la santé, pour des étudiants en sciences de la santé.')}</p>
            </div>
          </header>
          <div className="pg__grid">
            <article className="panel prose">
              <h2 style={{ marginTop: 0 }}>{t('Notre mission')}</h2>
              <p>{t('EliteMed accompagne les étudiants en médecine, en pharmacie et en médecine dentaire avec des cours structurés, des annales corrigées et des QCM, préparés par des résidents et des majors de promotion.')}</p>
              <h2>{t('Ce que nous proposons')}</h2>
              <ul>{FEATURES.map((f) => <li key={f.title}><strong>{t(f.title)}</strong> : {t(f.text)}</li>)}</ul>
              <h2>{t('Comment ça marche')}</h2>
              <ol>{STEPS.map(([title, text]) => <li key={title}><strong>{t(title)}</strong> : {t(text)}</li>)}</ol>
              <h2>{t('Nos engagements')}</h2>
              <p>{t('Vos supports sont personnels : chaque document est marqué avec votre identifiant de compte. Vos données ne sont utilisées que pour gérer votre inscription, et vous pouvez supprimer votre compte à tout moment depuis votre profil.')}</p>
            </article>
            <aside className="pg__stack">
              <section className="panel">
                <h2>{t('Nous contacter')}</h2>
                <p style={{ lineHeight: 1.9 }}>{t('E-mail')} : <a href={'mailto:' + CONTACT.email}>{CONTACT.email}</a><br />
                  {t('Téléphone')} : <a href={'tel:' + CONTACT.phone.replace(/\s/g, '')} dir="ltr">{CONTACT.phone}</a><br />
                  {t(CONTACT.address)}</p>
                <Link to="/support" className="b b--ghost">{t('Aide et support')}</Link>
              </section>
              <section className="panel">
                <h2>{t('Prêt à commencer ?')}</h2>
                <Link to="/formations" className="b b--primary">{t('Voir les formations')}</Link>
              </section>
            </aside>
          </div>
        </div>
      </main>
      <Footer />
    </>
  )
}
