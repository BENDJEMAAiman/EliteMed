import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import AdminNav from '../components/admin/AdminNav'
import EmptyState from '../components/ui/EmptyState'
import { useT } from '../i18n/useT'
import {
  coverUrl, createBundle, deleteAsset, deleteItem, fetchAdminBundle, fetchAdminItems, fetchBundleAssets, saveAdminCourse,
  saveBundleDetails, saveItem, uploadAsset, uploadCover,
  type AdminAsset, type AdminBundleDetail, type AdminItem, type CourseFaculty, type ItemKind, type MediaType,
} from '../lib/admin'
import { dbErrorMessage } from '../lib/errors'
import '../styles/home.css'
import '../styles/admin.css'
import { KIND_LABELS, MEDIA_LABELS } from '../data/content'
import '../styles/pages.css'

const KINDS = KIND_LABELS
const MEDIA = MEDIA_LABELS
const ACCEPT: Record<MediaType, string> = {
  pdf: 'application/pdf', video: 'video/*', audio: 'audio/*', image: 'image/*', document: '*', other: '*',
}
const FACULTIES: Record<CourseFaculty, string> = { medecine: 'Médecine', pharmacie: 'Pharmacie', 'medecine-dentaire': 'Médecine dentaire' }

type Note = { kind: 'ok' | 'err'; text: string } | null

function NewBundle() {
  const t = useT()
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [faculty, setFaculty] = useState<CourseFaculty | ''>('medecine')
  const [price, setPrice] = useState('')
  const [note, setNote] = useState<Note>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (title.trim().length < 3 || !(Number(price) >= 0) || price === '') { setNote({ kind: 'err', text: 'Indiquez un titre et un prix.' }); return }
    const { id, error } = await createBundle(title, faculty || null, Number(price))
    if (error || !id) { setNote({ kind: 'err', text: dbErrorMessage(error) }); return }
    navigate('/admin/contenu/' + id, { replace: true })
  }

  return (
    <form className="panel" onSubmit={submit} noValidate style={{ maxWidth: 640 }}>
      <h2>{t('Nouvelle formation')}</h2>
      <p>{t('Elle est créée en brouillon. Ajoutez ses supports puis publiez-la depuis le catalogue.')}</p>
      <div className="form-grid">
        <label className="field full"><span>{t('Titre')}</span><input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={150} /></label>
        <label className="field"><span>{t('Faculté')}</span>
          <select value={faculty} onChange={(e) => setFaculty(e.target.value as CourseFaculty | '')}>
            {(Object.keys(FACULTIES) as CourseFaculty[]).map((f) => <option key={f} value={f}>{t(FACULTIES[f])}</option>)}
          </select>
        </label>
        <label className="field"><span>{t('Prix (DA)')}</span><input type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} /></label>
      </div>
      <div className="btn-row"><button className="b b--primary">{t('Créer la formation')}</button></div>
      {note && <p className={'note note--' + note.kind} role="alert">{t(note.text)}</p>}
    </form>
  )
}

export default function AdminContentPage() {
  const t = useT()
  const { bundleId } = useParams()
  const isNew = bundleId === 'nouveau'
  const [bundle, setBundle] = useState<AdminBundleDetail | null | undefined>(undefined)
  const [items, setItems] = useState<AdminItem[]>([])
  const [assets, setAssets] = useState<AdminAsset[]>([])
  const [description, setDescription] = useState('')
  const [draft, setDraft] = useState<(Omit<AdminItem, 'id'> & { id?: string }) | null>(null)
  const [busy, setBusy] = useState('')
  const [note, setNote] = useState<Note>(null)

  useEffect(() => { document.title = t('Contenu de la formation') + ' — EliteMed' }, [t])

  const [version, setVersion] = useState(0)
  useEffect(() => {
    if (!bundleId || isNew) return
    let active = true
    Promise.all([fetchAdminBundle(bundleId), fetchAdminItems(bundleId), fetchBundleAssets(bundleId)]).then(([b, i, a]) => {
      if (!active) return
      setBundle(b.data); setItems(i.data); setAssets(a.data); setDescription(b.data?.description ?? '')
    })
    return () => { active = false }
  }, [bundleId, isNew, version])

  async function act(key: string, action: () => PromiseLike<{ error: { message?: string } | null }>, ok: string) {
    setBusy(key); setNote(null)
    const { error } = await action()
    setBusy('')
    setNote(error ? { kind: 'err', text: dbErrorMessage(error) } : { kind: 'ok', text: ok })
    if (!error) setVersion((v) => v + 1)
  }

  if (isNew) {
    return <><Navbar /><main className="admin pg"><div className="container">
      <header className="pg__head"><div><h1>{t('Nouvelle formation')}</h1></div></header><AdminNav /><NewBundle />
    </div></main><Footer /></>
  }

  const cover = coverUrl(bundle?.cover_path ?? null)

  return (
    <>
      <Navbar />
      <main className="admin pg">
        <div className="container">
          <Link to="/admin/catalogue" className="pg__back">← {t('Retour au catalogue')}</Link>
          <header className="pg__head">
            <div>
              <h1>{bundle?.title ?? t('Contenu de la formation')}</h1>
              <p>{t('Supports, fichiers, description et couverture.')}</p>
            </div>
            {bundle && <span className={'tag ' + (bundle.is_published ? 'tag--ok' : 'tag--off')}>{bundle.is_published ? t('Publié') : t('Brouillon')}</span>}
          </header>
          <AdminNav />
          {note && <p className={'note note--' + note.kind} role={note.kind === 'err' ? 'alert' : 'status'} style={{ marginBottom: 16 }}>{t(note.text)}</p>}
          {bundle === undefined ? <p role="status">{t('Chargement…')}</p> : bundle === null ? (
            <EmptyState sticker="notFound" title={t('Formation introuvable')} action={<Link to="/admin/catalogue" className="b b--ghost">{t('Retour au catalogue')}</Link>} />
          ) : (
            <div className="pg__grid">
              <div className="pg__stack">
                <section className="panel">
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                    <h2 style={{ margin: 0 }}>{t('Supports')}</h2>
                    <button type="button" className="b b--primary b--sm" onClick={() => setDraft({ bundle_id: bundle.id, title: '', kind: 'course', media_type: 'pdf', position: items.length + 1, is_published: true, is_preview: false })}>
                      {t('Ajouter un support')}
                    </button>
                  </div>
                  {draft && (
                    <div className="panel" style={{ marginTop: 14, background: '#f8faff' }}>
                      <div className="form-grid">
                        <label className="field full"><span>{t('Titre du support')}</span><input value={draft.title} maxLength={150} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label>
                        <label className="field"><span>{t('Type')}</span>
                          <select value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as ItemKind })}>
                            {(Object.keys(KINDS) as ItemKind[]).map((k) => <option key={k} value={k}>{t(KINDS[k])}</option>)}
                          </select>
                        </label>
                        <label className="field"><span>{t('Format')}</span>
                          <select value={draft.media_type} onChange={(e) => setDraft({ ...draft, media_type: e.target.value as MediaType })}>
                            {(Object.keys(MEDIA) as MediaType[]).map((k) => <option key={k} value={k}>{t(MEDIA[k])}</option>)}
                          </select>
                        </label>
                        <label className="field"><span>{t('Ordre')}</span><input type="number" min={0} value={draft.position} onChange={(e) => setDraft({ ...draft, position: Number(e.target.value) })} /></label>
                        <label className="check" style={{ alignSelf: 'end' }}><input type="checkbox" checked={draft.is_published} onChange={(e) => setDraft({ ...draft, is_published: e.target.checked })} /> {t('Visible par les étudiants')}</label>
                        <label className="check" style={{ alignSelf: 'end' }}><input type="checkbox" checked={draft.is_preview} onChange={(e) => setDraft({ ...draft, is_preview: e.target.checked })} /> {t('Aperçu gratuit (ouvert à tout compte connecté)')}</label>
                      </div>
                      <div className="btn-row">
                        <button type="button" className="b b--primary b--sm" disabled={busy !== '' || draft.title.trim().length < 2}
                          onClick={() => act('item', () => saveItem(draft), 'Support enregistré.').then(() => setDraft(null))}>{t('Enregistrer')}</button>
                        <button type="button" className="b b--ghost b--sm" onClick={() => setDraft(null)}>{t('Annuler')}</button>
                      </div>
                    </div>
                  )}
                  {items.length === 0 && !draft ? (
                    <EmptyState compact sticker="resources" title={t('Aucune ressource pour le moment')} text={t('Ajoutez un premier support, puis joignez-lui un fichier.')} />
                  ) : (
                    <ul className="list" style={{ marginTop: 14 }}>
                      {items.map((item) => {
                        const files = assets.filter((a) => a.item_id === item.id)
                        return (
                          <li key={item.id} className="list-row" style={{ alignItems: 'flex-start' }}>
                            <div className="list-row__main">
                              <strong>{item.position}. {item.title}</strong>
                              <small>{t(KINDS[item.kind])} · {t(MEDIA[item.media_type])} · {item.is_published ? t('Visible') : t('Masqué')}{item.is_preview ? ' · ' + t('Aperçu gratuit') : ''}</small>
                              <ul style={{ margin: '8px 0 0', paddingInlineStart: 18, fontSize: 13 }}>
                                {files.map((f) => (
                                  <li key={f.asset_id}>
                                    <span dir="ltr">{f.storage_path.split('/').pop()}</span> <small>({f.mime_type})</small>{' '}
                                    <button type="button" className="b b--link" disabled={busy !== ''} onClick={() => act('asset', () => deleteAsset(f.asset_id), 'Fichier supprimé.')}>{t('Supprimer')}</button>
                                  </li>
                                ))}
                              </ul>
                            </div>
                            <div className="list-row__side">
                              <label className="b b--ghost b--sm" style={{ cursor: 'pointer' }}>
                                {busy === 'upload' + item.id ? t('Envoi…') : t('Joindre un fichier')}
                                <input type="file" hidden accept={ACCEPT[item.media_type]} disabled={busy !== ''}
                                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void act('upload' + item.id, () => uploadAsset(bundle.id, item.id, f), 'Fichier ajouté.') }} />
                              </label>
                              <button type="button" className="b b--ghost b--sm" onClick={() => setDraft({ ...item })}>{t('Modifier')}</button>
                              <button type="button" className="b b--ghost b--sm" disabled={busy !== ''}
                                onClick={() => { if (window.confirm(t('Supprimer ce support et ses fichiers ?'))) void act('del', () => deleteItem(item.id, files.map((f) => f.storage_path)), 'Support supprimé.') }}>{t('Supprimer')}</button>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </section>

                <section className="panel">
                  <h2>{t('Description')}</h2>
                  <label className="field"><span className="sr-only">{t('Description')}</span>
                    <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={4000} style={{ minHeight: 140 }} />
                  </label>
                  <div className="btn-row"><button type="button" className="b b--primary" disabled={busy !== ''} onClick={() => act('desc', () => saveBundleDetails(bundle.id, description), 'Description enregistrée.')}>{t('Enregistrer')}</button></div>
                </section>
              </div>

              <aside className="pg__stack">
                <section className="panel">
                  <h2>{t('Couverture')}</h2>
                  {cover ? <img src={cover} alt="" style={{ width: '100%', borderRadius: 10, aspectRatio: '16 / 9', objectFit: 'cover' }} />
                    : <p>{t('Aucune image. Format conseillé : 1280 × 720, JPG, PNG ou WEBP, 5 Mo maximum.')}</p>}
                  <label className="b b--ghost" style={{ cursor: 'pointer', marginTop: 12 }}>
                    {busy === 'cover' ? t('Envoi…') : t('Choisir une image')}
                    <input type="file" hidden accept="image/jpeg,image/png,image/webp" disabled={busy !== ''}
                      onChange={(e) => {
                        const f = e.target.files?.[0]; e.target.value = ''
                        if (!f) return
                        if (f.size > 5 * 1024 * 1024) { setNote({ kind: 'err', text: 'Le fichier dépasse 5 Mo.' }); return }
                        void act('cover', () => uploadCover(bundle.id, f, bundle.cover_path), 'Couverture mise à jour.')
                      }} />
                  </label>
                </section>
                <section className="panel">
                  <h2>{t('Publication')}</h2>
                  <p>{t('Une formation n’est visible qu’avec au moins un support visible.')}</p>
                  <button type="button" className={'b ' + (bundle.is_published ? 'b--ghost' : 'b--primary')} disabled={busy !== ''}
                    onClick={() => act('pub', () => saveAdminCourse({ ...bundle, is_published: !bundle.is_published }), bundle.is_published ? 'Formation masquée.' : 'Formation publiée.')}>
                    {bundle.is_published ? t('Masquer la formation') : t('Publier la formation')}
                  </button>
                </section>
              </aside>
            </div>
          )}
        </div>
      </main>
      <Footer />
    </>
  )
}
