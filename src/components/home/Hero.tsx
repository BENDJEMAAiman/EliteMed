import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FACULTIES, yearName, type FacultyKey } from '../../data/formations'
import { HERO_BADGES } from '../../data/home'
import AlgeriaMap from '../ui/AlgeriaMap'
import { ArrowRight, CheckCircle, GradCap, Users } from '../ui/Icons'
import { useT } from '../../i18n/useT'

const BADGE_ICONS = { check: CheckCircle, cap: GradCap, users: Users }

export default function Hero() {
  const t = useT()
  const navigate = useNavigate()
  const [faculty, setFaculty] = useState<FacultyKey>('medecine')
  const [year, setYear] = useState('')
  const yearCount = FACULTIES[faculty].yearCount
  return (
    <section className="hero">
      <div className="hero__glow" aria-hidden="true" />
      <div className="container hero__inner">
        <div className="hero__content">
          <h1 className="hero__title">
            <span className="hero__line" style={{ animationDelay: '0.1s' }}>
              {t('L\'excellence pédagogique')}
            </span>
            <span className="hero__line" style={{ animationDelay: '0.2s' }}>
              {t('au service de vos')}
            </span>
            <span className="hero__line hero__accent" style={{ animationDelay: '0.3s' }}>
              {t('études de médecine')}
            </span>
          </h1>

          <p className="hero__text">
            {t('Banques de QCM détaillés, cours magistraux enregistrés, fiches de révision modulaires et annales classées par année d\'étude. Conçus par des formateurs majors et validés cliniquement.')}
          </p>

          <ul className="hero__badges">
            {HERO_BADGES.map(({ icon, label }) => {
              const Icon = BADGE_ICONS[icon]
              return (
                <li key={label}>
                  <Icon size={18} /> {t(label)}
                </li>
              )
            })}
          </ul>

          <form className="hero__finder" onSubmit={(e) => { e.preventDefault(); navigate(`/${faculty}${year ? '?annee=' + year : ''}`) }}>
            <label>
              <span>{t('Faculté')}</span>
              <select value={faculty} onChange={(e) => { setFaculty(e.target.value as FacultyKey); setYear('') }}>
                {(Object.keys(FACULTIES) as FacultyKey[]).map((k) => <option key={k} value={k}>{t(FACULTIES[k].name)}</option>)}
              </select>
            </label>
            <label>
              <span>{t('Année')}</span>
              <select value={year} onChange={(e) => setYear(e.target.value)}>
                <option value="">{t('Toutes les années')}</option>
                {Array.from({ length: yearCount }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{t(yearName(n))}</option>)}
              </select>
            </label>
            <button type="submit" className="btn btn--light btn--lg">{t('Voir les cours')} <ArrowRight size={18} /></button>
          </form>
          <Link to="/formations" className="hero__all">{t('Ou parcourir toutes les formations')}</Link>
        </div>

        <div className="hero__visual">
          <AlgeriaMap />
        </div>
      </div>
    </section>
  )
}
