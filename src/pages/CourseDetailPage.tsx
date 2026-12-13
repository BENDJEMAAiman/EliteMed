import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckSquare,
  Clock,
  PlayCircle,
} from '../components/ui/Icons'
import { LEVEL_BADGES } from '../data/formations'
import { useResolvedCourse } from '../hooks/useResolvedCourse'
import { formatPrice } from '../lib/enrollments'
import '../styles/home.css'
import './CourseDetailPage.css'

export default function CourseDetailPage() {
  const { faculty: facultyKey, courseId } = useParams()
  const { resolved, loading, error } = useResolvedCourse(facultyKey, courseId)
  const [paymentMode, setPaymentMode] = useState('baridimob')

  useEffect(() => {
    document.title = resolved
      ? `${resolved.course.title} — EliteMed`
      : 'Formation introuvable — EliteMed'
  }, [resolved])

  if (loading) {
    return <main className="coming-soon"><p role="status">Chargement de la formation…</p></main>
  }

  if (!resolved) {
    return (
      <>
        <Navbar />
        <main className="coming-soon">
          <h1 className="section-title section-title--xl">Formation introuvable</h1>
          <p className="section-sub">{error || 'Ce module n’existe pas, est masqué ou a été déplacé.'}</p>
          <Link to="/medecine" className="link-arrow">← Retour aux formations</Link>
        </main>
        <Footer />
      </>
    )
  }

  const { faculty, course, price, accessDays, items, outlineError } = resolved

  const joinPath = `/${faculty.key}/${course.id}/rejoindre`

  return (
    <>
      <Navbar />
      <main className="course-detail">
        <div className="container">
          <Link to={`/${faculty.key}`} className="course-detail__back">
            <ArrowLeft size={16} />
            Retour aux formations
          </Link>

          <div className="course-detail__grid">
            {/* Colonne principale : description, métriques, acquis et programme */}
            <div className="course-detail__main">
              <div className="course-detail__badges">
                <span className="course-detail__pill">
                  {[course.yearLabel, faculty.name].filter(Boolean).join(' • ').toUpperCase()}
                </span>
                {course.level && <span className="course-detail__level">{LEVEL_BADGES[course.level]}</span>}
              </div>

              <h1>{course.title}</h1>
              {course.text && <p className="course-detail__overview">{course.text}</p>}

              <div className="course-detail__metrics">
                <div className="metric-box">
                  <Clock size={16} />
                  <span>Durée d’accès</span>
                  <strong>{accessDays} jours</strong>
                </div>
                {!outlineError && <div className="metric-box">
                  <BookOpen size={16} />
                  <span>Ressources</span>
                  <strong>{items.length}</strong>
                </div>}
              </div>

              {outlineError && <p role="alert">Le programme est temporairement indisponible.</p>}
              {items.length > 0 && <section className="detail-card">
                <div className="detail-card__head">
                  <h2>Programme du module</h2>
                </div>

                <ul className="syllabus-list">
                  {items.map((item) => (
                    <li key={item.id} className="syllabus-item">
                      <div className="syllabus-item__left">
                        {item.kind === 'exam' || item.kind === 'qcm' ? <CheckSquare size={18} />
                          : item.media_type === 'video' ? <PlayCircle size={18} /> : <BookOpen size={18} />}
                        <strong>{item.title}</strong>
                      </div>
                      <span className="syllabus-item__meta">{item.media_type.toUpperCase()}</span>
                    </li>
                  ))}
                </ul>
              </section>}
            </div>

            {/* Colonne droite : carte tarifaire fixe au scroll */}
            <aside className="course-detail__aside">
              <div className="pricing-card">
                <span className="pricing-card__badge">Tarif étudiant</span>
                <div className="pricing-card__price">{formatPrice(price)}</div>
                <p className="pricing-card__period">
                  Accès pendant {accessDays} jours à compter de la validation du paiement
                </p>

                <div className="pricing-card__field">
                  <label htmlFor="payment-mode">Mode de paiement</label>
                  <select
                    id="payment-mode"
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value)}
                  >
                    <option value="baridimob">BaridiMob</option>
                    <option value="ccp">Virement CCP</option>
                    <option value="cash">Espèces</option>
                  </select>
                </div>

                <Link
                  to={joinPath}
                  state={{ paymentMode }}
                  className="pricing-card__cta"
                >
                  S&apos;inscrire à cette formation
                  <ArrowRight size={16} />
                </Link>
              </div>
            </aside>
          </div>
        </div>

        {/* Bandeau d'appel à l'action en bas de page */}
        <section className="course-detail__banner">
          <div className="container course-detail__banner-inner">
            <h2>Prêt à commencer votre parcours d&apos;apprentissage ?</h2>
            <p>
              Rejoignez des milliers d&apos;étudiants en sciences de la santé qui ont déjà
              renforcé leurs connaissances médicales avec nos formations conçues par des experts.
            </p>
            <div className="course-detail__banner-actions">
              <Link to={joinPath} state={{ paymentMode }} className="btn btn--light">
                S&apos;inscrire à cette Formation
                <ArrowRight size={16} />
              </Link>
              <Link to={`/${faculty.key}`} className="btn btn--outline">
                Parcourir d&apos;Autres Formations
              </Link>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  )
}
