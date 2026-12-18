import { useEffect, useState } from 'react'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import AdminNav from '../components/admin/AdminNav'
import EmptyState from '../components/ui/EmptyState'
import { useT } from '../i18n/useT'
import { deleteTestimonial, fetchTestimonials, saveTestimonial, type Testimonial } from '../lib/testimonials'
import { dbErrorMessage } from '../lib/errors'
import '../styles/home.css'
import '../styles/admin.css'
import '../styles/pages.css'

type Draft = Omit<Testimonial, 'id'> & { id?: string }
const blank = (position: number): Draft => ({ author_name: '', author_role: '', quote: '', rating: 5, position, is_published: true })

export default function AdminTestimonialsPage() {
  const t = useT()
  const [rows, setRows] = useState<Testimonial[] | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [note, setNote] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  useEffect(() => { document.title = t('Témoignages') + ' — EliteMed' }, [t])
  const load = () => fetchTestimonials().then(({ data }) => setRows(data))
  useEffect(() => { void load() }, [])

  async function save() {
    if (!draft) return
    if (draft.author_name.trim().length < 2 || draft.quote.trim().length < 10) {
      setNote({ kind: 'err', text: 'Indiquez un nom (2 caractères minimum) et une citation (10 caractères minimum).' }); return
    }
    const { error } = await saveTestimonial(draft)
    if (error) { setNote({ kind: 'err', text: dbErrorMessage(error) }); return }
    setDraft(null); setNote({ kind: 'ok', text: 'Témoignage enregistré.' }); void load()
  }

  async function remove(id: string) {
    const { error } = await deleteTestimonial(id)
    if (error) { setNote({ kind: 'err', text: dbErrorMessage(error) }); return }
    void load()
  }

  return (
    <>
      <Navbar />
      <main className="admin pg">
        <div className="container">
          <header className="pg__head">
            <div><h1>{t('Témoignages')}</h1><p>{t('Les témoignages publiés s’affichent sur la page d’accueil, dans l’ordre choisi.')}</p></div>
            <button type="button" className="b b--primary" onClick={() => setDraft(blank((rows?.length ?? 0) + 1))}>{t('Ajouter un témoignage')}</button>
          </header>
          <AdminNav />
          {note && <p className={'note note--' + note.kind} role="status">{t(note.text)}</p>}
          {draft && (
            <section className="panel" style={{ marginBottom: 20 }}>
              <h2>{draft.id ? t('Modifier le témoignage') : t('Nouveau témoignage')}</h2>
              <div className="form-grid">
                <label className="field"><span>{t('Nom affiché')}</span><input value={draft.author_name} maxLength={80} onChange={(e) => setDraft({ ...draft, author_name: e.target.value })} placeholder="Yasmine B." /></label>
                <label className="field"><span>{t('Année et spécialité')}</span><input value={draft.author_role} maxLength={120} onChange={(e) => setDraft({ ...draft, author_role: e.target.value })} /></label>
                <label className="field full"><span>{t('Citation')}</span><textarea value={draft.quote} maxLength={600} onChange={(e) => setDraft({ ...draft, quote: e.target.value })} /></label>
                <label className="field"><span>{t('Ordre')}</span><input type="number" min={0} value={draft.position} onChange={(e) => setDraft({ ...draft, position: Number(e.target.value) })} /></label>
                <label className="check" style={{ alignSelf: 'end' }}><input type="checkbox" checked={draft.is_published} onChange={(e) => setDraft({ ...draft, is_published: e.target.checked })} /> {t('Publié')}</label>
              </div>
              <div className="btn-row">
                <button type="button" className="b b--primary" onClick={save}>{t('Enregistrer')}</button>
                <button type="button" className="b b--ghost" onClick={() => setDraft(null)}>{t('Annuler')}</button>
              </div>
            </section>
          )}
          {rows === null ? <p role="status">{t('Chargement…')}</p> : rows.length === 0 ? (
            <EmptyState sticker="reviews" title={t('Aucun témoignage')} text={t('La page d’accueil masque la section tant qu’aucun témoignage n’est publié.')} />
          ) : (
            <ul className="list">
              {rows.map((r) => (
                <li key={r.id} className="list-row">
                  <div className="list-row__main">
                    <strong>{r.author_name} <small>· {r.author_role}</small></strong>
                    <p style={{ margin: '6px 0 0' }}>« {r.quote} »</p>
                  </div>
                  <div className="list-row__side">
                    <span className={'tag ' + (r.is_published ? 'tag--ok' : 'tag--off')}>{r.is_published ? t('Publié') : t('Brouillon')}</span>
                    <button type="button" className="b b--ghost b--sm" onClick={() => setDraft({ ...r })}>{t('Modifier')}</button>
                    <button type="button" className="b b--ghost b--sm" onClick={() => remove(r.id)}>{t('Supprimer')}</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>
      <Footer />
    </>
  )
}
