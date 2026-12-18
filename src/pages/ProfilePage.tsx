import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import { useAuth } from '../hooks/useAuth'
import { useT } from '../i18n/useT'
import {
  SPECIALITY_FR, changePassword, deleteMyAccount, fetchProfile, fetchStudyOptions, saveProfile, saveStudent, yearFr,
  type SpecialityOption, type YearOption,
} from '../lib/account'
import { dbErrorMessage } from '../lib/errors'
import { authErrorMessage, cleanText, normalizePhone, validateName, validatePassword, validatePhone } from '../lib/validation'
import { formatDate } from '../lib/enrollments'
import '../styles/home.css'
import '../styles/pages.css'

type Note = { kind: 'ok' | 'err'; text: string } | null

export default function ProfilePage() {
  const t = useT()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [loaded, setLoaded] = useState(false)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [since, setSince] = useState('')
  const [university, setUniversity] = useState('')
  const [yearId, setYearId] = useState('')
  const [specialityId, setSpecialityId] = useState('')
  const [years, setYears] = useState<YearOption[]>([])
  const [specialities, setSpecialities] = useState<SpecialityOption[]>([])
  const [pairs, setPairs] = useState<{ year_id: number; speciality_id: number }[]>([])
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [confirmDelete, setConfirmDelete] = useState('')
  const [busy, setBusy] = useState('')
  const [notes, setNotes] = useState<Record<string, Note>>({})

  useEffect(() => { document.title = t('Mon profil') + ' — EliteMed' }, [t])

  useEffect(() => {
    if (!user) return
    let active = true
    Promise.all([fetchProfile(user.id), fetchStudyOptions()]).then(([p, o]) => {
      if (!active) return
      setName(p.profile?.full_name ?? '')
      setPhone(p.profile?.phone ?? '')
      setSince(p.profile?.created_at ?? '')
      setUniversity(p.student?.university ?? '')
      setYearId(p.student?.year_id ? String(p.student.year_id) : '')
      setSpecialityId(p.student?.speciality_id ? String(p.student.speciality_id) : '')
      setYears(o.years); setSpecialities(o.specialities); setPairs(o.pairs)
      setLoaded(true)
    })
    return () => { active = false }
  }, [user])

  const note = (key: string, value: Note) => setNotes((n) => ({ ...n, [key]: value }))

  async function submitIdentity(e: FormEvent) {
    e.preventDefault()
    if (!user) return
    const problem = validateName(name, 'Le nom') ?? validatePhone(phone, false)
    if (problem) { note('identity', { kind: 'err', text: problem }); return }
    setBusy('identity')
    const { error } = await saveProfile(user.id, cleanText(name), normalizePhone(phone))
    setBusy('')
    note('identity', error ? { kind: 'err', text: dbErrorMessage(error) } : { kind: 'ok', text: 'Profil enregistré.' })
  }

  async function submitStudies(e: FormEvent) {
    e.preventDefault()
    if (!user) return
    const y = yearId ? Number(yearId) : null
    const s = specialityId ? Number(specialityId) : null
    if ((y === null) !== (s === null) || (y && s && !pairs.some((p) => p.year_id === y && p.speciality_id === s))) {
      note('studies', { kind: 'err', text: 'Choisissez une année qui existe pour cette filière.' })
      return
    }
    setBusy('studies')
    const { error } = await saveStudent({ user_id: user.id, university: cleanText(university) || null, year_id: y, speciality_id: s })
    setBusy('')
    note('studies', error ? { kind: 'err', text: dbErrorMessage(error) } : { kind: 'ok', text: 'Parcours enregistré.' })
  }

  async function submitPassword(e: FormEvent) {
    e.preventDefault()
    const problem = validatePassword(password, confirm)
    if (problem) { note('password', { kind: 'err', text: problem }); return }
    setBusy('password')
    const { error } = await changePassword(password)
    setBusy('')
    if (!error) { setPassword(''); setConfirm('') }
    note('password', error ? { kind: 'err', text: authErrorMessage(error) } : { kind: 'ok', text: 'Mot de passe modifié.' })
  }

  async function submitDelete(e: FormEvent) {
    e.preventDefault()
    setBusy('delete')
    const { error } = await deleteMyAccount(confirmDelete.trim())
    setBusy('')
    if (error) { note('delete', { kind: 'err', text: dbErrorMessage(error) }); return }
    navigate('/', { replace: true })
  }

  const yearChoices = specialityId
    ? years.filter((y) => pairs.some((p) => p.year_id === y.id && p.speciality_id === Number(specialityId)))
    : years

  const show = (key: string) => notes[key] && (
    <p className={'note note--' + notes[key]!.kind} role={notes[key]!.kind === 'err' ? 'alert' : 'status'}>{t(notes[key]!.text)}</p>
  )

  return (
    <>
      <Navbar />
      <main className="pg">
        <div className="container">
          <header className="pg__head">
            <div>
              <h1>{t('Mon profil')}</h1>
              <p>{user?.email}{since && ' · ' + t('membre depuis le {date}', { date: formatDate(since) })}</p>
            </div>
            <div className="btn-row" style={{ marginTop: 0 }}>
              <Link to="/dashboard" className="b b--ghost">{t('Mes inscriptions')}</Link>
              <Link to="/support" className="b b--ghost">{t('Aide et support')}</Link>
            </div>
          </header>

          {!loaded ? <p role="status">{t('Chargement…')}</p> : (
            <div className="pg__grid">
              <div className="pg__stack">
                <form className="panel" onSubmit={submitIdentity} noValidate>
                  <h2>{t('Informations personnelles')}</h2>
                  <div className="form-grid">
                    <label className="field"><span>{t('Nom complet')}</span>
                      <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={120} required />
                    </label>
                    <label className="field"><span>{t('Téléphone')}</span>
                      <input value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" inputMode="tel" dir="ltr" />
                    </label>
                  </div>
                  <div className="btn-row"><button className="b b--primary" disabled={busy !== ''}>{busy === 'identity' ? t('Enregistrement…') : t('Enregistrer')}</button></div>
                  {show('identity')}
                </form>

                <form className="panel" onSubmit={submitStudies} noValidate>
                  <h2>{t('Mon parcours')}</h2>
                  <p>{t('Ces informations nous aident à vous proposer les bonnes formations.')}</p>
                  <div className="form-grid">
                    <label className="field full"><span>{t('Université ou faculté')}</span>
                      <input value={university} onChange={(e) => setUniversity(e.target.value)} maxLength={150} placeholder={t('ex. Faculté de médecine d’Alger')} />
                    </label>
                    <label className="field"><span>{t('Filière')}</span>
                      <select value={specialityId} onChange={(e) => { setSpecialityId(e.target.value); setYearId('') }}>
                        <option value="">{t('Non renseignée')}</option>
                        {specialities.map((s) => <option key={s.id} value={s.id}>{t(SPECIALITY_FR[s.name] ?? s.name)}</option>)}
                      </select>
                    </label>
                    <label className="field"><span>{t('Année')}</span>
                      <select value={yearId} onChange={(e) => setYearId(e.target.value)}>
                        <option value="">{t('Non renseignée')}</option>
                        {yearChoices.map((y) => <option key={y.id} value={y.id}>{t(yearFr(y.label))}</option>)}
                      </select>
                    </label>
                  </div>
                  <div className="btn-row"><button className="b b--primary" disabled={busy !== ''}>{busy === 'studies' ? t('Enregistrement…') : t('Enregistrer')}</button></div>
                  {show('studies')}
                </form>

                <form className="panel" onSubmit={submitPassword} noValidate>
                  <h2>{t('Mot de passe')}</h2>
                  <div className="form-grid">
                    <label className="field"><span>{t('Nouveau mot de passe')}</span>
                      <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
                    </label>
                    <label className="field"><span>{t('Confirmer le mot de passe')}</span>
                      <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
                    </label>
                  </div>
                  <div className="btn-row"><button className="b b--navy" disabled={busy !== ''}>{busy === 'password' ? t('Enregistrement…') : t('Changer le mot de passe')}</button></div>
                  {show('password')}
                </form>
              </div>

              <aside className="pg__stack">
                <form className="panel panel--danger" onSubmit={submitDelete}>
                  <h2>{t('Supprimer mon compte')}</h2>
                  <p>{t('Votre compte, votre profil et vos accès aux formations sont supprimés définitivement. Les reçus et l’historique des paiements sont conservés sans votre nom, comme l’exige la comptabilité.')}</p>
                  <label className="field"><span>{t('Tapez SUPPRIMER pour confirmer')}</span>
                    <input value={confirmDelete} onChange={(e) => setConfirmDelete(e.target.value)} autoComplete="off" dir="ltr" />
                  </label>
                  <div className="btn-row">
                    <button className="b b--danger" disabled={busy !== '' || confirmDelete.trim() !== 'SUPPRIMER'}>
                      {busy === 'delete' ? t('Suppression…') : t('Supprimer définitivement')}
                    </button>
                  </div>
                  {show('delete')}
                </form>
              </aside>
            </div>
          )}
        </div>
      </main>
      <Footer />
    </>
  )
}
