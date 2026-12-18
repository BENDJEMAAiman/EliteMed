import { useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { BookOpen } from '../ui/Icons'
import logo from '../../assets/EliteMed_flat 3.svg'
import { useAuth } from '../../hooks/useAuth'
import { useScrolled } from '../../hooks/useScrolled'
import { useLang } from '../../i18n/useT'
import { useCart } from '../../lib/cart'
import {
  Bookmark,
  Clipboard,
  CloseIcon,
  Dashboard,
  LogOut,
  Globe,
  HomeIcon,
  MenuIcon,
  Stethoscope,
  Package,
  User,
} from '../ui/Icons'
import './Navbar.css'

interface NavItem {
  to: string
  label: string
  icon: typeof HomeIcon
  end?: boolean
}

const PUBLIC_LINKS: NavItem[] = [
  { to: '/', label: 'Accueil', icon: HomeIcon, end: true },
  { to: '/medecine', label: 'Médecine', icon: Stethoscope },
  { to: '/pharmacie', label: 'Pharmacie', icon: Clipboard },
  { to: '/medecine-dentaire', label: 'Médecine Dentaire', icon: Bookmark },
]
const dashboardLink = (isAdmin: boolean): NavItem => ({
  to: isAdmin ? '/admin' : '/dashboard',
  label: 'Tableau de bord',
  icon: Dashboard,
})

export default function Navbar() {
  const [open, setOpen] = useState(false)
  const scrolled = useScrolled(8)
  const { user, isAdmin, loading, signOut } = useAuth()
  const { lang, setLang, t } = useLang()
  const cartCount = useCart().length
  const navigate = useNavigate()

  const close = () => setOpen(false)

  async function handleSignOut() {
    close()
    await signOut()
    navigate('/')
  }

  // "Tableau de bord" n'apparaît qu'une fois connecté
  const links = user ? [...PUBLIC_LINKS, dashboardLink(isAdmin)] : PUBLIC_LINKS

  const spaceLink = !user ? '/connexion' : isAdmin ? '/admin' : '/dashboard'
  const tabs: (NavItem & { badge?: number })[] = [
    { to: '/', label: 'Accueil', icon: HomeIcon, end: true },
    { to: '/formations', label: 'Formations', icon: BookOpen },
    { to: '/panier', label: 'Panier', icon: Package, badge: cartCount },
    { to: spaceLink, label: user ? 'Mon espace' : 'Connexion', icon: user ? Dashboard : User },
  ]

  return (
    <>
    <nav className="tabbar" aria-label={t('Navigation rapide')}>
      {tabs.map(({ to, label, icon: Icon, end, badge }) => (
        <NavLink key={label} to={to} end={end} className={({ isActive }) => 'tabbar__item' + (isActive ? ' is-active' : '')}>
          <span className="tabbar__icon"><Icon size={21} />{badge ? <span className="tabbar__badge">{badge}</span> : null}</span>
          <span>{t(label)}</span>
        </NavLink>
      ))}
    </nav>
    <header className={`navbar ${scrolled ? 'navbar--scrolled' : ''}`}>
      <div className="navbar__inner container">
        <Link to="/" className="navbar__brand" onClick={close}>
          <img src={logo} alt="" />
          <span>EliteMed</span>
        </Link>

        <nav className={`navbar__links ${open ? 'is-open' : ''}`} aria-label={t('Navigation principale')}>
          {links.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={close}
              className={({ isActive }) => `navbar__link ${isActive ? 'is-active' : ''}`}
            >
              <Icon size={18} />
              {t(label)}
            </NavLink>
          ))}

          {/* actions visibles dans le menu mobile */}
          <div className="navbar__actions navbar__actions--mobile">
            {renderActions()}
          </div>
        </nav>

        <div className="navbar__actions navbar__actions--desktop">{renderActions()}</div>

        <button
          type="button"
          className="navbar__toggle"
          aria-label={open ? t('Fermer le menu') : t('Ouvrir le menu')}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <CloseIcon size={24} /> : <MenuIcon size={24} />}
        </button>
      </div>
    </header>
    </>
  )

  function renderActions() {
    return (
      <>
        <button type="button" className="navbar__lang" onClick={() => setLang(lang === 'ar' ? 'fr' : 'ar')}
          aria-label={lang === 'ar' ? 'Passer en français' : 'التبديل إلى العربية'} lang={lang === 'ar' ? 'fr' : 'ar'}>
          <Globe size={18} /> {lang === 'ar' ? 'FR' : 'عربي'}
        </button>

        {(cartCount > 0 || (user && !isAdmin)) && (
          <Link to="/panier" className="navbar__icon" onClick={close} aria-label={t('Mon panier') + (cartCount ? ' (' + cartCount + ')' : '')}>
            <Package size={19} />
            {cartCount > 0 && <span className="navbar__count">{cartCount}</span>}
          </Link>
        )}
        {user && (
          <Link to="/profil" className="navbar__icon" onClick={close} aria-label={t('Mon profil')}>
            <User size={19} />
          </Link>
        )}

        {loading ? null : user ? (
          <button type="button" className="btn btn--outline" onClick={handleSignOut}>
            <LogOut size={18} /> {t('Déconnexion')}
          </button>
        ) : (
          <>
            <Link to="/connexion" className="btn btn--outline" onClick={close}>
              {t('Connexion')}
            </Link>
            <Link to="/inscription" className="btn btn--light" onClick={close}>
              {t('Inscription')}
            </Link>
          </>
        )}
      </>
    )
  }
}
