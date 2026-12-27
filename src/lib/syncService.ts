import { supabase } from './supabase'
import {
  getSyncOpsForUser, updateSyncOp, removeSyncOp, enqueueSyncOp,
  cacheAll, getCached, getCachedBySession, getDB,
  clearSyncOpsForUser,
  type SyncOperation,
} from './localDB'
import type { LapTime } from '@/types'

async function getCurrentUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getSession()
  return data.session?.user?.id ?? null
}

function isOnline(): boolean {
  return navigator.onLine
}

function isNetworkErr(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e)
  return msg.includes('Failed to fetch') || msg.includes('NetworkError') || msg.includes('network')
}

// ── Setup saves ──────────────────────────────────────────────────────────────

export async function saveSetupChange(
  sessionId: string,
  setupId: string | null,
  patch: Record<string, unknown>
): Promise<string> {
  const userId = await getCurrentUserId()
  if (!userId) throw new Error('Not authenticated')

  const id = setupId ?? crypto.randomUUID()

  if (isOnline()) {
    const { data, error } = setupId
      ? await supabase.from('setups').update(patch).eq('id', setupId).select().single()
      : await supabase.from('setups').insert({ id, session_id: sessionId, ...patch }).select().single()

    if (error) {
      const msg = error.message ?? ''
      const isNet = msg.includes('Failed to fetch') || msg.includes('NetworkError') || msg.includes('network')
      if (!isNet) throw new Error(error.message)
      // Network error — fall through to queue
    } else if (data) {
      void cacheAll('setups', [data as Record<string, unknown>])
      return (data as { id: string }).id
    }
  }
  const record = { id, session_id: sessionId, ...patch }

  if (setupId) {
    const cached = await getCachedBySession('setups', sessionId)
    const existing = cached[0] ?? {}
    void cacheAll('setups', [{ ...existing, ...patch, id: setupId, session_id: sessionId }])
    // If the setup row hasn't been uploaded yet (pending INSERT in queue), fold the patch into
    // that INSERT so only one operation reaches the database — eliminates the INSERT+UPDATE gap
    const allOps = await getSyncOpsForUser(userId)
    const pendingInsert = allOps.find(
      op => op.table === 'setups' && op.type === 'insert' && (op.data as { id: string }).id === setupId && !op.failed
    )
    if (pendingInsert) {
      await updateSyncOp(pendingInsert.id, { data: { ...pendingInsert.data, ...patch } })
    } else {
      await enqueueSyncOp({ user_id: userId, table: 'setups', type: 'update', data: { id: setupId, ...patch } })
    }
  } else {
    void cacheAll('setups', [record as Record<string, unknown>])
    await enqueueSyncOp({ user_id: userId, table: 'setups', type: 'insert', data: record as Record<string, unknown> })
  }
  return id
}

// ── Lap operations ────────────────────────────────────────────────────────────

export async function addLapOp(
  sessionId: string,
  lapMs: number,
  notes: string | null,
  currentLapTimes: LapTime[]
): Promise<LapTime> {
  const userId = await getCurrentUserId()
  if (!userId) throw new Error('Not authenticated')

  const nextNum = currentLapTimes.length > 0 ? Math.max(...currentLapTimes.map(l => l.lap_number)) + 1 : 1
  const bestMs = currentLapTimes.length > 0 ? Math.min(lapMs, ...currentLapTimes.map(l => l.lap_time_ms)) : lapMs
  const totalLaps = nextNum
  const lapId = crypto.randomUUID()

  if (isOnline()) {
    const { data: lapRow, error: lapErr } = await supabase
      .from('lap_times')
      .insert({ id: lapId, session_id: sessionId, lap_number: nextNum, lap_time_ms: lapMs, notes })
      .select()
      .single()

    if (!lapErr && lapRow) {
      await supabase.from('sessions').update({ best_lap_time_ms: bestMs, total_laps: totalLaps }).eq('id', sessionId)
      void cacheAll('lap_times', [lapRow as Record<string, unknown>])
      const sessCached = await getCached('sessions')
      const sess = sessCached.find(s => s.id === sessionId)
      if (sess) void cacheAll('sessions', [{ ...sess, best_lap_time_ms: bestMs, total_laps: totalLaps }])
      return lapRow as LapTime
    }
  }

  const newLap: LapTime = { id: lapId, session_id: sessionId, lap_number: nextNum, lap_time_ms: lapMs, notes }

  void cacheAll('lap_times', [newLap as unknown as Record<string, unknown>])
  const sessCached = await getCached('sessions')
  const sess = sessCached.find(s => s.id === sessionId)
  if (sess) void cacheAll('sessions', [{ ...sess, best_lap_time_ms: bestMs, total_laps: totalLaps }])

  await enqueueSyncOp({
    user_id: userId, table: 'lap_times', type: 'insert',
    data: { id: lapId, session_id: sessionId, lap_number: nextNum, lap_time_ms: lapMs, notes },
  })
  // Fold session stat update into a pending session INSERT to avoid INSERT+UPDATE gap
  const sessOps = await getSyncOpsForUser(userId)
  const pendingSessInsert = sessOps.find(
    op => op.table === 'sessions' && op.type === 'insert' && (op.data as { id: string }).id === sessionId && !op.failed
  )
  if (pendingSessInsert) {
    await updateSyncOp(pendingSessInsert.id, { data: { ...pendingSessInsert.data, best_lap_time_ms: bestMs, total_laps: totalLaps } })
  } else {
    await enqueueSyncOp({
      user_id: userId, table: 'sessions', type: 'update',
      data: { id: sessionId, best_lap_time_ms: bestMs, total_laps: totalLaps },
    })
  }

  return newLap
}

export async function deleteLapOp(
  lapId: string,
  sessionId: string,
  currentLapTimes: LapTime[]
): Promise<void> {
  const userId = await getCurrentUserId()
  if (!userId) throw new Error('Not authenticated')

  const ops = await getSyncOpsForUser(userId)
  const pendingInsert = ops.find(
    op => op.table === 'lap_times' && op.type === 'insert' && (op.data as { id: string }).id === lapId
  )

  if (pendingInsert) {
    await removeSyncOp(pendingInsert.id)
    const remaining = currentLapTimes.filter(l => l.id !== lapId)
    const bestMs = remaining.length > 0 ? Math.min(...remaining.map(l => l.lap_time_ms)) : null
    const totalLaps = remaining.length

    const db = await getDB()
    const tx = db.transaction('lap_times', 'readwrite')
    await tx.store.delete(lapId)
    await tx.done

    const sessCached = await getCached('sessions')
    const sess = sessCached.find(s => s.id === sessionId)
    if (sess) void cacheAll('sessions', [{ ...sess, best_lap_time_ms: bestMs, total_laps: totalLaps }])

    const sessOp = ops.find(
      op => op.table === 'sessions' && op.type === 'update' && (op.data as { id: string }).id === sessionId
    )
    if (sessOp) {
      await updateSyncOp(sessOp.id, { data: { ...sessOp.data, best_lap_time_ms: bestMs, total_laps: totalLaps } })
    } else {
      await enqueueSyncOp({
        user_id: userId, table: 'sessions', type: 'update',
        data: { id: sessionId, best_lap_time_ms: bestMs, total_laps: totalLaps },
      })
    }
    return
  }

  const remaining = currentLapTimes.filter(l => l.id !== lapId)
  const bestMs = remaining.length > 0 ? Math.min(...remaining.map(l => l.lap_time_ms)) : null
  const totalLaps = remaining.length

  if (isOnline()) {
    await supabase.from('lap_times').delete().eq('id', lapId)
    const sorted = remaining.sort((a, b) => a.lap_number - b.lap_number)
    for (let i = 0; i < sorted.length; i++) {
      await supabase.from('lap_times').update({ lap_number: i + 1 }).eq('id', sorted[i].id)
    }
    await supabase.from('sessions').update({ best_lap_time_ms: bestMs, total_laps: totalLaps }).eq('id', sessionId)
    const db = await getDB()
    const tx = db.transaction('lap_times', 'readwrite')
    await tx.store.delete(lapId)
    await tx.done
    const sessCached = await getCached('sessions')
    const sess = sessCached.find(s => s.id === sessionId)
    if (sess) void cacheAll('sessions', [{ ...sess, best_lap_time_ms: bestMs, total_laps: totalLaps }])
    return
  }

  const db = await getDB()
  const tx = db.transaction('lap_times', 'readwrite')
  await tx.store.delete(lapId)
  await tx.done

  const sessCached = await getCached('sessions')
  const sess = sessCached.find(s => s.id === sessionId)
  if (sess) void cacheAll('sessions', [{ ...sess, best_lap_time_ms: bestMs, total_laps: totalLaps }])

  await enqueueSyncOp({ user_id: userId, table: 'lap_times', type: 'delete', data: { id: lapId } })
  await enqueueSyncOp({
    user_id: userId, table: 'sessions', type: 'update',
    data: { id: sessionId, best_lap_time_ms: bestMs, total_laps: totalLaps },
  })
}

// ── Queue management ──────────────────────────────────────────────────────────

export async function getPendingCountForUser(userId: string): Promise<number> {
  const ops = await getSyncOpsForUser(userId)
  return ops.length
}

export { clearSyncOpsForUser as clearQueueForUser }

export async function retryOp(opId: string): Promise<void> {
  networkFlushFailures = 0
  await updateSyncOp(opId, { failed: false, error: undefined, retries: 0 })
}

// ── Flush ─────────────────────────────────────────────────────────────────────

function coalesceOps(ops: SyncOperation[]): SyncOperation[] {
  const toDelete = new Set<string>()

  // First pass: build insert map so updates can be folded in
  const insertByKey = new Map<string, SyncOperation>()
  for (const op of ops) {
    if (op.type !== 'insert') continue
    const id = (op.data as Record<string, unknown>).id as string
    insertByKey.set(`${op.table}:${id}`, op)
  }

  // Second pass: merge updates — into the insert if present, else into previous update
  const updateByKey = new Map<string, SyncOperation>()
  for (const op of ops) {
    if (op.type !== 'update') continue
    const key = `${op.table}:${(op.data as Record<string, unknown>).id as string}`
    const ins = insertByKey.get(key)
    if (ins) {
      // Fold update patch into the insert so only one op reaches the DB
      const { id: _id, ...patch } = op.data as Record<string, unknown>
      insertByKey.set(key, { ...ins, data: { ...ins.data, ...patch } })
      toDelete.add(op.id)
      continue
    }
    const prev = updateByKey.get(key)
    if (prev) {
      updateByKey.set(key, { ...op, data: { ...prev.data, ...op.data } })
      toDelete.add(prev.id)
    } else {
      updateByKey.set(key, op)
    }
  }

  return ops
    .filter(op => !toDelete.has(op.id))
    .map(op => {
      const key = `${op.table}:${(op.data as Record<string, unknown>).id as string}`
      if (op.type === 'insert') return insertByKey.get(key) ?? op
      if (op.type === 'update') return updateByKey.get(key) ?? op
      return op
    })
}

// Backoff delays in ms for consecutive network-error flush attempts
const BACKOFF_MS = [2_000, 5_000, 15_000, 30_000]
let networkFlushFailures = 0
let retryTimer: ReturnType<typeof setTimeout> | null = null
let flushing = false

function scheduleRetryFlush(userId: string): void {
  if (retryTimer !== null) clearTimeout(retryTimer)
  const delay = BACKOFF_MS[Math.min(networkFlushFailures - 1, BACKOFF_MS.length - 1)]
  retryTimer = setTimeout(() => {
    retryTimer = null
    if (navigator.onLine) void flushQueueForUser(userId)
  }, delay)
}

export async function flushQueueForUser(userId: string): Promise<void> {
  if (flushing) return
  flushing = true
  if (retryTimer !== null) { clearTimeout(retryTimer); retryTimer = null }

  try {
    const allOps = await getSyncOpsForUser(userId)
    const pending = allOps
      .filter(op => !op.failed)
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
    if (pending.length === 0) return

    const coalesced = coalesceOps(pending)
    const originalIds = new Set(pending.map(op => op.id))
    const coalescedIds = new Set(coalesced.map(op => op.id))
    for (const id of originalIds) {
      if (!coalescedIds.has(id)) await removeSyncOp(id)
    }

    // Session INSERT IDs still in the queue (pending or failed).
    // Setup and lap ops whose session_id is in this set must wait until the
    // session INSERT has been uploaded — otherwise the RLS policy blocks them.
    const sessionInsertIds = new Set(
      allOps
        .filter(op => op.table === 'sessions' && op.type === 'insert')
        .map(op => (op.data as Record<string, unknown>).id as string)
    )

    let hitNetworkError = false

    for (const op of coalesced) {
      // Respect dependency: skip if this op's parent session INSERT hasn't landed yet
      const depSessionId = (op.data as Record<string, unknown>).session_id as string | undefined
      if (depSessionId && sessionInsertIds.has(depSessionId)) continue

      try {
        await executeOp(op)
        await removeSyncOp(op.id)
        // Session uploaded — its dependents may now run on the next iteration
        if (op.table === 'sessions' && op.type === 'insert') {
          sessionInsertIds.delete((op.data as Record<string, unknown>).id as string)
        }
      } catch (err) {
        if (isNetworkErr(err)) {
          hitNetworkError = true
          // Leave op pending (do not mark failed). Stop processing — dependent ops
          // will be blocked in the next flush by sessionInsertIds.
          break
        }
        // Permanent failure — mark and continue, but keep dependents blocked
        const message = err instanceof Error ? err.message : String(err)
        await updateSyncOp(op.id, { failed: true, error: message, retries: (op.retries ?? 0) + 1 })
      }
    }

    if (hitNetworkError) {
      networkFlushFailures++
      window.dispatchEvent(new CustomEvent('kc-sync-queue-change'))
      scheduleRetryFlush(userId)
    } else {
      networkFlushFailures = 0
    }
  } finally {
    flushing = false
  }
}

async function executeOp(op: SyncOperation): Promise<void> {
  const { table, type, data } = op
  const id = (data as Record<string, unknown>).id as string

  if (type === 'insert') {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await supabase.from(table as any).insert(data)
    if (error) {
      if (error.code === '23505') return  // duplicate key — row already inserted, treat as success
      throw new Error(error.message)
    }
  } else if (type === 'update') {
    const { id: _id, ...patch } = data as Record<string, unknown>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await supabase.from(table as any).update(patch).eq('id', id)
    if (error) throw new Error(error.message)
  } else if (type === 'delete') {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await supabase.from(table as any).delete().eq('id', id)
    if (error) throw new Error(error.message)
  }
}
