import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import { fetchAdminCourses, saveAdminCourse, type AdminCourse, type CourseFaculty } from '../lib/admin'
import '../styles/home.css'
import '../styles/admin.css'
import './AdminCatalogPage.css'

const facultyLabels: Record<CourseFaculty, string> = {
  medecine: 'Médecine',
  pharmacie: 'Pharmacie',
  'medecine-dentaire': 'Médecine dentaire',
}

export default function AdminCatalogPage() {
  const [courses, setCourses] = useState<AdminCourse[]>([])
  const [drafts, setDrafts] = useState<Record<string, AdminCourse>>({})
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [savedId, setSavedId] = useState<string | null>(null)

  useEffect(() => {
    document.title = 'Catalogue — Administration — EliteMed'
    fetchAdminCourses().then(({ data, error: loadError }) => {
      setCourses(data)
      setDrafts(Object.fromEntries(data.map((course) => [course.id, course])))
      setError(loadError?.message ?? '')
      setLoading(false)
    })
  }, [])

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
      setError(saveError?.message ?? 'La formation n’a pas pu être enregistrée.')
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
          <Link to="/admin" className="admin-catalog__back">← Retour au studio</Link>
          <header className="admin__head">
            <h1>Catalogue des formations <span className="admin__badge">Administration</span></h1>
            <p>Modifiez les prix et informations du catalogue. Les formations masquées restent liées aux anciennes inscriptions.</p>
          </header>

          {error && <p className="admin__error" role="alert">{error}</p>}
          {loading ? <p role="status">Chargement du catalogue…</p> : courses.length === 0 ? (
            <p className="admin-catalog__empty">Aucune formation dans le catalogue.</p>
          ) : (
            <section className="admin-catalog__list" aria-label="Formations">
              {courses.map((course) => {
                const draft = drafts[course.id]
                return (
                  <form key={course.id} className="admin-catalog__card" onSubmit={(event) => save(event, course.id)}>
                    <div className="admin-catalog__identity">
                      <strong>{course.slug}</strong>
                      {course.archived_at && <span>Archivée</span>}
                    </div>
                    <label>
                      Titre
                      <input required maxLength={160} value={draft.title} onChange={(event) => edit(course.id, { title: event.target.value })} />
                    </label>
                    <label>
                      Faculté
                      <select value={draft.faculty ?? ''} onChange={(event) => {
                        const faculty = event.target.value as CourseFaculty | ''
                        edit(course.id, { faculty: faculty || null, faculty_name: faculty ? facultyLabels[faculty] : null })
                      }}>
                        <option value="">Selon les publics ciblés</option>
                        {Object.entries(facultyLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                      </select>
                    </label>
                    <label>
                      Niveau
                      <input maxLength={100} value={draft.year_label ?? ''} onChange={(event) => edit(course.id, { year_label: event.target.value })} />
                    </label>
                    <label>
                      Prix (DA)
                      <input required type="number" min={0} step={0.01} value={draft.price} onChange={(event) => edit(course.id, { price: Number(event.target.value) })} />
                    </label>
                    <label>
                      Durée d’accès (jours)
                      <input required type="number" min={1} step={1} value={draft.access_days} onChange={(event) => edit(course.id, { access_days: Number(event.target.value) })} />
                    </label>
                    <label className="admin-catalog__publish">
                      <input type="checkbox" disabled={!!draft.archived_at} checked={draft.is_published && !draft.archived_at} onChange={(event) => edit(course.id, { is_published: event.target.checked })} />
                      Visible au public
                    </label>
                    <div className="admin-catalog__actions">
                      <button type="submit" className="abtn abtn--solid" disabled={busyId === course.id}>Enregistrer</button>
                      {savedId === course.id && <span role="status">Enregistré</span>}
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
