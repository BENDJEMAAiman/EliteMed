import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import { fetchAdminCourses, saveAdminCourse, type AdminCourse, type CourseFaculty } from '../lib/admin'
import '../styles/home.css'
import '../styles/admin.css'
import './AdminCatalogPage.css'
import AdminNav from '../components/admin/AdminNav'
import EmptyState from '../components/ui/EmptyState'
import { useT } from '../i18n/useT'
import { yearOptions } from '../data/formations'
import { dbErrorMessage } from '../lib/errors'
import '../styles/pages.css'

const facultyLabels: Record<CourseFaculty, string> = {
  medecine: 'Médecine',
  pharmacie: 'Pharmacie',
  'medecine-dentaire': 'Médecine dentaire',
}

export default function AdminCatalogPage() {
  const t = useT()
  const [courses, setCourses] = useState<AdminCourse[]>([])
  const [drafts, setDrafts] = useState<Record<string, AdminCourse>>({})
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [savedId, setSavedId] = useState<string | null>(null)

  useEffect(() => {
    document.title = t('Catalogue') + ' — EliteMed'
    fetchAdminCourses().then(({ data, error: loadError }) => {
      setCourses(data)
      setDrafts(Object.fromEntries(data.map((course) => [course.id, course])))
      setError(loadError ? dbErrorMessage(loadError) : '')
      setLoading(false)
    })
  }, [t])

  function edit(id: string, patch: Partial<AdminCourse>) {
    setDrafts((previous) => ({ ...previous, [id]: { ...previous[id], ...patch } }))
    setSavedId(null)
  }

  async function save(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault()
    const draft = drafts[id]
    if (!draft || !draft.title.trim() || !Number.isFinite(draft.price) || draft.price < 0
        || !Number.isInteger(draft.access_days) || draft.access_days < 1) {
      setError('Indiquez un titre, un prix positif ou nul et une durée d’accès en jours.')
      return
    }
    setBusyId(id)
    setError('')
    setSavedId(null)
    const { data, error: saveError } = await saveAdminCourse(draft)
    if (saveError || !data) {
      setError(saveError ? dbErrorMessage(saveError) : 'La formation n’a pas pu être enregistrée.')
    } else {
      setCourses((previous) => previous.map((course) => course.id === id ? data : course))
      setDrafts((previous) => ({ ...previous, [id]: data }))
      setSavedId(id)
    }
    setBusyId(null)
  }

  return (
    <>
      <Navbar />
      <main className="admin admin-catalog">
        <div className="container">
          <header className="admin__head" style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div>
              <h1>{t('Catalogue des formations')} <span className="admin__badge">{t('Administration')}</span></h1>
              <p>{t('Modifiez les prix et informations du catalogue. Les formations masquées restent liées aux anciennes inscriptions.')}</p>
            </div>
            <Link to="/admin/contenu/nouveau" className="b b--primary">{t('Nouvelle formation')}</Link>
          </header>
          <AdminNav />

          {error && <p className="admin__error" role="alert">{t(error)}</p>}
          {loading ? <p role="status">{t('Chargement du catalogue…')}</p> : courses.length === 0 ? (
            <EmptyState sticker="courses" title={t('Aucune formation dans le catalogue.')} action={<Link to="/admin/contenu/nouveau" className="b b--primary">{t('Nouvelle formation')}</Link>} />
          ) : (
            <section className="admin-catalog__list" aria-label={t('Formations')}>
              {courses.map((course) => {
                const draft = drafts[course.id]
                return (
                  <form key={course.id} className="admin-catalog__card" onSubmit={(event) => save(event, course.id)}>
                    <div className="admin-catalog__identity">
                      <strong>{course.slug}</strong>
                      {course.archived_at && <span>{t('Archivée')}</span>}
                    </div>
                    <label>
                      {t('Titre')}
                      <input required maxLength={160} value={draft.title} onChange={(event) => edit(course.id, { title: event.target.value })} />
                    </label>
                    <label>
                      {t('Faculté')}
                      <select value={draft.faculty ?? ''} onChange={(event) => {
                        const faculty = event.target.value as CourseFaculty | ''
                        edit(course.id, { faculty: faculty || null, faculty_name: faculty ? facultyLabels[faculty] : null })
                      }}>
                        <option value="">{t('Selon les publics ciblés')}</option>
                        {Object.entries(facultyLabels).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
                      </select>
                    </label>
                    <label>
                      {t('Niveau')}
                      <select value={draft.year_label ?? ''} onChange={(event) => edit(course.id, { year_label: event.target.value || null })}>
                        <option value="">{t('Choisir l’année')}</option>
                        {/* Un ancien libellé libre reste affiché tant qu'il n'est pas remplacé. */}
                        {draft.year_label && !yearOptions(draft.faculty).includes(draft.year_label) && <option value={draft.year_label}>{draft.year_label}</option>}
                        {yearOptions(draft.faculty).map((y) => <option key={y} value={y}>{t(y)}</option>)}
                      </select>
                    </label>
                    <label>
                      {t('Prix (DA)')}
                      <input required type="number" min={0} step={0.01} value={draft.price} onChange={(event) => edit(course.id, { price: Number(event.target.value) })} />
                    </label>
                    <label>
                      {t('Durée d’accès (jours)')}
                      <input required type="number" min={1} step={1} value={draft.access_days} onChange={(event) => edit(course.id, { access_days: Number(event.target.value) })} />
                    </label>
                    <label className="admin-catalog__publish">
                      <input type="checkbox" disabled={!!draft.archived_at} checked={draft.is_published && !draft.archived_at} onChange={(event) => edit(course.id, { is_published: event.target.checked })} />
                      {t('Visible au public')}
                    </label>
                    <div className="admin-catalog__actions">
                      <button type="submit" className="abtn abtn--solid" disabled={busyId === course.id}>{t('Enregistrer')}</button>
                      <Link to={'/admin/contenu/' + course.id} className="abtn abtn--outline">{t('Supports et fichiers')}</Link>
                      {savedId === course.id && <span role="status">{t('Enregistré')}</span>}
                    </div>
                  </form>
                )
              })}
            </section>
          )}
        </div>
      </main>
      <Footer />
    </>
  )
}
