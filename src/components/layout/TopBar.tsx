import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { UtcClock } from '@/components/ui/UtcClock'
import { useLiveSession } from '@/hooks/useLiveSession'

interface TopBarProps {
  title: string
  action?: ReactNode
  leftContent?: ReactNode
}

export function TopBar({ title, action, leftContent }: TopBarProps) {
  const navigate = useNavigate()
  const liveSession = useLiveSession()

  return (
    <header className="border-b border-border-color bg-bg-card flex-shrink-0 safe-area-top safe-area-left safe-area-right">
      <div className="flex items-center justify-between px-4 md:px-10 py-4 gap-4 min-h-[56px]">
        <div className="flex items-center gap-4 min-w-0">
          {title && (
            <h1 className="font-heading text-xl font-bold tracking-wide uppercase text-text-primary truncate">
              {title}
            </h1>
          )}
          {leftContent && <div>{leftContent}</div>}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0 ml-auto">
          {action && <div>{action}</div>}
          {liveSession && (
            <button
              type="button"
              onClick={() => navigate(`/sessions/${liveSession.id}`)}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-green-500 rounded-full text-black text-xs font-bold flex-shrink-0"
            >
              <span className="relative flex h-2 w-2 flex-shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-300 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-green-900" />
              </span>
              <span className="hidden sm:inline">Live —</span>
              <span className="max-w-[80px] truncate">{liveSession.track?.name ?? 'Live'}</span>
            </button>
          )}
          <UtcClock />
        </div>
      </div>
    </header>
  )
}
