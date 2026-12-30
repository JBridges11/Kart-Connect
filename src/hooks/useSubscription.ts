import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { hasActiveAccess, getTrialDaysLeft } from '@/lib/subscriptionAccess'
import type { Subscription } from '@/types'

const CACHE_KEY = (uid: string) => `kc_sub_${uid}`
const MAX_RETRIES = 3
const TIMEOUT_MS = 8000
const BACKOFF_MS = [0, 1000, 2000] // delay before attempt 0, 1, 2

function readCache(userId: string): Subscription | null | undefined {
  try {
    const raw = localStorage.getItem(CACHE_KEY(userId))
    if (raw === null) return undefined // nothing cached
    if (raw === 'null') return null    // cached "no subscription"
    return JSON.parse(raw) as Subscription
  } catch {
    return undefined
  }
}

function writeCache(userId: string, sub: Subscription | null) {
  try {
    localStorage.setItem(CACHE_KEY(userId), sub === null ? 'null' : JSON.stringify(sub))
  } catch { /* storage full — ignore */ }
}

async function fetchOnce(userId: string, attempt: number): Promise<{ data: Subscription | null; error: Error | null; retryable: boolean }> {
  const fetchPromise = supabase
    .from('subscriptions')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle()
  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS)
  )
  try {
    const result = await Promise.race([fetchPromise, timeoutPromise])
    if (result.error) {
      const status = (result as { status?: number }).status ?? 0
      const isBadQuery = status === 400 || status === 404
      if (isBadQuery) {
        console.error('[useSubscription] BAD QUERY (not retrying) | status:', status, '| code:', result.error.code, '| message:', result.error.message)
      } else {
        console.log(`[useSubscription] QUERY ERROR attempt ${attempt + 1}:`, result.error.code, result.error.message)
      }
      return { data: null, error: new Error(result.error.message), retryable: !isBadQuery }
    }
    return { data: result.data ?? null, error: null, retryable: true }
  } catch (e) {
    const isTimeout = e instanceof Error && e.message === 'timeout'
    console.log(`[useSubscription] ${isTimeout ? 'TIMEOUT' : 'FETCH ERROR'} attempt ${attempt + 1}:`, e)
    return { data: null, error: e instanceof Error ? e : new Error(String(e)), retryable: true }
  }
}

async function fetchWithRetry(userId: string): Promise<{ data: Subscription | null; error: Error | null }> {
  let lastError: Error | null = null
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    if (BACKOFF_MS[attempt]) {
      await new Promise(r => setTimeout(r, BACKOFF_MS[attempt]))
    }
    const { data, error, retryable } = await fetchOnce(userId, attempt)
    if (!error) return { data, error: null }
    lastError = error
    if (!retryable) break // 400/404 = code bug, don't retry
  }
  return { data: null, error: lastError }
}

export function useSubscription() {
  const { user } = useAuth()
  const [subscription, setSubscription] = useState<Subscription | null>(null)
  const [lastFetchedUserId, setLastFetchedUserId] = useState<string | null>(null)
  const [fetchLoading, setFetchLoading] = useState(false)
  const [fetchError, setFetchError] = useState(false)
  // Prevents a stale effect from updating state after user changes mid-flight
  const abortRef = useRef(false)

  // loading = true while user is set but we haven't resolved their subscription yet
  const loading = fetchLoading || (!!user && user.id !== lastFetchedUserId)

  const doFetch = useCallback(async (uid: string) => {
    abortRef.current = false
    setFetchLoading(true)
    setFetchError(false)

    // Seed from cache immediately so the app feels instant
    const cached = readCache(uid)
    if (cached !== undefined) {
      setSubscription(cached)
    }

    const { data, error } = await fetchWithRetry(uid)
    if (abortRef.current) return // user changed while fetching

    if (!error) {
      console.log('[useSubscription] fetch OK | uid:', uid, '| status:', data?.status ?? null, '| trial_end:', data?.trial_end ?? null)
      writeCache(uid, data)
      setSubscription(data)
      setFetchError(false)
      setLastFetchedUserId(uid)
    } else {
      // All retries failed
      console.warn('[useSubscription] all retries failed | uid:', uid, '| error:', error.message)
      if (cached !== undefined) {
        // Fall back to cache — user can still use the app
        setSubscription(cached)
        setFetchError(true)
      } else {
        // No cache — show error UI (NOT redirect to /subscribe)
        setSubscription(null)
        setFetchError(true)
      }
      // Mark as "resolved" so loading = false (we're done, just errored)
      setLastFetchedUserId(uid)
    }
    setFetchLoading(false)
  }, [])

  const retryFetch = useCallback(() => {
    if (!user) return
    // Reset so loading goes true again
    setLastFetchedUserId(null)
    setFetchError(false)
    void doFetch(user.id)
  }, [user, doFetch])

  useEffect(() => {
    if (!user) {
      abortRef.current = true
      setLastFetchedUserId(null)
      setSubscription(null)
      setFetchError(false)
      return
    }
    // Defer by one event-loop tick so the supabase onAuthStateChange callback
    // has fully exited (releasing the auth mutex) before we make any PostgREST
    // request. Without this, supabase.from().select() can deadlock trying to
    // acquire the auth session lock that the callback still holds.
    const timer = setTimeout(() => { void doFetch(user.id) }, 0)
    return () => { clearTimeout(timer); abortRef.current = true }
  }, [user, doFetch])

  const isActive = hasActiveAccess(subscription)
  const trialDaysLeft = getTrialDaysLeft(subscription)
  const tier = (isActive ? subscription?.tier : null) ?? null

  return { subscription, loading, isActive, tier, trialDaysLeft, fetchError, retryFetch, refetch: retryFetch }
}
