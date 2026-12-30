import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { TopBar } from './TopBar'
import { useLiveSession } from '@/hooks/useLiveSession'

interface PageWrapperProps {
  title: string
  action?: ReactNode
  leftContent?: ReactNode
  children: ReactNode
  noPadding?: boolean
}

export function PageWrapper({ title, action, leftContent, children, noPadding = false }: PageWrapperProps) {
  const navigate = useNavigate()
  const liveSession = useLiveSession()

  return (
    <div className="flex flex-col flex-1 min-w-0 min-h-0">
      <TopBar title={title} action={action} leftContent={leftContent} />
      <main className="flex-1 overflow-y-auto pb-20 md:pb-12 flex flex-col">
        {liveSession && (
          <button
            type="button"
            onClick={() => navigate(`/sessions/${liveSession.id}`)}
            className="w-full flex items-center gap-3 px-4 md:px-6 py-2.5 bg-green-500 text-white flex-shrink-0"
          >
            <span className="relative flex h-2 w-2 flex-shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-60" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-white" />
            </span>
            <span className="font-heading text-xs font-bold uppercase tracking-widest flex-shrink-0">Live Session</span>
            {liveSession.track?.name && (
              <span className="text-xs text-green-100 truncate min-w-0">— {liveSession.track.name}</span>
            )}
            <ChevronRight size={14} className="ml-auto flex-shrink-0 text-green-100" />
          </button>
        )}
        <div className={noPadding ? 'flex-1' : 'flex-1 p-4 md:p-6'}>
          {children}
        </div>
      </main>
    </div>
  )
}
