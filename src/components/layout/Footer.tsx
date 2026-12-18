import { Link } from 'react-router-dom'
import logo from '../../assets/EliteMed_flat 3.svg'
import { CONTACT } from '../../data/home'
import Reveal from '../ui/Reveal'
import { useT } from '../../i18n/useT'
import { Facebook, Instagram, Linkedin, XIcon } from '../ui/Icons'
import './Footer.css'

// Les réseaux se configurent au build (VITE_SOCIAL_*) ; un réseau sans adresse n'est pas affiché.
const env = import.meta.env
const SOCIALS = [
  { label: 'Facebook', icon: Facebook, href: env.VITE_SOCIAL_FACEBOOK },
  { label: 'X', icon: XIcon, href: env.VITE_SOCIAL_X },
  { label: 'LinkedIn', icon: Linkedin, href: env.VITE_SOCIAL_LINKEDIN },
  { label: 'Instagram', icon: Instagram, href: env.VITE_SOCIAL_INSTAGRAM },
].filter((s): s is typeof s & { href: string } => typeof s.href === 'string' && /^https:\/\//.test(s.href))

export default function Footer() {
  const t = useT()
  return (
    <footer className="footer">
      <div className="container">
        <Reveal className="footer__grid">
          <div className="footer__brand">
            <Link to="/" className="footer__logo">
              <img src={logo} alt="" />
              <span>EliteMed</span>
            </Link>
            <p>
              {t("Votre parcours vers l'excellence médicale commence ici. Rejoignez notre communauté d'étudiants en sciences de la santé.")}
            </p>
            {SOCIALS.length > 0 && <div className="footer__socials">
              {SOCIALS.map(({ label, icon: Icon, href }) => (
                <a key={label} href={href} aria-label={label} className="footer__social" target="_blank" rel="noopener noreferrer">
                  <Icon size={20} />
                </a>
              ))}
            </div>}
          </div>

          <div>
            <h3>{t('Liens rapides')}</h3>
            <ul>
              <li><Link to="/formations">{t('Formations')}</Link></li>
              <li><Link to="/a-propos">{t('À propos')}</Link></li>
              <li><Link to="/support">{t('Aide et support')}</Link></li>
              <li><Link to="/connexion">{t('Connexion')}</Link></li>
            </ul>
          </div>

          <div>
            <h3>{t('Formations')}</h3>
            <ul>
              <li><Link to="/medecine">{t('Médecine')}</Link></li>
              <li><Link to="/pharmacie">{t('Pharmacie')}</Link></li>
              <li><Link to="/medecine-dentaire">{t('Médecine Dentaire')}</Link></li>
            </ul>
          </div>

          <div>
            <h3>{t('Contactez-nous')}</h3>
            <ul>
              <li><a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a></li>
              <li><a href={`tel:${CONTACT.phone.replace(/\s/g, '')}`} dir="ltr">{CONTACT.phone}</a></li>
              <li><span>{t(CONTACT.address)}</span></li>
            </ul>
          </div>
        </Reveal>

        <p className="footer__copy">© {new Date().getFullYear()} EliteMed. {t('Tous droits réservés.')}</p>
      </div>
    </footer>
  )
}
