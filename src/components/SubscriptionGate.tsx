import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { useSubscription } from '@/hooks/useSubscription'

export function SubscriptionGate() {
  const { loading: authLoading, isClearing } = useAuth()
  const { loading, isActive, subscription } = useSubscription()

  // Wait for auth AND subscription to resolve before making any access decision.
  // ProtectedLayout already blocks until both are ready, but this guard is a
  // belt-and-suspenders defence against any future route-structure changes.
  if (authLoading || isClearing || loading) {
    return (
      <div className="min-h-screen bg-bg-primary flex items-center justify-center flex-1">
        <div className="w-8 h-8 border-2 border-accent-primary border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (!isActive) {
    console.warn(
      '[SubscriptionGate] → redirecting to /subscribe | status:', subscription?.status ?? null,
      '| trial_end:', subscription?.trial_end ?? null,
      '| isActive:', isActive,
    )
    return <Navigate to="/subscribe" replace />
  }

  return <Outlet />
}
