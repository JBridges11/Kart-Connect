import { useState } from 'react'
import { useSessions } from './useSessions'

const LIVE_DAYS = 4

export function useLiveSession() {
  const { data: sessions } = useSessions()

  const [endedSessions] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('kc_ended_sessions') ?? '[]') } catch { return [] }
  })

  if (!sessions.length) return null
  const latest = [...sessions].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  )[0]
  if (endedSessions.includes(latest.id)) return null
  const diffDays = (Date.now() - new Date(latest.created_at).getTime()) / (1000 * 60 * 60 * 24)
  return diffDays <= LIVE_DAYS ? latest : null
}
