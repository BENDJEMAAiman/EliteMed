import { NavLink } from 'react-router-dom'
import { useT } from '../../i18n/useT'

const LINKS = [
  { to: '/admin', label: 'Studio', end: true },
  { to: '/admin/inscriptions', label: 'Inscriptions' },
  { to: '/admin/catalogue', label: 'Catalogue' },
  { to: '/admin/comptes', label: 'Comptes' },
  { to: '/admin/support', label: 'Support' },
  { to: '/admin/avis', label: 'Avis' },
  { to: '/admin/temoignages', label: 'Témoignages' },
  { to: '/admin/journal', label: 'Journal' },
]

/** Onglets communs à toutes les pages d'administration. */
export default function AdminNav() {
  const t = useT()
  return (
    <nav className="subnav" aria-label={t('Administration')}>
      {LINKS.map((l) => (
        <NavLink key={l.to} to={l.to} end={l.end} className={({ isActive }) => (isActive ? 'is-active' : '')}>
          {t(l.label)}
        </NavLink>
      ))}
    </nav>
  )
}
