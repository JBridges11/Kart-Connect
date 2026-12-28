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
    // Initial session check — runs while loading=true so the spinner is already showing.
    // We clear stale data HERE (before setLoading(false)) so components never mount
    // with a previous user's localStorage/IndexedDB data.
    void (async () => {
      const { data } = await supabase.auth.getSession()
      const currentId = data.session?.user?.id ?? null
      const storedId = localStorage.getItem(LAST_USER_KEY)

      if (currentId && currentId !== storedId) {
        await clearUserData()
      }

      if (currentId) localStorage.setItem(LAST_USER_KEY, currentId)

      lastUserIdRef.current = currentId
      setSession(data.session)
      setUser(data.session?.user ?? null)
      setLoading(false)
    })()

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, s) => {
      const incomingId = s?.user?.id ?? null

      // Safety net: wipe previous user's cached data before mounting the new user's views.
      // Uses lastUserIdRef for mid-session switches, and falls back to localStorage for
      // the session-expiry case where the ref was reset to null before B signed in.
      const storedPrevId = localStorage.getItem(LAST_USER_KEY)
      const previousId = lastUserIdRef.current ?? storedPrevId
      if (incomingId && previousId && incomingId !== previousId) {
        setIsClearing(true)
        await clearUserData()
        setIsClearing(false)
      }

      // On explicit sign-out, clear cached data (belt-and-suspenders alongside
      // the explicit call in signOut() — also covers token expiry and other tabs).
      if (event === 'SIGNED_OUT') {
        await clearUserData()
      }

      if (incomingId) localStorage.setItem(LAST_USER_KEY, incomingId)
      lastUserIdRef.current = incomingId

      if (event === 'SIGNED_IN' && incomingId) {
        void flushQueueForUser(incomingId)
      }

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
    })

    return () => subscription.unsubscribe()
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
