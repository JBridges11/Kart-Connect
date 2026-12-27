import { useState, useEffect, useCallback } from 'react'
import type { Setup } from '@/types'
import { supabase } from '@/lib/supabase'
import { getCachedBySession, cacheAll } from '@/lib/localDB'

export function useSetup(sessionId: string | null) {
  const [data, setData] = useState<Setup | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetch = useCallback(async () => {
    if (!sessionId) return
    setLoading(true)

    const cached = await getCachedBySession('setups', sessionId)
    if (cached.length > 0) {
      setData(cached[0] as unknown as Setup)
      setLoading(false)
    }

    const { data: row, error: err } = await supabase
      .from('setups')
      .select('*')
      .eq('session_id', sessionId)
      .maybeSingle()

    if (err || row === null) {
      if (cached.length === 0) setError(err?.message ?? null)
    } else {
      setData(row as Setup)
      void cacheAll('setups', [row as unknown as Record<string, unknown>])
    }
    setLoading(false)
  }, [sessionId])

  useEffect(() => { void fetch() }, [fetch])

  return { data, loading, error, refetch: fetch }
}
