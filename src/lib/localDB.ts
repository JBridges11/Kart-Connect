import { openDB, type DBSchema, type IDBPDatabase } from 'idb'

interface KartConnectDB extends DBSchema {
  sessions:      { key: string; value: Record<string, unknown> }
  karts:         { key: string; value: Record<string, unknown> }
  tracks:        { key: string; value: Record<string, unknown> }
  lap_times:     { key: string; value: Record<string, unknown>; indexes: { by_session: string } }
  setups:        { key: string; value: Record<string, unknown>; indexes: { by_session: string } }
  events:        { key: string; value: Record<string, unknown> }
  race_weekends: { key: string; value: Record<string, unknown> }
  sync_queue:    { key: string; value: SyncOperation }
}

export interface SyncOperation {
  id: string
  user_id: string
  table: string
  type: 'insert' | 'update' | 'delete'
  data: Record<string, unknown>
  created_at: string
  retries: number
  failed: boolean
  error?: string
}

let dbPromise: Promise<IDBPDatabase<KartConnectDB>> | null = null

export function getDB() {
  if (!dbPromise) {
    dbPromise = openDB<KartConnectDB>('kart-connect', 2, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('sessions'))      db.createObjectStore('sessions',      { keyPath: 'id' })
        if (!db.objectStoreNames.contains('karts'))         db.createObjectStore('karts',         { keyPath: 'id' })
        if (!db.objectStoreNames.contains('tracks'))        db.createObjectStore('tracks',        { keyPath: 'id' })
        if (!db.objectStoreNames.contains('events'))        db.createObjectStore('events',        { keyPath: 'id' })
        if (!db.objectStoreNames.contains('race_weekends')) db.createObjectStore('race_weekends', { keyPath: 'id' })
        if (!db.objectStoreNames.contains('sync_queue'))    db.createObjectStore('sync_queue',    { keyPath: 'id' })

        if (!db.objectStoreNames.contains('lap_times')) {
          const lapStore = db.createObjectStore('lap_times', { keyPath: 'id' })
          lapStore.createIndex('by_session', 'session_id')
        }
        if (!db.objectStoreNames.contains('setups')) {
          const setupStore = db.createObjectStore('setups', { keyPath: 'id' })
          setupStore.createIndex('by_session', 'session_id')
        }
      },
    })
  }
  return dbPromise
}

type StoreName = 'sessions' | 'karts' | 'tracks' | 'lap_times' | 'setups' | 'events' | 'race_weekends'

export async function cacheAll(store: StoreName, rows: Record<string, unknown>[]) {
  const db = await getDB()
  const tx = db.transaction(store, 'readwrite')
  await Promise.all(rows.map(r => tx.store.put(r)))
  await tx.done
}

/** Clear the store then write all rows in a single transaction.
 *  Use instead of cacheAll for full-list fetches so stale records from a
 *  previous account are evicted when the new user has fewer (or zero) records.
 */
export async function replaceAll(store: StoreName, rows: Record<string, unknown>[]) {
  const db = await getDB()
  const tx = db.transaction(store, 'readwrite')
  await tx.store.clear()
  await Promise.all(rows.map(r => tx.store.put(r)))
  await tx.done
}

export async function getCached(store: StoreName): Promise<Record<string, unknown>[]> {
  const db = await getDB()
  return db.getAll(store)
}

export async function getCachedBySession(
  store: 'lap_times' | 'setups',
  sessionId: string
): Promise<Record<string, unknown>[]> {
  const db = await getDB()
  return db.getAllFromIndex(store, 'by_session', sessionId)
}

export async function removeCachedItems(store: StoreName, ids: string[]): Promise<void> {
  if (!ids.length) return
  const db = await getDB()
  const tx = db.transaction(store, 'readwrite')
  await Promise.all(ids.map(id => tx.store.delete(id)))
  await tx.done
}

export async function enqueueSyncOp(op: Omit<SyncOperation, 'id' | 'created_at' | 'retries' | 'failed'>) {
  const db = await getDB()
  const full: SyncOperation = {
    ...op,
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
    retries: 0,
    failed: false,
  }
  await db.put('sync_queue', full)
  window.dispatchEvent(new CustomEvent('kc-sync-queue-change'))
  return full
}

export async function getPendingSyncOps(): Promise<SyncOperation[]> {
  const db = await getDB()
  return db.getAll('sync_queue')
}

export async function removeSyncOp(id: string) {
  const db = await getDB()
  await db.delete('sync_queue', id)
}

export async function updateSyncOp(id: string, changes: Partial<SyncOperation>): Promise<void> {
  const db = await getDB()
  const existing = await db.get('sync_queue', id)
  if (!existing) return
  await db.put('sync_queue', { ...existing, ...changes })
  window.dispatchEvent(new CustomEvent('kc-sync-queue-change'))
}

export async function getSyncOpsForUser(userId: string): Promise<SyncOperation[]> {
  const db = await getDB()
  const all = await db.getAll('sync_queue')
  return all.filter(op => op.user_id === userId)
}

export async function clearSyncOpsForUser(userId: string): Promise<void> {
  const db = await getDB()
  const all = await db.getAll('sync_queue')
  await Promise.all(all.filter(op => op.user_id === userId).map(op => db.delete('sync_queue', op.id)))
}

export async function clearAllCachedData(): Promise<void> {
  const db = await getDB()
  const stores = [
    'sessions', 'karts', 'tracks', 'lap_times', 'setups', 'events', 'race_weekends',
  ] as const
  await Promise.all(
    stores.map(store => {
      const tx = db.transaction(store, 'readwrite')
      void tx.store.clear()
      return tx.done
    })
  )
}
