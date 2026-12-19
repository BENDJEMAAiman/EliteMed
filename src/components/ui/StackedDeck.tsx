import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from './Icons'
import { useT } from '../../i18n/useT'
import './StackedDeck.css'

interface Props {
  /** Cartes à afficher ; la première est au centre au départ. */
  items: ReactNode[]
  label: string
}

/**
 * Pile de cartes : une carte au centre, la précédente et la suivante en partie cachées
 * dessous, à gauche et à droite (inversé en arabe). Flèches, points, clavier et glissement.
 */
export default function StackedDeck({ items, label }: Props) {
  const t = useT()
  const [active, setActive] = useState(0)
  const start = useRef<number | null>(null)
  const n = items.length
  const rtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl'
  const current = n ? ((active % n) + n) % n : 0
  const go = (by: number) => setActive((a) => (((a + by) % n) + n) % n)

  // Position d'une carte par rapport au centre : -1 à gauche, 0 au centre, 1 à droite, autre = cachée.
  const offset = (i: number) => {
    let d = i - current
    if (d > n / 2) d -= n
    if (d < -n / 2) d += n
    if (n === 2 && d === -1) d = 1
    return d
  }
  function onKey(e: KeyboardEvent) {
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(rtl ? 1 : -1) }
    if (e.key === 'ArrowRight') { e.preventDefault(); go(rtl ? -1 : 1) }
  }
  function onPointerUp(e: PointerEvent) {
    if (start.current === null) return
    const dx = e.clientX - start.current
    start.current = null
    if (Math.abs(dx) > 40) go((dx < 0 ? 1 : -1) * (rtl ? -1 : 1))
  }

  if (n === 0) return null
  return (
    <div className="deck" role="region" aria-roledescription="carousel" aria-label={label} tabIndex={0} onKeyDown={onKey}>
      <div className="deck__stage"
        onPointerDown={(e) => { if (e.pointerType !== 'mouse') start.current = e.clientX }}
        onPointerUp={onPointerUp} onPointerCancel={() => { start.current = null }}>
        {items.map((item, i) => {
          const d = offset(i)
          const pos = d === 0 ? 'center' : d === -1 ? 'prev' : d === 1 ? 'next' : 'hidden'
          return (
            <div key={i} className={'deck__card deck__card--' + pos} aria-hidden={pos !== 'center'}
              onClick={pos === 'prev' || pos === 'next' ? () => go(d) : undefined}
              title={pos === 'prev' ? t('Précédent') : pos === 'next' ? t('Suivant') : undefined}>
              {/* Les cartes de côté ne sont pas interactives : un clic sur elles fait tourner la pile. */}
              <div className="deck__inner" inert={pos !== 'center'}>{item}</div>
            </div>
          )
        })}
      </div>
      {n > 1 && (
        <div className="deck__nav">
          <button type="button" className="deck__arrow" onClick={() => go(-1)} aria-label={t('Précédent')}>
            {rtl ? <ChevronRight size={22} strokeWidth={2.6} /> : <ChevronLeft size={22} strokeWidth={2.6} />}
          </button>
          <div className="deck__dots" role="tablist" aria-label={label}>
            {items.map((_, i) => (
              <button key={i} type="button" role="tab" aria-selected={i === current}
                aria-label={t('Carte {n} sur {total}', { n: i + 1, total: n })}
                className={'deck__dot' + (i === current ? ' is-active' : '')} onClick={() => setActive(i)} />
            ))}
          </div>
          <button type="button" className="deck__arrow" onClick={() => go(1)} aria-label={t('Suivant')}>
            {rtl ? <ChevronLeft size={22} strokeWidth={2.6} /> : <ChevronRight size={22} strokeWidth={2.6} />}
          </button>
        </div>
      )}
    </div>
  )
}
