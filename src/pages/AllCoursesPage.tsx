import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import EmptyState from '../components/ui/EmptyState'
import { Search } from '../components/ui/Icons'
import { useT } from '../i18n/useT'
import { FACULTIES, type FacultyKey } from '../data/formations'
import { fetchAllPublishedCourses, isFreeNow, type CatalogCourse } from '../lib/courses'
import { formatDate } from '../lib/enrollments'
import { coverUrl } from '../lib/admin'
import '../styles/home.css'
import '../styles/pages.css'
import './AllCoursesPage.css'
import Price from '../components/ui/Price'

const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const KEYS = Object.keys(FACULTIES) as FacultyKey[]

/** Toutes les formations publiées, toutes facultés confondues. */
export default function AllCoursesPage() {
  const t = useT()
  const [rows, setRows] = useState<CatalogCourse[] | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [faculty, setFaculty] = useState<FacultyKey | 'all'>('all')
  const [sort, setSort] = useState<'title' | 'price-asc' | 'price-desc'>('title')

  useEffect(() => { document.title = t('Formations') + ' — EliteMed' }, [t])
  useEffect(() => {
    fetchAllPublishedCourses().then(({ data, error: failure }) => {
      setRows(data); setError(failure ? 'Catalogue indisponible pour le moment.' : '')
    })
  }, [])

  const facultyOf = (c: CatalogCourse): FacultyKey =>
    (c.faculty && KEYS.includes(c.faculty) ? c.faculty : KEYS.find((k) => c.target_faculties.includes(k))) ?? 'medecine'

  const visible = useMemo(() => {
    const q = normalize(query.trim())
    const list = (rows ?? []).filter((c) =>
      (faculty === 'all' || c.faculty === faculty || c.target_faculties.includes(faculty))
      && (!q || normalize([c.title, c.description, c.year_label ?? '', c.faculty_name ?? ''].join(' ')).includes(q)))
    return [...list].sort((a, b) => sort === 'title' ? a.title.localeCompare(b.title) : sort === 'price-asc' ? a.price - b.price : b.price - a.price)
  }, [rows, query, faculty, sort])

  return (
    <>
      <Navbar />
      <main className="pg">
        <div className="container">
          <header className="pg__head">
            <div><h1>{t('Toutes les formations')}</h1><p>{t('Médecine, pharmacie et médecine dentaire, de la 1ère année au résidanat.')}</p></div>
          </header>
          <div className="all-courses__bar">
            <div className="search" style={{ flex: '1 1 260px' }}>
              <Search size={16} />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
                placeholder={t('Rechercher un module ou un cours…')} aria-label={t('Rechercher un module ou un cours…')} />
            </div>
            <div className="student-dash__tabs" role="tablist" aria-label={t('Faculté')}>
              {(['all', ...KEYS] as const).map((k) => (
                <button key={k} type="button" role="tab" aria-selected={faculty === k} className={'student-dash__tab ' + (faculty === k ? 'is-active' : '')} onClick={() => setFaculty(k)}>
                  {k === 'all' ? t('Toutes') : t(FACULTIES[k].name)}
                </button>
              ))}
            </div>
            <label className="field" style={{ width: 200 }}><span className="sr-only">{t('Trier')}</span>
              <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
                <option value="title">{t('Trier par titre')}</option>
                <option value="price-asc">{t('Prix croissant')}</option>
                <option value="price-desc">{t('Prix décroissant')}</option>
              </select>
            </label>
          </div>
          {rows === null ? <p role="status">{t('Chargement du catalogue…')}</p>
            : error ? <p className="note note--err" role="alert">{t(error)}</p>
            : visible.length === 0 ? (
              <EmptyState sticker="search" title={t('Aucun résultat')} text={t('Essayez une autre faculté, une autre année ou un autre mot-clé.')}
                action={<button type="button" className="b b--ghost" onClick={() => { setQuery(''); setFaculty('all') }}>{t('Effacer les filtres')}</button>} />
            ) : (
              <div className="all-courses__grid">
                {visible.map((c) => {
                  const f = facultyOf(c)
                  const cover = coverUrl(c.cover_path ?? null)
                  return (
                    <Link key={c.id} to={`/${f}/${c.slug}`} className="all-course">
                      <div className="all-course__cover" style={cover ? { backgroundImage: `url(${cover})` } : undefined}>
                        {!cover && <span>{t(FACULTIES[f].name)}</span>}
                      </div>
                      <div className="all-course__body">
                        <small>{[c.year_label, t(FACULTIES[f].name)].filter(Boolean).join(' · ')}</small>
                        <h2>{c.title}</h2>
                        {c.description && <p>{c.description}</p>}
                        <div className="all-course__foot">
                          {isFreeNow(c)
                            ? <strong className="free-tag">{t('Gratuit jusqu’au {date}', { date: formatDate(new Date(Date.parse(c.free_until!) - 1).toISOString()) })}</strong>
                            : <strong><Price value={c.price} /></strong>}
                          <span>{t('{n} jours d’accès', { n: c.access_days })}</span>
                        </div>
                      </div>
                    </Link>
                  )
                })}
              </div>
            )}
        </div>
      </main>
      <Footer />
    </>
  )
}
