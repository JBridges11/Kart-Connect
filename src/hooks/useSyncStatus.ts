import { useState, useEffect, useCallback } from 'react'
import { getSyncOpsForUser, type SyncOperation } from '@/lib/localDB'
import { flushQueueForUser, retryOp } from '@/lib/syncService'
import { useOnlineStatus } from './useOnlineStatus'
import { setPendingCount } from '@/lib/updateReload'

export function useSyncStatus(userId: string | null) {
  const [ops, setOps] = useState<SyncOperation[]>([])
  const [isFlushing, setIsFlushing] = useState(false)
  const isOnline = useOnlineStatus()

  const refresh = useCallback(async () => {
    if (!userId) { setOps([]); return }
    const all = await getSyncOpsForUser(userId)
    setOps(all.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()))
  }, [userId])

  useEffect(() => { void refresh() }, [refresh])

  useEffect(() => {
    const handler = () => void refresh()
    window.addEventListener('kc-sync-queue-change', handler)
    return () => window.removeEventListener('kc-sync-queue-change', handler)
  }, [refresh])

  useEffect(() => {
    if (!isOnline || !userId) return
    // Wait 2 s after coming online before flushing — the network may not be
    // fully stable immediately after the 'online' event fires.
    const timer = setTimeout(() => {
      setIsFlushing(true)
      flushQueueForUser(userId)
        .finally(() => { setIsFlushing(false); void refresh() })
    }, 2_000)
    return () => clearTimeout(timer)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline, userId])

  const flush = useCallback(async () => {
    if (!userId) return
    setIsFlushing(true)
    try { await flushQueueForUser(userId) } finally {
      setIsFlushing(false)
      void refresh()
    }
  }, [userId, refresh])

  const retry = useCallback(async (opId: string) => {
    await retryOp(opId)
    void refresh()
    void flush()
  }, [flush, refresh])

  const pendingCount = ops.filter(o => !o.failed).length
  const failedCount = ops.filter(o => o.failed).length

  useEffect(() => { setPendingCount(pendingCount) }, [pendingCount])

  return { ops, pendingCount, failedCount, isFlushing, refresh, flush, retry }
}
