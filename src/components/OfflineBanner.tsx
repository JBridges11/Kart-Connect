import { WifiOff } from 'lucide-react'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'

export function OfflineBanner() {
  const isOnline = useOnlineStatus()
  if (isOnline) return null

  return (
    <div className="flex-shrink-0 flex items-center justify-center gap-2 bg-red-600 text-white text-xs font-semibold py-2 px-4">
      <WifiOff size={13} />
      <span>No internet connection — changes are saved on this device and will upload when signal returns</span>
    </div>
  )
}
