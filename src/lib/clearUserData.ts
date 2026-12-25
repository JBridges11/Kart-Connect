import { clearAllCachedData } from './localDB'

// localStorage keys that are user-specific and must be wiped on sign-out
// or when a different user signs in.
// Keys NOT listed here (kc_theme, kc_language*, kc_*_unit) are device
// preferences that survive account switches intentionally.
const USER_SCOPED_LS_KEYS = [
  'kc-dl-slot-a',
  'kc-dl-slot-b',
  'kc_wizard_state',
  'kc_ended_sessions',
  'kc_sf_overrides_v4',
  'kc_channel_order',
  'kc_ocd_swap_v2',
  'kc_mfa_banner_dismissed',
]

export async function clearUserData(): Promise<void> {
  // Remove known user-scoped localStorage keys
  for (const key of USER_SCOPED_LS_KEYS) {
    localStorage.removeItem(key)
  }

  // Remove all kc_hist_* autocomplete history entries (driver names, tracks, etc.)
  const histKeys = Object.keys(localStorage).filter(k => k.startsWith('kc_hist_'))
  for (const key of histKeys) {
    localStorage.removeItem(key)
  }

  // Wipe all IndexedDB stores — cached sessions, karts, tracks, laps, setups, etc.
  try {
    await clearAllCachedData()
  } catch (err) {
    console.warn('[clearUserData] IndexedDB clear failed:', err)
  }
}
