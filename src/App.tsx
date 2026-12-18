import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'
import HomePage from './pages/HomePage'
import AuthPage from './pages/AuthPage'
import ResetPasswordPage from './pages/ResetPasswordPage'
import NotFoundPage from './pages/NotFoundPage'
import FormationPage from './pages/FormationPage'
import CourseDetailPage from './pages/CourseDetailPage'
import RequireAdmin from './components/auth/RequireAdmin'
import { useAuth } from './hooks/useAuth'

// Pages réservées aux comptes connectés : chargées à la demande pour alléger la page d'accueil.
const DashboardPage = lazy(() => import('./pages/DashboardPage'))
const PaymentPage = lazy(() => import('./pages/PaymentPage'))
const FormationContentPage = lazy(() => import('./pages/FormationContentPage'))
const AdminDashboardPage = lazy(() => import('./pages/AdminDashboardPage'))
const AdminStudioPage = lazy(() => import('./pages/AdminStudioPage'))
const AdminCatalogPage = lazy(() => import('./pages/AdminCatalogPage'))
const AdminContentPage = lazy(() => import('./pages/AdminContentPage'))
const AdminUsersPage = lazy(() => import('./pages/AdminUsersPage'))
const AdminSupportPage = lazy(() => import('./pages/AdminSupportPage'))
const AdminReviewsPage = lazy(() => import('./pages/AdminReviewsPage'))
const AdminTestimonialsPage = lazy(() => import('./pages/AdminTestimonialsPage'))
const AdminJournalPage = lazy(() => import('./pages/AdminJournalPage'))
const ProfilePage = lazy(() => import('./pages/ProfilePage'))
const CartPage = lazy(() => import('./pages/CartPage'))
const SupportPage = lazy(() => import('./pages/SupportPage'))
const ReceiptPage = lazy(() => import('./pages/ReceiptPage'))
const ViewerPage = lazy(() => import('./pages/ViewerPage'))
const InvitePage = lazy(() => import('./pages/InvitePage'))
const AllCoursesPage = lazy(() => import('./pages/AllCoursesPage'))
const AboutPage = lazy(() => import('./pages/AboutPage'))

const pageLoading = (
  <div className="route-loading" role="status" aria-label="Chargement">
    <span className="spinner" />
  </div>
)

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { session, loading } = useAuth()
  const location = useLocation()
  if (loading) return null
  // On mémorise la page demandée : après connexion, l'étudiant y revient.
  if (!session) return <Navigate to="/connexion" replace state={{ from: location.pathname }} />
  return <>{children}</>
}

export default function App() {
  return (
    <Suspense fallback={pageLoading}>
    <Routes>
      <Route path="/" element={<HomePage />} />

      {/* Auth : une seule page, trois vues */}
      <Route path="/connexion" element={<AuthPage key="login" initialPage="login" />} />
      <Route path="/inscription" element={<AuthPage key="signup" initialPage="signup" />} />
      <Route
        path="/mot-de-passe-oublie"
        element={<AuthPage key="forgot" initialPage="forgot" />}
      />
      <Route path="/reinitialiser-mot-de-passe" element={<ResetPasswordPage />} />

      {/* Dashboard (protégé) */}
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <DashboardPage />
          </ProtectedRoute>
        }
      />

      {/* Pages à venir */}
      {/* Catalogues par faculté */}
      <Route path="/medecine" element={<FormationPage key="medecine" faculty="medecine" />} />
      <Route path="/pharmacie" element={<FormationPage key="pharmacie" faculty="pharmacie" />} />
      <Route
        path="/medecine-dentaire"
        element={<FormationPage key="dentaire" faculty="medecine-dentaire" />}
      />
      <Route path="/:faculty/:courseId" element={<CourseDetailPage />} />
      {/* Ancienne page d'inscription directe : l'achat passe uniquement par le panier. */}
      <Route path="/:faculty/:courseId/rejoindre" element={<LegacyJoinRedirect />} />
      <Route
        path="/paiement/:enrollmentId"
        element={
          <ProtectedRoute>
            <PaymentPage />
          </ProtectedRoute>
        }
      />
      <Route path="/paiement" element={<Navigate to="/dashboard" replace />} />
      <Route
        path="/contenu/:courseId"
        element={
          <ProtectedRoute>
            <FormationContentPage />
          </ProtectedRoute>
        }
      />
      {/* Espace administrateur */}
      <Route
        path="/admin"
        element={
          <RequireAdmin>
            <AdminStudioPage />
          </RequireAdmin>
        }
      />
      <Route
        path="/admin/inscriptions"
        element={
          <RequireAdmin>
            <AdminDashboardPage />
          </RequireAdmin>
        }
      />
      <Route
        path="/admin/catalogue"
        element={
          <RequireAdmin>
            <AdminCatalogPage />
          </RequireAdmin>
        }
      />
      <Route path="/admin/contenu/:bundleId" element={<RequireAdmin><AdminContentPage /></RequireAdmin>} />
      <Route path="/admin/comptes" element={<RequireAdmin><AdminUsersPage /></RequireAdmin>} />
      <Route path="/admin/support" element={<RequireAdmin><AdminSupportPage /></RequireAdmin>} />
      <Route path="/admin/avis" element={<RequireAdmin><AdminReviewsPage /></RequireAdmin>} />
      <Route path="/admin/temoignages" element={<RequireAdmin><AdminTestimonialsPage /></RequireAdmin>} />
      <Route path="/admin/journal" element={<RequireAdmin><AdminJournalPage /></RequireAdmin>} />
      <Route path="/admin/invitation" element={<ProtectedRoute><InvitePage /></ProtectedRoute>} />
      <Route path="/profil" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
      <Route path="/support" element={<ProtectedRoute><SupportPage /></ProtectedRoute>} />
      <Route path="/recu/:orderId" element={<ProtectedRoute><ReceiptPage /></ProtectedRoute>} />
      <Route path="/lecture/:courseId/:assetId" element={<ProtectedRoute><ViewerPage /></ProtectedRoute>} />
      <Route path="/panier" element={<CartPage />} />
      <Route path="/tableau-de-bord" element={<Navigate to="/dashboard" replace />} />
      <Route path="/formations" element={<AllCoursesPage />} />
      <Route path="/a-propos" element={<AboutPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
    </Suspense>
  )
}

/** Les anciens liens « /rejoindre » renvoient vers la fiche de la formation (achat via le panier). */
function LegacyJoinRedirect() {
  const { faculty, courseId } = useParams()
  return <Navigate to={`/${faculty}/${courseId}`} replace />
}
