import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fetchCurrentEntitlements, fetchEnrollments, revokeAccess, updateEnrollmentStatus,
  type Enrollment, type Entitlement, type ReviewDecision } from '../lib/enrollments'

export function useEnrollments() {
  const [items, setItems] = useState<Enrollment[]>([])
  const [access, setAccess] = useState<Entitlement[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const revision = useRef(0)

  const invalidate = useCallback(() => ++revision.current, [])
  const refresh = useCallback(async () => {
    const attempt = invalidate()
    const [orders, rights] = await Promise.all([fetchEnrollments(), fetchCurrentEntitlements()])
    if (attempt !== revision.current) return
    setError(orders.error?.message ?? rights.error?.message ?? '')
    setItems(orders.data)
    setAccess(rights.data)
    setLoading(false)
  }, [invalidate])

  useEffect(() => {
    void refresh()
    const channel = supabase.channel('admin-orders')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'entitlements' }, refresh)
      .subscribe()
    window.addEventListener('focus', refresh)
    return () => {
      invalidate()
      window.removeEventListener('focus', refresh)
      void supabase.removeChannel(channel)
    }
  }, [refresh, invalidate])

  async function setStatus(id: string, status: ReviewDecision, reason: string, days: number | null = null) {
    setBusyId(id)
    const result = await updateEnrollmentStatus(id, status, reason, days)
    if (result.error) setError(result.error.message)
    else await refresh()
    setBusyId(null)
  }
  async function revoke(orderId: string, entitlementId: string, reason: string) {
    setBusyId(orderId)
    const result = await revokeAccess(entitlementId, reason)
    if (result.error) setError(result.error.message)
    else await refresh()
    setBusyId(null)
  }
  return { items, access, loading, error, busyId, setStatus, revoke }
}
