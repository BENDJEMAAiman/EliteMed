import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import HomePage from './pages/HomePage'
import AuthPage from './pages/AuthPage'
import ResetPasswordPage from './pages/ResetPasswordPage'
import ComingSoonPage from './pages/ComingSoonPage'
import DashboardPage from './pages/DashboardPage'
import FormationPage from './pages/FormationPage'
import CourseDetailPage from './pages/CourseDetailPage'
import JoinFormationPage from './pages/JoinFormationPage'
import PaymentPage from './pages/PaymentPage'
import FormationContentPage from './pages/FormationContentPage'
import AdminDashboardPage from './pages/AdminDashboardPage'
import AdminStudioPage from './pages/AdminStudioPage'
import AdminCatalogPage from './pages/AdminCatalogPage'
import RequireAdmin from './components/auth/RequireAdmin'
import { useAuth } from './hooks/useAuth'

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
    <>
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
      <Route
        path="/:faculty/:courseId/rejoindre"
        element={
          <ProtectedRoute>
            <JoinFormationPage />
          </ProtectedRoute>
        }
      />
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
      <Route path="/tableau-de-bord" element={<Navigate to="/dashboard" replace />} />
      <Route path="/formations" element={<ComingSoonPage title="Formations" />} />
      <Route path="/a-propos" element={<ComingSoonPage title="À Propos" />} />
      <Route path="*" element={<ComingSoonPage title="Page introuvable" />} />
    </Routes>
    </>
  )
}
