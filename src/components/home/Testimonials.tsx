import { useEffect, useState } from 'react'
import { TESTIMONIALS } from '../../data/home'
import Reveal from '../ui/Reveal'
import { Star } from '../ui/Icons'
import { useT } from '../../i18n/useT'
import { fetchTestimonials } from '../../lib/testimonials'
import StackedDeck from '../ui/StackedDeck'

interface Card { name: string; role: string; quote: string; rating: number }

const FALLBACK: Card[] = TESTIMONIALS.map((t) => ({ name: t.name, role: t.role.trim(), quote: t.quote, rating: 5 }))

/** Témoignages gérés depuis le studio (table testimonials) ; les textes d'origine servent de secours. */
export default function Testimonials() {
  const t = useT()
  const [cards, setCards] = useState<Card[]>(FALLBACK)

  useEffect(() => {
    let active = true
    fetchTestimonials().then(({ data, error }) => {
      if (!active || error) return
      setCards(data.filter((r) => r.is_published).map((r) => ({ name: r.author_name, role: r.author_role, quote: r.quote, rating: r.rating })))
    })
    return () => { active = false }
  }, [])

  if (cards.length === 0) return null

  return (
    <section className="testimonials">
      <div className="container">
        <Reveal>
          <h2 className="section-title">{t("Rigueur académique et retours d'expérience")}</h2>
          <p className="section-sub">{t("Témoignages et métriques réelles d'étudiants")}</p>
        </Reveal>

        <Reveal className="testimonials__deck">
          <StackedDeck label={t('Témoignages')} items={cards.map((c, i) => (
            <div key={c.name + i} className="testimonial is-visible">
              <div className="testimonial__stars" aria-label={t('{n} étoiles sur 5', { n: c.rating })}>
                {Array.from({ length: 5 }).map((_, s) => (
                  <Star key={s} size={20} style={{ animationDelay: `${i * 120 + s * 70}ms`, opacity: s < c.rating ? 1 : 0.25 }} />
                ))}
              </div>
              <blockquote>« {t(c.quote)} »</blockquote>
              <div className="testimonial__who">
                <span className="testimonial__avatar" aria-hidden="true">{initials(c.name)}</span>
                <div><strong>{c.name}</strong><span>{t(c.role)}</span></div>
              </div>
            </div>
          ))} />
        </Reveal>
      </div>
    </section>
  )
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('')
}
