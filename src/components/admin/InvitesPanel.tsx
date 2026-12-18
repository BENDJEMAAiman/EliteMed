import { useEffect, useState } from 'react'
import { useT } from '../../i18n/useT'
import { createInvite, fetchInvites, type AdminInvite } from '../../lib/admin'
import { formatDate } from '../../lib/enrollments'
import { dbErrorMessage } from '../../lib/errors'

/** Création de liens d'invitation administrateur (valables 1 à 168 heures, usage unique). */
export default function InvitesPanel() {
  const t = useT()
  const [hours, setHours] = useState(24)
  const [link, setLink] = useState('')
  const [invites, setInvites] = useState<AdminInvite[]>([])
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [now] = useState(() => Date.now())

  const load = () => fetchInvites().then(({ data }) => setInvites(data))
  useEffect(() => { void load() }, [])

  async function create() {
    setError(''); setCopied(false)
    const { token, error: failure } = await createInvite(hours)
    if (failure || !token) { setError(dbErrorMessage(failure)); return }
    // Le jeton reste dans le fragment (#) : il n'est jamais envoyé au serveur ni aux journaux d'accès.
    setLink(`${window.location.origin}/admin/invitation#${token}`)
    void load()
  }

  return (
    <section className="studio-card" aria-label={t('Invitations administrateur')}>
      <h2>{t('Invitations administrateur')}</h2>
      <p className="studio-empty" style={{ marginBottom: 12 }}>{t('Le lien ne s’affiche qu’une fois et ne sert qu’une fois. Envoyez-le uniquement à la personne concernée.')}</p>
      <div className="btn-row" style={{ marginTop: 0 }}>
        <label className="field" style={{ width: 200 }}><span>{t('Validité')}</span>
          <select value={hours} onChange={(e) => setHours(Number(e.target.value))}>
            <option value={1}>{t('1 heure')}</option><option value={24}>{t('24 heures')}</option><option value={72}>{t('3 jours')}</option><option value={168}>{t('7 jours')}</option>
          </select>
        </label>
        <button type="button" className="b b--primary" style={{ alignSelf: 'end' }} onClick={create}>{t('Créer un lien')}</button>
      </div>
      {link && (
        <div className="note note--info" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <code dir="ltr" style={{ overflowWrap: 'anywhere', flex: '1 1 300px', fontSize: 12.5 }}>{link}</code>
          <button type="button" className="b b--ghost b--sm" onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true))}>{copied ? t('Copié') : t('Copier')}</button>
        </div>
      )}
      {error && <p className="note note--err" role="alert">{t(error)}</p>}
      {invites.length > 0 && (
        <ul className="list" style={{ marginTop: 14 }}>
          {invites.slice(0, 6).map((i) => (
            <li key={i.id} className="list-row">
              <span className="list-row__main"><small>{t('Créée le {date}', { date: formatDate(i.created_at) })}</small></span>
              <span className={'tag ' + (i.redeemed_at ? 'tag--ok' : Date.parse(i.expires_at) < now ? 'tag--off' : 'tag--warn')}>
                {i.redeemed_at ? t('Utilisée') : Date.parse(i.expires_at) < now ? t('Expirée') : t('En attente')}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
