// Safari-safe ISO date parse: "2027-01-27 19:42:55+00" or "2027-01-27T19:42:55+00:00" → Date
export function parseSubscriptionTs(ts: string | null | undefined): Date | null {
  if (!ts) return null
  const normalised = ts.replace(' ', 'T').replace(/\+00$/, '+00:00')
  const d = new Date(normalised)
  return isNaN(d.getTime()) ? null : d
}

export interface SubscriptionLike {
  status: string | null | undefined
  trial_end?: string | null
}

// A subscription grants access when:
// - status === 'active', OR
// - status === 'trialing' AND (trial_end is null/undefined OR trial_end is in the future)
export function hasActiveAccess(sub: SubscriptionLike | null | undefined): boolean {
  if (!sub) return false
  if (sub.status === 'active') return true
  if (sub.status === 'trialing') {
    if (!sub.trial_end) return true
    const end = parseSubscriptionTs(sub.trial_end)
    return end ? end.getTime() > Date.now() : true
  }
  return false
}

// Returns trial days remaining (≥0), or null if not on a trial
export function getTrialDaysLeft(sub: SubscriptionLike | null | undefined): number | null {
  if (!sub || sub.status !== 'trialing' || !sub.trial_end) return null
  const end = parseSubscriptionTs(sub.trial_end)
  if (!end) return null
  return Math.max(0, Math.ceil((end.getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
}
