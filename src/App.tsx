import { useState, useEffect } from 'react'
import { createBrowserRouter, RouterProvider, Navigate, Outlet, useNavigate, useLocation } from 'react-router-dom'
import { App as CapApp } from '@capacitor/app'
import { ShieldAlert, X } from 'lucide-react'
import { AuthProvider, useAuth } from '@/contexts/AuthContext'
import { useSubscription } from '@/hooks/useSubscription'
import { hasActiveAccess } from '@/lib/subscriptionAccess'
import { LanguageProvider } from '@/contexts/LanguageContext'
import { TeamBrandingProvider } from '@/contexts/TeamBrandingContext'
import { OfflineBanner } from '@/components/OfflineBanner'
import { SplashScreen } from '@/components/SplashScreen'
import { LanguagePickerPage } from '@/pages/LanguagePicker'
import { SubscriptionGate } from '@/components/SubscriptionGate'
import { isNative } from '@/lib/native'
import { scheduleReload, attemptReload } from '@/lib/updateReload'
import { Sidebar } from '@/components/layout/Sidebar'
import { BottomTabBar } from '@/components/layout/BottomTabBar'
import { supabase } from '@/lib/supabase'

import { LoginPage }                from '@/pages/Login'
import { ResetPasswordPage }        from '@/pages/ResetPassword'
import { ConfirmEmailPage }          from '@/pages/ConfirmEmail'
import { SubscribePage }            from '@/pages/Subscribe'
import { DashboardPage }            from '@/pages/Dashboard'
import { EventDetailPage }          from '@/pages/EventDetail'
import { NewSessionPage }           from '@/pages/NewSession'
import { SessionDetailPage }        from '@/pages/SessionDetail'
import { TracksPage }               from '@/pages/Tracks'
import { TrackDetailPage }          from '@/pages/TrackDetail'
import { ComparePage }              from '@/pages/Compare'
import { GaragePage }               from '@/pages/Garage'
import { AnalyticsPage }            from '@/pages/Analytics'
import { SettingsPage }             from '@/pages/Settings'
import { CreateRaceWeekendPage }    from '@/pages/CreateRaceWeekend'
import { RaceWeekendDetailPage }    from '@/pages/RaceWeekendDetail'
import { LiveSetupPage }            from '@/pages/LiveSetup'
import { DataComparisonPage }       from '@/pages/DataComparison'
import { WeatherPage }              from '@/pages/Weather'
import { TermsPage }                from '@/pages/Terms'
import { PrivacyPage }              from '@/pages/Privacy'
import { FeatureTeaserPage }        from '@/pages/FeatureTeaser'

function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-bg-primary flex items-center justify-center p-4">
      {children}
    </div>
  )
}

const MFA_DISMISS_KEY = 'kc_mfa_banner_dismissed'
const MFA_DISMISS_TTL = 7 * 24 * 60 * 60 * 1000 // 7 days

function MfaPromptBanner() {
  const navigate = useNavigate()
  const { subscription } = useSubscription()
  const [show, setShow] = useState(false)

  useEffect(() => {
    const isTeamTier = subscription?.tier === 'team' || subscription?.tier === 'pro_team'
    if (!isTeamTier) return
    const dismissed = localStorage.getItem(MFA_DISMISS_KEY)
    if (dismissed && Date.now() - Number(dismissed) < MFA_DISMISS_TTL) return

    void supabase.auth.mfa.listFactors().then(({ data }) => {
      const hasVerified =
        data?.totp?.some(f => f.status === 'verified') ||
        (data as { all?: { factor_type: string; status: string }[] }).all?.some(
          f => f.factor_type === 'totp' && f.status === 'verified'
        )
      if (!hasVerified) setShow(true)
    })
  }, [subscription?.tier])

  if (!show) return null

  return (
    <div className="bg-amber-500/10 border-b border-amber-500/20 px-4 py-2 flex items-center justify-between gap-4 flex-shrink-0">
      <div className="flex items-center gap-2 min-w-0">
        <ShieldAlert size={13} className="text-amber-400 flex-shrink-0" />
        <span className="text-xs text-amber-300 truncate">
          Your team account has no two-factor authentication — anyone who gets your password can access all your drivers' data.
        </span>
      </div>
      <div className="flex items-center gap-3 flex-shrink-0">
        <button
          type="button"
          onClick={() => navigate('/settings')}
          className="text-xs text-amber-400 font-semibold hover:text-amber-300 transition-colors whitespace-nowrap"
        >
          Set up 2FA
        </button>
        <button
          type="button"
          onClick={() => {
            setShow(false)
            localStorage.setItem(MFA_DISMISS_KEY, String(Date.now()))
          }}
          className="text-amber-400/60 hover:text-amber-400 transition-colors"
          aria-label="Dismiss"
        >
          <X size={12} />
        </button>
      </div>
    </div>
  )
}

function ProtectedLayout() {
  const { user, loading, isClearing } = useAuth()
  const { subscription, loading: subLoading, fetchError: subFetchError } = useSubscription()
  const location = useLocation()

  // Attempt deferred reload on each navigation (route change is a safe reload boundary).
  useEffect(() => { attemptReload() }, [location.pathname])

  if (loading || subLoading || isClearing) {
    return (
      <div className="min-h-screen bg-bg-primary flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-accent-primary border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (!user) return <Navigate to="/login" replace />

  const hasAccess = hasActiveAccess(subscription)
  console.log(
    '[ProtectedLayout] user:', user.id,
    '| status:', subscription?.status ?? null,
    '| trial_end:', subscription?.trial_end ?? null,
    '| hasAccess:', hasAccess,
    '| fetchError:', subFetchError,
  )

  // If the subscription fetch failed, do NOT redirect to /subscribe — let SubscriptionGate
  // show the error/retry UI instead. Only redirect on a confirmed successful fetch with no access.
  // /settings is always accessible so locked-out users can reach Manage Subscription and Delete Account.
  if (!subFetchError && !hasAccess && location.pathname !== '/settings') {
    console.warn('[ProtectedLayout] → redirecting to /subscribe (confirmed fetch, no access)')
    return <Navigate to="/subscribe" replace />
  }

  return (
    <div className="flex h-screen bg-bg-primary overflow-hidden">
      <Sidebar />
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        <MfaPromptBanner />
        <OfflineBanner />
        <Outlet />
      </div>
      <BottomTabBar />
    </div>
  )
}

function AuthOnlyLayout() {
  const { user, loading, isClearing } = useAuth()

  if (loading || isClearing) {
    return (
      <div className="min-h-screen bg-bg-primary flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-accent-primary border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (!user) return <Navigate to="/login" replace />

  return <Outlet />
}

const router = createBrowserRouter([
  {
    path: '/login',
    element: <AuthLayout><LoginPage /></AuthLayout>,
  },
  {
    // /register is web-only — native redirects to sign-in (no in-app account creation)
    path: '/register',
    element: isNative
      ? <Navigate to="/login" replace />
      : <AuthLayout><LoginPage defaultMode="register" /></AuthLayout>,
  },
  {
    // Accessible without auth — token in query string signs the user in
    path: '/reset-password',
    element: <ResetPasswordPage />,
  },
  {
    // Accessible without auth — verifies email-change token from confirmation link
    path: '/confirm-email',
    element: <ConfirmEmailPage />,
  },
  {
    path: '/subscribe',
    element: <AuthOnlyLayout />,
    children: [
      { index: true, element: <SubscribePage /> },
    ],
  },
  {
    path: '/',
    element: <ProtectedLayout />,
    children: [
      // Settings is accessible to locked-out users (past_due, canceled, etc.)
      // so they can reach Manage Subscription and Delete Account.
      { path: 'settings', element: <SettingsPage /> },
      {
        element: <SubscriptionGate />,
        children: [
          { index: true,                    element: <DashboardPage /> },
          { path: 'events/:eventId',        element: <EventDetailPage /> },
          { path: 'sessions/new',           element: <NewSessionPage /> },
          { path: 'sessions/:id',           element: <SessionDetailPage /> },
          { path: 'tracks',                 element: <TracksPage /> },
          { path: 'tracks/:id',             element: <TrackDetailPage /> },
          { path: 'compare',                element: <ComparePage /> },
          { path: 'garage',                 element: <GaragePage /> },
          { path: 'analytics',              element: <AnalyticsPage /> },
          { path: 'race-weekend/new',       element: <CreateRaceWeekendPage /> },
          { path: 'race-weekend/:id',       element: <RaceWeekendDetailPage /> },
          { path: 'data-comparison',        element: <DataComparisonPage /> },
          { path: 'feature-teaser',         element: <FeatureTeaserPage /> },
          { path: 'weather',               element: <WeatherPage /> },
        ],
      },
    ],
  },
  { path: '/live/:token', element: <LiveSetupPage /> },
  { path: '/terms',   element: <TermsPage /> },
  { path: '/privacy', element: <PrivacyPage /> },
  { path: '*', element: <Navigate to="/" replace /> },
])

type Step = 'splash' | 'language' | 'app'

function AppShell() {
  const languageChosen = !!localStorage.getItem('kc_language_chosen')
  const isLiveRoute = window.location.pathname.startsWith('/live/')

  const [step, setStep] = useState<Step>(isLiveRoute ? 'app' : 'splash')

  // Note a new service-worker version is ready; actual reload fires at a safe trigger point.
  useEffect(() => {
    const sw = navigator.serviceWorker
    if (!sw) return
    sw.addEventListener('controllerchange', scheduleReload)
    return () => sw.removeEventListener('controllerchange', scheduleReload)
  }, [])

  // Handle deep links on native (e.g. password-reset: com.kartconnect.app://reset-password?...)
  useEffect(() => {
    if (!isNative) return
    const listener = CapApp.addListener('appUrlOpen', ({ url }) => {
      try {
        // Strip the custom scheme to get a path+query the router understands
        const parsed = new URL(url)
        const path = parsed.pathname + parsed.search + parsed.hash
        router.navigate(path)
      } catch {
        // malformed URL — ignore
      }
    })
    return () => { void listener.then(h => h.remove()) }
  }, [])

  function onSplashDone() {
    setStep(languageChosen ? 'app' : 'language')
  }

  if (step === 'splash') return <SplashScreen onDone={onSplashDone} />
  if (step === 'language') return <LanguagePickerPage onDone={() => setStep('app')} />
  return <RouterProvider router={router} />
}

export default function App() {
  return (
    <LanguageProvider>
      <AuthProvider>
        <TeamBrandingProvider>
          <AppShell />
        </TeamBrandingProvider>
      </AuthProvider>
    </LanguageProvider>
  )
}
