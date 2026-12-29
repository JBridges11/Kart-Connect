import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import type { Subscription } from '@/types'

// Safely parse a timestamptz string from Supabase/PostgREST.
// PostgREST sends ISO 8601 ("2027-01-27T19:42:55+00:00") but guard against
// the PostgreSQL wire format ("2027-01-27 19:42:55+00") which Safari rejects.
function parseTs(ts: string | null | undefined): Date | null {
  if (!ts) return null
  const d = new Date(ts.replace(' ', 'T').replace(/\+00$/, '+00:00'))
  return isNaN(d.getTime()) ? null : d
}

export function useSubscription() {
  const { user } = useAuth()
  const [subscription, setSubscription] = useState<Subscription | null>(null)
  // Track which user ID we last completed a fetch for.
  // loading is true whenever we have a user we haven't yet fetched for — this
  // prevents a React race where auth resolves (user non-null) in the same render
  // frame that sub.loading is still false (from an earlier null-user early-exit),
  // causing ProtectedLayout to see user+null-subscription and redirect to /subscribe
  // before the fetch has even started.
  const [lastFetchedUserId, setLastFetchedUserId] = useState<string | null>(null)
  const [fetchLoading, setFetchLoading] = useState(false)

  const loading = fetchLoading || (!!user && user.id !== lastFetchedUserId)

  const fetch = useCallback(async () => {
    if (!user) {
      setLastFetchedUserId(null)
      setSubscription(null)
      return
    }
    setFetchLoading(true)

    const { data, error } = await supabase
      .from('subscriptions')
      .select('*')
      .eq('user_id', user.id)
      .single()

    if (error && error.code !== 'PGRST116') {
      console.error('[useSubscription] fetch error:', error)
    }
    // If no row exists the user has never subscribed — leave subscription null
    // so ProtectedLayout redirects them to /subscribe to choose a plan.
    setSubscription(error?.code === 'PGRST116' ? null : data)
    setLastFetchedUserId(user.id)
    setFetchLoading(false)
  }, [user])

  useEffect(() => { void fetch() }, [fetch])

  const isActive =
    subscription?.status === 'active' ||
    (subscription?.status === 'trialing' && (
      // Allow trialing when trial_end is null (Stripe controls expiry via status updates)
      // or when trial_end is in the future. Use parseTs() for safe cross-browser parsing.
      !subscription.trial_end || (parseTs(subscription.trial_end)?.getTime() ?? 0) > Date.now()
    ))

  const trialDaysLeft =
    subscription?.status === 'trialing' && subscription?.trial_end != null
      ? Math.max(0, Math.ceil(
          ((parseTs(subscription.trial_end)?.getTime() ?? 0) - Date.now()) / (1000 * 60 * 60 * 24)
        ))
      : null

  const tier = (isActive ? subscription?.tier : null) ?? null

  return { subscription, loading, isActive, tier, trialDaysLeft, refetch: fetch }
}
