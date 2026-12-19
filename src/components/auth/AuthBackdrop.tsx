import type { ReactNode } from 'react'

/** Fond décoratif des pages de connexion : halos, grille de points, tracé ECG, croix et icônes médicales au trait. */

const ICONS: Record<string, ReactNode> = {
  stetho: <><path d="M6 3v6a5 5 0 0 0 10 0V3" /><path d="M11 14v2a5 5 0 0 0 10 0v-3" /><circle cx="21" cy="11" r="2" /><path d="M4 3h4M14 3h4" /></>,
  dna: <><path d="M7 2c0 6 10 8 10 14s-4 6-4 6" /><path d="M17 2c0 6-10 8-10 14s4 6 4 6" /><path d="M8.5 6h7M9 10h6M9 14h6M8.5 18h7" /></>,
  molecule: <><circle cx="12" cy="12" r="2.5" /><circle cx="4" cy="6" r="2" /><circle cx="20" cy="6" r="2" /><circle cx="12" cy="21" r="2" /><path d="M10 11 5.6 7.2M14 11l4.4-3.8M12 14.5V19" /></>,
  pill: <><rect x="2" y="8" width="20" height="8" rx="4" transform="rotate(-35 12 12)" /><path d="m9.5 8.5 5 7" /></>,
  heart: <path d="M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11z" />,
  flask: <><path d="M9 2h6M10 2v7L4.5 19A2 2 0 0 0 6.3 22h11.4a2 2 0 0 0 1.8-3L14 9V2" /><path d="M7 15h10" /></>,
  micro: <><path d="M6 21h12M9 18h6M12 18v-3" /><path d="M14 15a6 6 0 0 0 4-10" /><rect x="8" y="3" width="4" height="9" rx="1" transform="rotate(-20 10 7)" /></>,
  book: <><path d="M4 4h6a3 3 0 0 1 2 1v15a3 3 0 0 0-2-1H4z" /><path d="M20 4h-6a3 3 0 0 0-2 1v15a3 3 0 0 1 2-1h6z" /></>,
  tooth: <path d="M7 3c-3 0-4 3-3 6s1 5 2 9c.5 2 2 3 2.5 0S10 14 12 14s2.5 1 3.5 4 2 2 2.5 0c1-4 1-6 2-9s0-6-3-6c-2 0-3 1-5 1S9 3 7 3z" />,
}

// [icône, left, top, taille, rotation]
const PLACED: [string, string, string, number, number][] = [
  ['stetho', '22%', '9%', 54, -14], ['dna', '4%', '42%', 64, 12], ['molecule', '25%', '58%', 50, 0],
  ['pill', '20%', '86%', 40, 25], ['book', '3%', '90%', 38, -8], ['heart', '30%', '30%', 30, -10],
  ['micro', '74%', '30%', 52, 8], ['flask', '92%', '44%', 44, -12], ['tooth', '70%', '88%', 38, 10],
  ['molecule', '88%', '82%', 40, 30], ['dna', '70%', '5%', 40, -25], ['heart', '93%', '24%', 26, 14],
  ['pill', '66%', '62%', 30, -30],
]

export default function AuthBackdrop() {
  return (
    <div className="auth-backdrop" aria-hidden="true">
      <span className="auth-backdrop__aurora auth-backdrop__aurora--blue" />
      <span className="auth-backdrop__aurora auth-backdrop__aurora--cyan" />
      <span className="auth-backdrop__aurora auth-backdrop__aurora--gold" />
      <span className="auth-backdrop__dots" />
      <span className="auth-backdrop__ring auth-backdrop__ring--a" />
      <span className="auth-backdrop__ring auth-backdrop__ring--b" />
      <svg className="auth-backdrop__ecg" viewBox="0 0 1200 200" preserveAspectRatio="none">
        <path d="M0 110 H300 l20 -8 l18 8 H420 l14 -70 l16 140 l14 -100 l12 30 H640 l20 -10 l18 10 H860 l14 -70 l16 140 l14 -100 l12 30 H1200" />
      </svg>
      <svg className="auth-backdrop__ecg auth-backdrop__ecg--faint" viewBox="0 0 1200 200" preserveAspectRatio="none">
        <path d="M0 100 H160 l10 -30 l12 60 l10 -40 H520 l10 -30 l12 60 l10 -40 H900 l10 -30 l12 60 l10 -40 H1200" />
      </svg>
      {[
        ['8%', '14%', 120, -12], ['84%', '10%', 70, 10], ['78%', '68%', 140, 18],
        ['12%', '74%', 80, -20], ['48%', '88%', 56, 6],
      ].map(([left, top, size, rot], i) => (
        <svg key={`c${i}`} className="auth-backdrop__cross" viewBox="0 0 24 24"
          style={{ left: left as string, top: top as string, width: size as number, transform: `rotate(${rot}deg)`, animationDelay: `${i * 1.3}s` }}>
          <path d="M9 2h6v7h7v6h-7v7H9v-7H2V9h7z" />
        </svg>
      ))}
      {PLACED.map(([name, left, top, size, rot], i) => (
        <svg key={`i${i}`} className="auth-backdrop__icon" viewBox="0 0 24 24"
          style={{ left, top, width: size, height: size, transform: `rotate(${rot}deg)`, animationDelay: `${(i % 5) * 1.7}s` }}>
          {ICONS[name]}
        </svg>
      ))}
      {Array.from({ length: 16 }, (_, i) => (
        <span key={`s${i}`} className="auth-backdrop__spark"
          style={{ left: `${(i * 37 + 11) % 100}%`, top: `${(i * 53 + 7) % 100}%`, animationDelay: `${(i % 6) * 0.8}s` }} />
      ))}
    </div>
  )
}
