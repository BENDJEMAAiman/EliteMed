import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import AdminMfaGate from './AdminMfaGate'

/** Réserve une page aux administrateurs. */
export default function RequireAdmin({ children }: { children: ReactNode }) {
  const { session, isAdmin, loading } = useAuth()

  if (loading) {
    return (
      <div className="route-loading" role="status" aria-label="Chargement">
        <span className="spinner" />
      </div>
    )
  }
  if (!session) return <Navigate to="/connexion" replace />
  if (!isAdmin) return <Navigate to="/" replace />

  return <AdminMfaGate key={session.user.id} token={session.access_token}>{children}</AdminMfaGate>
}
