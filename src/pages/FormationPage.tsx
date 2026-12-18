import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import CourseCard from '../components/formations/CourseCard'
import FilterSidebar, {
  type LevelFilter,
  type YearFilter,
} from '../components/formations/FilterSidebar'
import { Search } from '../components/ui/Icons'
import { FACULTIES, type FacultyKey } from '../data/formations'
import { fetchPublishedCourses, type CatalogCourse } from '../lib/courses'
import { presentCourse } from '../hooks/useResolvedCourse'
import EmptyState from '../components/ui/EmptyState'
import { useT } from '../i18n/useT'
import '../styles/home.css'
import '../styles/formations.css'
import '../styles/pages.css'

const PAGE_SIZE = 6

/** minuscules + sans accents, pour une recherche tolérante */
const normalize = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export default function FormationPage({ faculty }: { faculty: FacultyKey }) {
  const data = FACULTIES[faculty]
  const t = useT()
  const [result, setResult] = useState<{ faculty: FacultyKey; rows: CatalogCourse[]; error: string } | null>(null)
  const currentResult = result?.faculty === faculty ? result : null

  const [query, setQuery] = useState('')
  const [params] = useSearchParams()
  const [year, setYear] = useState<YearFilter>(() => {
    const n = Number(params.get('annee'))
    return Number.isInteger(n) && n >= 1 && n <= data.yearCount ? n : 'all'
  })
  const [sort, setSort] = useState<'recommended' | 'title' | 'price-asc' | 'price-desc'>('recommended')
  const [level, setLevel] = useState<LevelFilter>('all')
  const [page, setPage] = useState(1)

  useEffect(() => {
    document.title = `${t(data.name)} — EliteMed`
  }, [data.name, t])

  useEffect(() => {
    let active = true
    fetchPublishedCourses(faculty).then(({ data: rows, error }) => {
      if (!active) return
      setResult({ faculty, rows, error: error ? 'Catalogue indisponible pour le moment.' : '' })
    })
    return () => { active = false }
  }, [faculty])

  const filtered = useMemo(() => {
    const q = normalize(query.trim())
    return (currentResult?.rows ?? []).map((row) => presentCourse(row, faculty)).filter((c) => {
      if (year !== 'all' && !c.years.includes(year)) return false
      if (level !== 'all' && c.level !== level) return false
      if (!q) return true
      const haystack = normalize([c.title, c.text, c.yearLabel, c.highlight ?? '', ...c.tags].join(' '))
      return haystack.includes(q)
    }).sort((a, b) => sort === 'price-asc' ? a.price - b.price
      : sort === 'price-desc' ? b.price - a.price
      : sort === 'recommended' && Boolean(a.featured) !== Boolean(b.featured) ? (a.featured ? -1 : 1)
      : a.title.localeCompare(b.title))
  }, [currentResult, faculty, query, year, level, sort])

  const total = filtered.length
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const current = Math.min(page, pageCount)
  const start = (current - 1) * PAGE_SIZE
  const visible = filtered.slice(start, start + PAGE_SIZE)

  // Chaque changement de filtre repart de la page 1
  const withReset = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v)
    setPage(1)
  }

  return (
    <>
      <Navbar />
      <main className="catalog">
        <h1 className="sr-only">{t(data.name)} — {t('modules et cours')}</h1>

        <div className="container catalog__layout">
          <FilterSidebar
            yearCount={data.yearCount}
            year={year}
            level={level}
            onYear={withReset(setYear)}
            onLevel={withReset(setLevel)}
          />

          <section className="catalog__main">
            <div className="search">
              <Search size={16} />
              <input
                type="search"
                value={query}
                placeholder={t(data.searchPlaceholder)}
                aria-label={t(data.searchPlaceholder)}
                onChange={(e) => withReset(setQuery)(e.target.value)}
              />
            </div>

            <div className="catalog__meta" aria-live="polite">
              <span>
                {t('{from}–{to} sur {total} formations', { from: total === 0 ? 0 : start + 1, to: Math.min(start + PAGE_SIZE, total), total })}
              </span>
              <label className="catalog__sort">
                <span>{t('Trier')}</span>
                <select value={sort} onChange={(e) => withReset(setSort)(e.target.value as typeof sort)}>
                  <option value="recommended">{t('Recommandés')}</option>
                  <option value="title">{t('Titre (A–Z)')}</option>
                  <option value="price-asc">{t('Prix croissant')}</option>
                  <option value="price-desc">{t('Prix décroissant')}</option>
                </select>
              </label>
            </div>

            {!currentResult ? (
              <p className="catalog__empty" role="status">{t('Chargement du catalogue…')}</p>
            ) : currentResult.error ? (
              <p className="catalog__empty" role="alert">{t(currentResult.error)}</p>
            ) : total === 0 ? (
              <EmptyState sticker="search" title={t('Aucun résultat')} text={t('Essayez une autre faculté, une autre année ou un autre mot-clé.')}
                action={<button type="button" className="b b--ghost" onClick={() => { setQuery(''); setYear('all'); setLevel('all'); setPage(1) }}>{t('Effacer les filtres')}</button>} />
            ) : (
              <div className="catalog__grid">
                {visible.map((course, i) => (
                  <CourseCard key={course.id} course={course} faculty={faculty} index={i} />
                ))}
              </div>
            )}

            {pageCount > 1 && <p className="catalog__page">{t('Page {p} sur {n}', { p: current, n: pageCount })}</p>}
            {pageCount > 1 && (
              <nav className="pager" aria-label={t('Pagination')}>
                <button type="button" disabled={current === 1} onClick={() => setPage(current - 1)}>
                  ← {t('Précédent')}
                </button>
                <button
                  type="button"
                  disabled={current === pageCount}
                  onClick={() => setPage(current + 1)}
                >
                  {t('Suivant')} →
                </button>
              </nav>
            )}
          </section>
        </div>
      </main>
      <Footer />
    </>
  )
}
