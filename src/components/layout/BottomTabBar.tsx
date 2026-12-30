import { NavLink } from 'react-router-dom'
import { LayoutDashboard, MapPin, Wrench, CloudRain, Settings, BarChart2, Lock } from 'lucide-react'
import { useSubscription } from '@/hooks/useSubscription'
import { useTeamBranding } from '@/hooks/useTeamBranding'
import { useLanguage } from '@/contexts/LanguageContext'

export function BottomTabBar() {
  const { tier } = useSubscription()
  const canUseDataLogger = tier === 'team' || tier === 'pro_team'
  const { branding } = useTeamBranding()
  const { t } = useLanguage()
  const accent = branding.primary_color ?? '#E8FF00'
  const garageLabel = tier === 'privateer' ? t('nav.my_kart') : tier === 'team' || tier === 'pro_team' ? t('nav.my_team') : t('nav.garage')

  const navItems = [
    { to: '/',             icon: LayoutDashboard, label: t('nav.home'),        exact: true,  locked: false },
    { to: '/tracks',       icon: MapPin,          label: t('nav.tracks'),      exact: false, locked: false },
    { to: '/garage',       icon: Wrench,          label: garageLabel,          exact: false, locked: false },
    {
      to: canUseDataLogger ? '/data-comparison' : '/feature-teaser?feature=data-logger',
      icon: BarChart2,
      label: 'Data',
      exact: false,
      locked: !canUseDataLogger,
    },
    { to: '/weather',      icon: CloudRain,       label: 'Weather',            exact: false, locked: false },
    { to: '/settings',     icon: Settings,        label: t('nav.settings'),    exact: false, locked: false },
  ]

  return (
    <div className="md:hidden fixed bottom-0 left-0 right-0 z-40">
      <nav className="bg-[#1C1C28] border-t border-[#2A2A3A] flex safe-area-bottom safe-area-left safe-area-right">
      {navItems.map(({ to, icon: Icon, label, exact, locked }) => (
        <NavLink
          key={`${to}-${label}`}
          to={to}
          end={exact}
          className={({ isActive }) =>
            [
              'flex-1 flex flex-col items-center justify-center py-2 gap-0.5 text-[10px] transition-colors overflow-hidden',
              locked ? 'opacity-50' : '',
              isActive && !locked ? '' : 'text-[#6B7A99]',
            ].join(' ')
          }
          style={({ isActive }) => isActive && !locked ? { color: accent } : {}}
        >
          <div className="relative">
            <Icon size={20} />
            {locked && (
              <Lock size={8} className="absolute -top-0.5 -right-1.5 text-[#6B7A99]" />
            )}
          </div>
          <span className="truncate w-full text-center">{label}</span>
        </NavLink>
      ))}
      </nav>
    </div>
  )
}
