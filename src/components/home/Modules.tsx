import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Reveal from '../ui/Reveal'
import EmptyState from '../ui/EmptyState'
import Price from '../ui/Price'
import { ArrowRight, ChevronRight } from '../ui/Icons'
import { useT } from '../../i18n/useT'
import { FACULTIES, type FacultyKey } from '../../data/formations'
import { fetchAllPublishedCourses, isFreeNow, type CatalogCourse } from '../../lib/courses'

const KEYS = Object.keys(FACULTIES) as FacultyKey[]
const facultyOf = (c: CatalogCourse): FacultyKey =>
  (c.faculty && KEYS.includes(c.faculty as FacultyKey) ? c.faculty as FacultyKey : KEYS.find((k) => c.target_faculties.includes(k))) ?? 'medecine'

/** Formations réellement publiées (jusqu'à 6) ; un état vide s'affiche quand il n'y en a aucune. */
export default function Modules() {
  const t = useT()
  const [rows, setRows] = useState<CatalogCourse[] | null>(null)

  useEffect(() => {
    let active = true
    fetchAllPublishedCourses().then(({ data }) => { if (active) setRows(data.slice(0, 6)) })
    return () => { active = false }
  }, [])

  return (
    <section className="modules" id="modules">
      <div className="container">
        <Reveal className="section-head">
          <div>
            <h2 className="section-title">{t('Nos formations')}</h2>
            <p className="section-sub">{t('Des premières sciences fondamentales jusqu\'aux exigences du concours de Résidanat.')}</p>
          </div>
          {rows && rows.length > 0 && (
            <Link to="/formations" className="link-arrow">
              {t('Voir l\'ensemble des programmes')} <ChevronRight size={18} />
            </Link>
          )}
        </Reveal>

        {rows === null ? null : rows.length === 0 ? (
          <EmptyState sticker="courses" title={t('Aucune formation pour l’instant')}
            text={t('Les formations publiées apparaîtront ici.')} />
        ) : (
          <div className="modules__grid">
            {rows.map((c, i) => {
              const f = facultyOf(c)
              return (
                <Reveal key={c.id} delay={(i % 3) * 100} className="module">
                  <span className="pill">{[c.year_label, t(FACULTIES[f].name)].filter(Boolean).join(' · ')}</span>
                  <h3>{c.title}</h3>
                  {c.description && <p>{c.description}</p>}
                  <div className="module__tags">
                    {isFreeNow(c) ? <span className="tag">{t('Gratuit')}</span> : <span className="tag"><Price value={c.price} /></span>}
                    <span className="tag">{t('{n} jours d’accès', { n: c.access_days })}</span>
                  </div>
                  <div className="module__footer">
                    <Link to={`/${f}/${c.slug}`} className="module__link">
                      {t('Voir la formation')} <ArrowRight size={18} />
                    </Link>
                  </div>
                </Reveal>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}
