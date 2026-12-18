import { useEffect, useState } from 'react'
import { useT } from '../../i18n/useT'
import { fetchPublicStats, type PublicStats } from '../../lib/courses'
import { intlLocale } from '../../i18n/locale'

/** Bandeau de chiffres réels sous l'en-tête (lus en base, arrondis côté serveur). */
export default function StatsStrip() {
  const t = useT()
  const [stats, setStats] = useState<PublicStats | null>(null)

  useEffect(() => {
    let active = true
    fetchPublicStats().then(({ data }) => { if (active) setStats(data) })
    return () => { active = false }
  }, [])

  if (!stats) return null
  const fmt = new Intl.NumberFormat(intlLocale(), { numberingSystem: 'latn' })
  const items = [
    stats.students > 0 && { value: (stats.students >= 50 ? '+' : '') + fmt.format(stats.students), label: t('étudiants inscrits') },
    stats.courses > 0 && { value: fmt.format(stats.courses), label: t('formations disponibles') },
    stats.avg_rating !== null && stats.reviews > 0 && {
      value: fmt.format(Number(stats.avg_rating)) + ' / 5', label: t('note moyenne sur {n} avis', { n: stats.reviews }),
    },
  ].filter(Boolean) as { value: string; label: string }[]
  if (items.length === 0) return null

  return (
    <section className="stats-strip" aria-label={t('EliteMed en chiffres')}>
      <ul className="container stats-strip__list">
        {items.map((i) => <li key={i.label}><strong dir="ltr">{i.value}</strong><span>{i.label}</span></li>)}
      </ul>
    </section>
  )
}
