import { Star } from './Icons'
import { useT } from '../../i18n/useT'

export function Stars({ value, size = 16 }: { value: number; size?: number }) {
  const t = useT()
  return (
    <span className="stars" role="img" aria-label={t('{n} étoiles sur 5', { n: value })}>
      {Array.from({ length: 5 }, (_, i) => (
        <Star key={i} size={size} style={{ opacity: i < Math.round(value) ? 1 : 0.25 }} />
      ))}
    </span>
  )
}

export function StarInput({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const t = useT()
  return (
    <span className="stars stars--input" role="radiogroup" aria-label={t('Note')}>
      {Array.from({ length: 5 }, (_, i) => (
        <button key={i} type="button" role="radio" aria-checked={value === i + 1} className={i < value ? 'is-on' : ''}
          aria-label={t('{n} étoiles sur 5', { n: i + 1 })} onClick={() => onChange(i + 1)}>
          <Star size={26} />
        </button>
      ))}
    </span>
  )
}
