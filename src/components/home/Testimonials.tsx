import { useEffect, useState } from 'react'
import Reveal from '../ui/Reveal'
import { Star } from '../ui/Icons'
import { useT } from '../../i18n/useT'
import { fetchTestimonials } from '../../lib/testimonials'
import StackedDeck from '../ui/StackedDeck'
import EmptyState from '../ui/EmptyState'

interface Card { name: string; role: string; quote: string; rating: number }

/** Témoignages gérés depuis le studio (table testimonials). Aucun texte de secours : sans témoignage, un état vide s'affiche. */
export default function Testimonials() {
  const t = useT()
  const [cards, setCards] = useState<Card[] | null>(null)

  useEffect(() => {
    let active = true
    fetchTestimonials().then(({ data, error }) => {
      if (!active) return
      if (error) { setCards([]); return }
      setCards(data.filter((r) => r.is_published).map((r) => ({ name: r.author_name, role: r.author_role, quote: r.quote, rating: r.rating })))
    })
    return () => { active = false }
  }, [])

  return (
    <section className="testimonials">
      <div className="container">
        <Reveal>
          <h2 className="section-title">{t("Rigueur académique et retours d'expérience")}</h2>
          <p className="section-sub">{t("Témoignages et métriques réelles d'étudiants")}</p>
        </Reveal>

        {cards === null ? null : cards.length === 0 ? (
          <EmptyState compact sticker="reviews" title={t('Aucun témoignage pour l’instant')}
            text={t('Les retours de nos étudiants apparaîtront ici.')} />
        ) : (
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
        )}
      </div>
    </section>
  )
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('')
}
