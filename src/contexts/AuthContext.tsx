import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { User, Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { clearUserData } from '@/lib/clearUserData'
import { flushQueueForUser } from '@/lib/syncService'

// Persists across clearUserData() so we can detect account switches on fresh loads.
// Intentionally NOT in the user-scoped clearing list.
const LAST_USER_KEY = 'kc_last_user_id'

interface AuthContextValue {
  user: User | null
  session: Session | null
  loading: boolean
  /** True while stale data from a previous account is being cleared — render a spinner, not page content. */
  isClearing: boolean
  /**
   * Force a server-authoritative refresh of the user object in context.
   * Call this after operations that change the user's email (or other
   * fields) when you need the context to reflect the new value immediately,
   * rather than waiting for the next onAuthStateChange event to resolve.
   */
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  session: null,
  loading: true,
  isClearing: false,
  refreshUser: async () => {},
})

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [isClearing, setIsClearing] = useState(false)
  // Track the last signed-in user ID so we can detect account switches
  const lastUserIdRef = useRef<string | null>(null)

  useEffect(() => {
    // Rely solely on onAuthStateChange for session initialisation.
    // Previously we also called getSession() in a parallel IIFE, but on iOS
    // Safari that triggers a token-refresh network call: if the refresh fails
    // (background throttling, network hiccup) Supabase fires SIGNED_OUT and
    // wipes the stored token — signing the user out on every reload.
    // onAuthStateChange fires INITIAL_SESSION synchronously from storage, with
    // no network call, so it is safe on all platforms.
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, s) => {
      console.log('[AuthContext] event:', event, '| session:', !!s, '| userId:', s?.user?.id ?? 'none')
      const incomingId = s?.user?.id ?? null

      if (event === 'INITIAL_SESSION') {
        // Page load / refresh. lastUserIdRef is still null here; use
        // localStorage for account-switch detection instead.
        const storedId = localStorage.getItem(LAST_USER_KEY)
        if (incomingId && storedId && incomingId !== storedId) {
          setIsClearing(true)
          await clearUserData()
          setIsClearing(false)
        }
        // Flush any offline ops queued from the previous session.
        if (incomingId) void flushQueueForUser(incomingId)
      } else if (event === 'SIGNED_IN') {
        // Mid-session sign-in (login form, OAuth, MFA). Use the ref first
        // (populated by INITIAL_SESSION), fall back to localStorage for the
        // session-expiry case where the ref was reset to null before B signed in.
        const storedPrevId = localStorage.getItem(LAST_USER_KEY)
        const previousId = lastUserIdRef.current ?? storedPrevId
        if (incomingId && previousId && incomingId !== previousId) {
          setIsClearing(true)
          await clearUserData()
          setIsClearing(false)
        }
        if (incomingId) void flushQueueForUser(incomingId)
      } else if (event === 'SIGNED_OUT') {
        // Covers explicit signOut(), token expiry, and sign-out in another tab.
        // Guard: only clear user data if we were actually signed in. Supabase can
        // fire SIGNED_OUT before INITIAL_SESSION on iOS when a background refresh
        // attempt fails; if lastUserIdRef is still null we haven't confirmed a real
        // session yet and should not wipe anything.
        if (lastUserIdRef.current) {
          await clearUserData()
        }
      }

      if (incomingId) localStorage.setItem(LAST_USER_KEY, incomingId)
      lastUserIdRef.current = incomingId

      if (event === 'USER_UPDATED') {
        // USER_UPDATED fires for any user attribute change (email, password, metadata).
        // The session JWT may still carry the old email claim until the token is
        // refreshed server-side, so call getUser() which always fetches the
        // authoritative record from Supabase — this ensures the new email shows
        // immediately after the confirmation link is clicked.
        const { data } = await supabase.auth.getUser()
        setSession(s)
        setUser(data.user ?? s?.user ?? null)
      } else {
        setSession(s)
        setUser(s?.user ?? null)
      }

      // INITIAL_SESSION is always the very first event — end the loading state here.
      if (event === 'INITIAL_SESSION') setLoading(false)
    })

    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    // On iOS Safari, JS timers are frozen in background tabs, so autoRefreshToken
    // can't fire before the access token expires (~15 min idle sign-out). When the
    // user brings the app back to the foreground, trigger a session validation
    // immediately so Supabase can refresh the token before any API calls fail.
    //
    // Guard: iOS Safari also fires 'visibilitychange' → 'visible' on initial page
    // load (before the page has ever been hidden). Without the wasHidden guard that
    // would call getSession() on every refresh, triggering a network token-refresh
    // that can fail on cold start and cause Supabase to fire SIGNED_OUT.
    let wasHidden = false
    function handleVisibilityChange() {
      if (document.visibilityState === 'hidden') {
        wasHidden = true
      } else if (document.visibilityState === 'visible' && wasHidden) {
        wasHidden = false
        void supabase.auth.getSession()
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange)
  }, [])

  async function refreshUser() {
    const { data } = await supabase.auth.getUser()
    setUser(data.user ?? null)
  }

  return (
    <AuthContext.Provider value={{ user, session, loading, isClearing, refreshUser }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
