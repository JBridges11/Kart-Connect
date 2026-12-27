let _saving = false
let _pendingCount = 0
let _reloadPending = false
let _unsavedInput = false

export function setSaving(v: boolean) { _saving = v }
export function setPendingCount(n: number) { _pendingCount = n }
export function setUnsavedInput(v: boolean) { _unsavedInput = v }

// Called by controllerchange — just notes that a new version is ready.
export function scheduleReload() { _reloadPending = true }

// Called at safe trigger points (route change, tab hidden).
// Reloads only when no save, no pending queue ops, and no unsaved form input.
export function attemptReload() {
  if (!_reloadPending || _saving || _pendingCount > 0 || _unsavedInput) return
  window.location.reload()
}
