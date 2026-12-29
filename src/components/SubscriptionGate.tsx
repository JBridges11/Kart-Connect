import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { useSubscription } from '@/hooks/useSubscription'
import { hasActiveAccess } from '@/lib/subscriptionAccess'

export function SubscriptionGate() {
  const { loading: authLoading, isClearing } = useAuth()
  const { loading, subscription, fetchError, retryFetch } = useSubscription()

  if (authLoading || isClearing || loading) {
    return (
      <div className="min-h-screen bg-bg-primary flex items-center justify-center flex-1">
        <div className="w-8 h-8 border-2 border-accent-primary border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  const hasAccess = hasActiveAccess(subscription)

  // Network error and no cached access → show Retry (never redirect to /subscribe on error)
  if (fetchError && !hasAccess) {
    return (
      <div className="min-h-screen bg-bg-primary flex items-center justify-center flex-1 p-6">
        <div className="text-center space-y-3 max-w-xs">
          <p className="font-heading text-sm uppercase tracking-wider text-text-muted font-bold">Connection Error</p>
          <p className="text-text-primary font-semibold">Couldn't check your subscription</p>
          <p className="text-text-muted text-sm">Check your connection and try again.</p>
          <button
            onClick={retryFetch}
            className="mt-2 px-6 py-2.5 bg-accent-primary text-black rounded-lg font-semibold text-sm"
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  // Confirmed successful fetch: no active access → redirect to subscribe
  if (!fetchError && !hasAccess) {
    console.warn(
      '[SubscriptionGate] → redirecting to /subscribe | status:', subscription?.status ?? null,
      '| trial_end:', subscription?.trial_end ?? null,
    )
    return <Navigate to="/subscribe" replace />
  }

  // Has access (live or cached)
  return (
    <>
      {fetchError && (
        <div className="bg-amber-500/20 border-b border-amber-500/30 px-4 py-2 text-center text-xs text-amber-400">
          Using cached subscription — check your connection
        </div>
      )}
      <Outlet />
    </>
  )
}
