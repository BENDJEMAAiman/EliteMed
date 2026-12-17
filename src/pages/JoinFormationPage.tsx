import { useState, useEffect, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CloseIcon,
  Mail,
  Phone,
  User,
  UserPlus,
} from '../components/ui/Icons'
import { useAuth } from '../hooks/useAuth'
import { useResolvedCourse } from '../hooks/useResolvedCourse'
import { createEnrollment, formatPrice, STATUS_LABELS, type Enrollment, type PaymentMethod } from '../lib/enrollments'
import '../styles/home.css'
import './JoinFormationPage.css'

export default function JoinFormationPage() {
  const { faculty: facultyKey, courseId } = useParams()
  const { resolved, loading: courseLoading, error: courseError } = useResolvedCourse(facultyKey, courseId)
  const { user } = useAuth()

  // Pré-remplissage depuis le profil connecté si disponible
  const fullName = (user?.user_metadata?.full_name as string | undefined) ?? ''
  const [defaultFirst, ...restName] = fullName.trim().split(/\s+/)

  const [firstName, setFirstName] = useState(defaultFirst ?? '')
  const [lastName, setLastName] = useState(restName.join(' '))
  const email = user?.email ?? ''
  const [phone, setPhone] = useState((user?.user_metadata?.phone as string | undefined) ?? '')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('ccp')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState<Enrollment | null>(null)
  const [showNotice, setShowNotice] = useState(true)

  useEffect(() => {
    document.title = resolved
      ? `Inscription — ${resolved.course.title} — EliteMed`
      : 'Inscription à la formation — EliteMed'
  }, [resolved])

  if (courseLoading) {
    return <main className="coming-soon"><p role="status">Chargement de la formation…</p></main>
  }

  if (!resolved) {
    return (
      <>
        <Navbar />
        <main className="coming-soon">
          <h1 className="section-title section-title--xl">Formation indisponible</h1>
          {courseError && <p className="section-sub">{courseError}</p>}
          <Link to="/medecine" className="link-arrow">← Retour aux formations</Link>
        </main>
        <Footer />
      </>
    )
  }

  const { faculty, course, price, bundleId, accessDays } = resolved

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')


    setSubmitting(true)
    const studentName = `${firstName.trim()} ${lastName.trim()}`.trim()

    if (!user) {
      setError('Veuillez vous connecter pour finaliser votre inscription.')
      setSubmitting(false)
      return
    }

    // Titre, niveau et prix sont fixés côté serveur à partir du catalogue.
    const { data, error: insertError } = await createEnrollment([bundleId], paymentMethod, studentName, phone.trim())

    if (insertError) {
      setError(
        insertError.code === '23505'
          ? 'Vous avez déjà une inscription en cours pour cette formation. Retrouvez-la dans votre tableau de bord.'
          : insertError.message,
      )
      setSubmitting(false)
      return
    }
    if (data) {
      setCreated(data)
      setShowNotice(true)
    }

    setSubmitting(false)
  }

  return (
    <>
      <Navbar />
      <main className="join-page">
        {/* Bandeau supérieur bleu nuit */}
        <section className="join-hero">
          <div className="container join-hero__inner">
            <Link to={`/${faculty.key}/${course.id}`} className="join-hero__back">
              <ArrowLeft size={14} />
              Retour aux Détails de la Formation
            </Link>

            <span className="join-hero__tag">
              <UserPlus size={14} />
              Inscription à la Formation
            </span>

            <h1>Rejoindre EliteMed Formations</h1>
            <p>
              Complétez votre inscription pour <strong>{course.title}</strong> et commencez votre
              parcours médical aujourd&apos;hui
            </p>
          </div>
        </section>

        {/* Formulaire centré chevauchant la bordure dorée */}
        <div className="container join-main">
          {created && showNotice && (
            <div className="join-success" role="status">
              <div className="join-success__icon" aria-hidden="true">
                <Check size={18} />
              </div>
              <div className="join-success__body">
                <div className="join-success__top">
                  <strong>Inscription réussie !</strong>
                  <button
                    type="button"
                    className="join-success__close"
                    aria-label="Fermer"
                    onClick={() => setShowNotice(false)}
                  >
                    <CloseIcon size={16} />
                  </button>
                </div>
                <p>
                  Votre inscription à <strong>{course.title}</strong> a bien été enregistrée. Retrouvez le paiement et votre référence ci-dessous.
                </p>
                <div className="join-success__foot">
                  <span className="join-success__pill">
                    {STATUS_LABELS[created.status]} · {formatPrice(created.price)}
                  </span>
                  <div className="join-success__links">
                    <Link to={`/paiement/${created.id}`} state={{ enrollment: created }}>
                      Finaliser le paiement <ArrowRight size={15} />
                    </Link>
                    <Link to="/dashboard">
                      Voir mes inscriptions <ArrowRight size={15} />
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          )}

          <section className="join-card">
            <div className="join-card__badge" aria-hidden="true">
              <UserPlus size={22} />
            </div>
            <h2>Complétez Votre Inscription</h2>
            <p className="join-card__sub">
              Vous vous inscrivez à : <span>{course.title}</span>
            </p>

            {/* Résumé de la formation */}
            <div className="join-summary">
              <h3>Résumé de la Formation</h3>
              <div className="join-summary__grid">
                <div>
                  <span>Durée d’accès</span>
                  <strong>{accessDays} jours</strong>
                </div>
                <div>
                  <span>Niveau :</span>
                  <strong>
                    {course.yearLabel.toUpperCase()} • {faculty.name.toUpperCase()}
                  </strong>
                </div>
                <div>
                  <span>Prix :</span>
                  <strong className="join-summary__price">{formatPrice(price)}</strong>
                </div>
              </div>
            </div>

            <form className="join-form" onSubmit={handleSubmit}>
              <h3 className="join-form__title">
                <User size={16} />
                Informations Personnelles
              </h3>

              <div className="join-form__row">
                <div className="join-field">
                  <label htmlFor="join-firstname">Prénom *</label>
                  <input
                    id="join-firstname"
                    type="text"
                    placeholder="Yasmine"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    required
                  />
                </div>
                <div className="join-field">
                  <label htmlFor="join-lastname">Nom *</label>
                  <input
                    id="join-lastname"
                    type="text"
                    placeholder="Benali"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="join-field">
                <label htmlFor="join-email">
                  <Mail size={14} /> Adresse Email *
                </label>
                <input
                  id="join-email"
                  type="email"
                  placeholder="yasmine.benali@elitemed.dz"
                  value={email}
                  readOnly
                  required
                />
              </div>

              <div className="join-field">
                <label htmlFor="join-phone">
                  <Phone size={14} /> Numéro de Téléphone *
                </label>
                <input
                  id="join-phone"
                  type="tel"
                  placeholder="+213 558 541 694"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required
                />
              </div>

              <div className="join-field">
                <label htmlFor="join-method">Mode de paiement</label>
                <select id="join-method" value={paymentMethod}
                  onChange={event => setPaymentMethod(event.target.value as PaymentMethod)}>
                  <option value="ccp">CCP</option>
                  <option value="baridimob">BaridiMob</option>
                  <option value="cash">Espèces</option>
                </select>
              </div>

              {error && <p className="join-form__error">{error}</p>}

              <button type="submit" className="join-form__submit" disabled={submitting || Boolean(created)}>
                <UserPlus size={18} />
                {submitting ? 'Enregistrement...' : "Compléter l'Inscription"}
              </button>

              <p className="join-form__note">
                Le contenu est disponible après validation du paiement.
              </p>
            </form>
          </section>
        </div>
      </main>
      <Footer />
    </>
  )
}
