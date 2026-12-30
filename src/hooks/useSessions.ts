import { useState, useEffect, useCallback } from 'react'
import type { Session } from '@/types'
import { supabase } from '@/lib/supabase'
import { cacheAll, replaceAll, getCached } from '@/lib/localDB'

const SESSION_SELECT = '*, track:tracks(name, country, location), kart:karts(nickname, chassis_type, driver_name, kart_class)'

export function useSessions() {
  const [data, setData] = useState<Session[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [offline, setOffline] = useState(false)

  const fetch = useCallback(async () => {
    setLoading(true)
    // Show cached data immediately while fetching
    const cached = await getCached('sessions')
    if (cached.length > 0) {
      setData(cached as unknown as Session[])
      setLoading(false)
    }

    const result = await supabase
      .from('sessions')
      .select(SESSION_SELECT)
      .order('session_date', { ascending: false })
      .order('created_at', { ascending: true })

    const { data: rows, error: err } = result
    const httpStatus = (result as { status?: number }).status ?? 0

    if (err && (httpStatus === 400 || httpStatus === 404)) {
      console.error('[useSessions] BAD QUERY (schema mismatch) | status:', httpStatus, '| code:', err.code, '| message:', err.message)
    }

    if (err || !rows) {
      setOffline(true)
      if (cached.length === 0) setError('No connection — no cached data available')
    } else {
      setOffline(false)
      setError(null)
      // Keep sessions that are in the local cache but not yet in the DB (pending queue)
      const dbIds = new Set(rows.map(r => r.id))
      const pending = (cached as unknown as Session[]).filter(s => !dbIds.has(s.id))
      setData([...(rows as Session[]), ...pending])
      void replaceAll('sessions', rows as unknown as Record<string, unknown>[])
      if (pending.length > 0) void cacheAll('sessions', pending as unknown as Record<string, unknown>[])
      // Cache setups for all fetched sessions so Load Last Setup works offline
      const sessionIds = rows.map(r => r.id)
      if (sessionIds.length > 0) {
        void supabase
          .from('setups')
          .select('*')
          .in('session_id', sessionIds)
          .then(({ data: fetchedSetups }) => {
            if (fetchedSetups?.length) void cacheAll('setups', fetchedSetups as unknown as Record<string, unknown>[])
          })
      }
    }
    setLoading(false)
  }, [])

  useEffect(() => { void fetch() }, [fetch])

  return { data, loading, error, offline, refetch: fetch }
}

export function useSession(id: string | null) {
  const [data, setData] = useState<Session | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetch = useCallback(async () => {
    if (!id) return
    setLoading(true)
    const { data: row, error: err } = await supabase
      .from('sessions')
      .select(SESSION_SELECT)
      .eq('id', id)
      .single()

    if (err || !row) {
      // Try cache as fallback
      const cached = await getCached('sessions')
      const match = cached.find(s => s.id === id)
      if (match) setData(match as unknown as Session)
      else setError(err?.message ?? 'Not found')
    } else {
      setData(row as Session)
      // Update this session in cache
      void cacheAll('sessions', [row as unknown as Record<string, unknown>])
    }
    setLoading(false)
  }, [id])

  useEffect(() => { void fetch() }, [fetch])

  return { data, loading, error, refetch: fetch }
}
