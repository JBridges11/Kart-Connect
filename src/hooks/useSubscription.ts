import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { hasActiveAccess, getTrialDaysLeft } from '@/lib/subscriptionAccess'
import type { Subscription } from '@/types'

export function useSubscription() {
  const { user } = useAuth()
  const [subscription, setSubscription] = useState<Subscription | null>(null)
  // Track which user ID we last SUCCESSFULLY fetched for.
  // loading stays true while user exists but we haven't yet completed a successful fetch —
  // this prevents a React race where auth resolves (user non-null) in the same render
  // frame that sub.loading is still false (from an earlier null-user early-exit),
  // causing ProtectedLayout to see user+null-subscription and redirect to /subscribe.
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

    if (error) {
      if (error.code === 'PGRST116') {
        // No row — user has no subscription yet
        setSubscription(null)
        setLastFetchedUserId(user.id)
      } else {
        // Network/server error: log it but DO NOT update lastFetchedUserId.
        // Keeping lastFetchedUserId !== user.id means loading stays true and
        // the gate shows a spinner instead of redirecting. The effect will
        // retry on the next render cycle.
        console.error('[useSubscription] fetch error:', error)
      }
    } else {
      setSubscription(data)
      setLastFetchedUserId(user.id)
    }

    setFetchLoading(false)
  }, [user])

  useEffect(() => { void fetch() }, [fetch])

  const isActive = hasActiveAccess(subscription)
  const trialDaysLeft = getTrialDaysLeft(subscription)
  const tier = (isActive ? subscription?.tier : null) ?? null

  return { subscription, loading, isActive, tier, trialDaysLeft, refetch: fetch }
}
