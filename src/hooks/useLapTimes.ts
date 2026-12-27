import { useState, useEffect, useCallback, useMemo } from 'react'
import type { LapTime } from '@/types'
import { supabase } from '@/lib/supabase'
import { getCachedBySession, cacheAll } from '@/lib/localDB'

export function useLapTimes(sessionId: string | null) {
  const [data, setData] = useState<LapTime[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetch = useCallback(async () => {
    if (!sessionId) return
    setLoading(true)

    const cached = await getCachedBySession('lap_times', sessionId)
    if (cached.length > 0) {
      setData(cached as unknown as LapTime[])
      setLoading(false)
    }

    const { data: rows, error: err } = await supabase
      .from('lap_times')
      .select('*')
      .eq('session_id', sessionId)
      .order('lap_number')

    if (err || rows === null) {
      if (cached.length === 0) setError(err?.message ?? null)
    } else {
      setData((rows ?? []) as LapTime[])
      void cacheAll('lap_times', rows as unknown as Record<string, unknown>[])
    }
    setLoading(false)
  }, [sessionId])

  useEffect(() => { void fetch() }, [fetch])

  const bestLap = useMemo(() =>
    data.length === 0 ? null : data.reduce((b, l) => l.lap_time_ms < b.lap_time_ms ? l : b),
    [data]
  )

  const averageLapMs = useMemo(() =>
    data.length === 0 ? null : Math.round(data.reduce((s, l) => s + l.lap_time_ms, 0) / data.length),
    [data]
  )

  return { data, loading, error, refetch: fetch, bestLap, averageLapMs }
}
