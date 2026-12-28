import { useState, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CheckCircle, Check } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { clearUserData } from '@/lib/clearUserData'
import { useAuth } from '@/contexts/AuthContext'
import { useSubscription } from '@/hooks/useSubscription'
import { isNative } from '@/lib/native'

type Tier = 'privateer' | 'team' | 'pro_team'
type Interval = 'month' | 'year'

const TIERS: {
  id: Tier
  name: string
  monthlyPrice: string
  annualPrice: string
  annualMonthly: string
  savingsLabel: string
  tagline: string
  highlight: boolean
  features: string[]
}[] = [
  {
    id: 'privateer',
    name: 'Privateer',
    monthlyPrice: '£12.99',
    annualPrice: '£84.99',
    annualMonthly: '£7.08',
    savingsLabel: 'Save 45%',
    tagline: 'For the solo racer',
    highlight: false,
    features: [
      'Single driver, single kart',
      'Full setup logging',
      'Dashboard scanner',
      'Stagger tool',
      'Lap analysis & analytics',
    ],
  },
  {
    id: 'team',
    name: 'Team',
    monthlyPrice: '£29.99',
    annualPrice: '£149.99',
    annualMonthly: '£12.50',
    savingsLabel: 'Save 58%',
    tagline: 'For small racing teams',
    highlight: true,
    features: [
      'Up to 5 drivers',
      'Multi-kart management',
      'Shared baseline library',
      'Team manager view',
      'QR code live setup mode',
      'Data Logger import (AiM, Unipro, Alfano, GoPro)',
      'All Privateer features',
    ],
  },
  {
    id: 'pro_team',
    name: 'Pro Team',
    monthlyPrice: '£49.99',
    annualPrice: '£199.99',
    annualMonthly: '£16.67',
    savingsLabel: 'Save 67%',
    tagline: 'For professional operations',
    highlight: false,
    features: [
      'Up to 30 drivers',
      'Priority support',
      'White-label setup sheets with team branding & logo',
      'Advanced analytics across whole team roster',
      'GoPro & DJI video comparison (coming soon)',
      'All Team features',
    ],
  },
]

export function SubscribePage() {
  const [searchParams] = useSearchParams()
  const { user } = useAuth()
  const { subscription, trialDaysLeft } = useSubscription()

  // On native: never show pricing or checkout — accounts and subscriptions
  // are managed outside the app store.
  if (isNative) {
    return (
      <div className="min-h-screen bg-bg-primary flex flex-col items-center justify-center gap-6 px-6">
        <img src="/logo-pdf.png" alt="Kart Connect" className="w-36 object-contain opacity-70" />
        <div className="text-center space-y-2">
          <p className="font-heading text-base font-bold text-text-primary uppercase tracking-wider">
            No Active Subscription
          </p>
          <p className="text-sm text-text-muted">
            Your subscription is not active.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void (async () => { await clearUserData(); await supabase.auth.signOut() })()}
          className="px-6 py-2.5 bg-bg-elevated border border-border-color text-text-primary text-sm font-semibold rounded-card cursor-pointer hover:bg-bg-card transition-colors"
        >
          Sign Out
        </button>
      </div>
    )
  }
  // has_trialed is set by the webhook the moment a trial starts, and persists
  // even after the trial ends or the subscription is cancelled
  const hasTrialed = !!(subscription as any)?.has_trialed
  const [interval, setInterval] = useState<Interval>('month')
  const [loadingTier, setLoadingTier] = useState<Tier | null>(null)
  const [error, setError] = useState<string | null>(null)

  const isSuccess = searchParams.get('subscription') === 'success'

  useEffect(() => {
    if (!isSuccess || !user) return
    const uid = user.id
    let cancelled = false
    async function waitForWebhook() {
      // Poll until the webhook has written trial_end (trialing) or status becomes active.
      // Without this the redirect races the webhook and the user sees "trial ended".
      for (let i = 0; i < 8; i++) {
        await new Promise<void>(r => setTimeout(r, 1500))
        if (cancelled) return
        const { data } = await supabase
          .from('subscriptions')
          .select('status, trial_end')
          .eq('user_id', uid)
          .maybeSingle()
        const confirmed =
          data?.status === 'active' ||
          (data?.status === 'trialing' && data?.trial_end != null)
        if (confirmed) break
      }
      if (!cancelled) window.location.replace('/')
    }
    void waitForWebhook()
    return () => { cancelled = true }
  }, [isSuccess, user])

  async function handleSubscribe(tier: Tier) {
    setLoadingTier(tier)
    setError(null)
    try {
      const { data: { session: freshSession } } = await supabase.auth.getSession()
      console.log('[subscribe] session token present:', !!freshSession?.access_token)
      const { data, error: fnErr } = await supabase.functions.invoke('create-checkout-session', {
        body: { tier, interval },
        headers: freshSession?.access_token
          ? { Authorization: `Bearer ${freshSession.access_token}` }
          : undefined,
      })
      if (fnErr) {
        let message = fnErr.message
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const body = await (fnErr as any).context?.json()
          if (body?.error) message = body.error
        } catch { /* ignore */ }
        throw new Error(message)
      }
      window.location.href = (data as { url: string }).url
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong')
      setLoadingTier(null)
    }
  }

  if (isSuccess) {
    return (
      <div className="min-h-screen bg-bg-primary flex items-center justify-center p-6">
        <div className="text-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-accent-primary/10 flex items-center justify-center mx-auto">
            <CheckCircle size={32} className="text-accent-primary" />
          </div>
          <h1 className="font-heading text-2xl font-bold uppercase tracking-wide text-text-primary">
            You're in the paddock
          </h1>
          <p className="text-text-muted">Setting up your subscription…</p>
          <div className="w-6 h-6 border-2 border-accent-primary border-t-transparent rounded-full animate-spin mx-auto" />
        </div>
      </div>
    )
  }

  const statusLabel = (() => {
    if (!subscription) return null
    if (subscription.status === 'canceled') return 'Your subscription has been cancelled. Choose a plan to re-subscribe.'
    if (subscription.status === 'trialing' && trialDaysLeft !== null && trialDaysLeft <= 0)
      return 'Your trial has ended. Choose a plan to continue.'
    if (subscription.status === 'trialing' && trialDaysLeft !== null && trialDaysLeft > 0)
      return `Your trial ends in ${trialDaysLeft} day${trialDaysLeft === 1 ? '' : 's'}.`
    return null
  })()

  // past_due / unpaid: direct to portal to fix payment — no new checkout
  const needsPaymentFix =
    subscription?.status === 'past_due' || subscription?.status === 'unpaid'

  const [portalLoading, setPortalLoading] = useState(false)
  const [portalError, setPortalError] = useState<string | null>(null)

  async function openPortal() {
    setPortalLoading(true)
    setPortalError(null)
    const { data, error } = await supabase.functions.invoke('create-portal-session', {})
    setPortalLoading(false)
    if (error || !data?.url) { setPortalError('Could not open billing portal — please try again or contact support.'); return }
    window.location.href = data.url
  }

  if (needsPaymentFix) {
    return (
      <div className="min-h-screen bg-bg-primary flex flex-col items-center justify-center gap-6 px-6">
        <img src="/logo-pdf.png" alt="Kart Connect" className="w-32 object-contain" />
        <div className="text-center space-y-2 max-w-sm">
          <p className="font-heading text-base font-bold text-text-primary uppercase tracking-wider">
            Payment issue
          </p>
          <p className="text-sm text-text-muted">
            There is a problem with your last payment. Update your payment method to restore access.
          </p>
        </div>
        {portalError && <p className="text-xs text-accent-secondary text-center max-w-xs">{portalError}</p>}
        <button
          type="button"
          onClick={() => void openPortal()}
          disabled={portalLoading}
          className="px-6 py-2.5 bg-accent-primary text-bg-primary text-sm font-semibold rounded-card cursor-pointer hover:opacity-90 transition-opacity disabled:opacity-60"
        >
          {portalLoading ? 'Opening…' : 'Update payment method'}
        </button>
        <button
          type="button"
          onClick={() => void (async () => { await clearUserData(); await supabase.auth.signOut() })()}
          className="px-6 py-2.5 bg-bg-elevated border border-border-color text-text-primary text-sm font-semibold rounded-card cursor-pointer hover:bg-bg-card transition-colors"
        >
          Sign Out
        </button>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-bg-primary flex flex-col items-center justify-center py-8 px-4">
      <div className="w-full max-w-5xl flex flex-col gap-3">

        {/* Header */}
        <div className="flex flex-col items-center text-center gap-1.5">
          <img src="/logo-pdf.png" alt="Kart Connect" className="w-32 object-contain" />
          <h1 className="font-heading text-xl font-bold uppercase tracking-wide text-text-primary">
            Choose your plan
          </h1>
          <p className="text-text-muted text-sm">
            {hasTrialed ? 'Subscribe to get back on track. Cancel any time.' : '30-day free trial on Privateer. Cancel any time.'}
          </p>

          {/* Billing toggle — flex-wrap keeps it on one line on most phones, wraps gracefully if needed */}
          <div className="flex items-center gap-1 bg-bg-elevated border border-border-color rounded-full p-1 flex-wrap justify-center">
            <button
              type="button"
              onClick={() => setInterval('month')}
              className={[
                'px-3 py-1.5 rounded-full text-xs font-heading font-bold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap',
                interval === 'month'
                  ? 'bg-accent-primary text-bg-primary'
                  : 'text-text-muted hover:text-text-primary',
              ].join(' ')}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setInterval('year')}
              className={[
                'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-heading font-bold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap',
                interval === 'year'
                  ? 'bg-accent-primary text-bg-primary'
                  : 'text-text-muted hover:text-text-primary',
              ].join(' ')}
            >
              Annual
              <span className={[
                'text-[9px] font-bold px-1.5 py-0.5 rounded-full whitespace-nowrap',
                interval === 'year' ? 'bg-bg-primary/20 text-bg-primary' : 'bg-green-500/20 text-green-400',
              ].join(' ')}>
                Save up to 67%
              </span>
            </button>
          </div>
        </div>

        {/* Status banner */}
        {statusLabel && (
          <div className="bg-accent-secondary/10 border border-accent-secondary/30 rounded-card px-3 py-2 text-sm text-text-primary text-center max-w-xl mx-auto">
            {statusLabel}
          </div>
        )}

        {/* Tier cards — single column on mobile, three columns on md+ */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-4">
          {TIERS.map(tier => {
            const willGetTrial = tier.id === 'privateer' && !hasTrialed
            const hasBadge = tier.highlight || willGetTrial
            const price = interval === 'month' ? tier.monthlyPrice : tier.annualPrice
            return (
            <div
              key={tier.id}
              className={[
                'relative flex flex-col rounded-card border gap-2',
                hasBadge ? 'pt-7 pb-4 px-4' : 'p-4',
                tier.highlight
                  ? 'bg-bg-elevated border-accent-primary ring-1 ring-accent-primary'
                  : 'bg-bg-card border-border-color',
              ].join(' ')}
            >
              {tier.highlight && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-accent-primary text-bg-primary text-xs font-heading font-bold uppercase tracking-wider px-3 py-1 rounded-full whitespace-nowrap">
                  Most Popular
                </div>
              )}
              {willGetTrial && (
                <div className="absolute -top-3 right-4 bg-green-500 text-white text-xs font-heading font-bold uppercase tracking-wider px-3 py-1 rounded-full whitespace-nowrap">
                  Free Trial
                </div>
              )}

              <div>
                <h2 className="font-heading text-base font-bold text-text-primary">{tier.name}</h2>
                <p className="text-text-muted text-xs mt-0.5">{tier.tagline}</p>
              </div>

              <div>
                {interval === 'month' ? (
                  <div className="flex items-end gap-1 flex-wrap">
                    <span className="font-heading text-2xl font-bold text-text-primary whitespace-nowrap">{tier.monthlyPrice}</span>
                    <span className="text-text-muted mb-0.5 text-xs whitespace-nowrap">/month</span>
                  </div>
                ) : (
                  <div>
                    <div className="flex items-end gap-1 flex-wrap">
                      <span className="font-heading text-2xl font-bold text-text-primary whitespace-nowrap">{tier.annualPrice}</span>
                      <span className="text-text-muted mb-0.5 text-xs whitespace-nowrap">/year</span>
                    </div>
                    <p className="text-text-muted text-xs mt-0.5 whitespace-nowrap">{tier.annualMonthly}/month · <span className="text-green-400 font-semibold">{tier.savingsLabel}</span></p>
                  </div>
                )}
              </div>

              <ul className="space-y-1.5 flex-1">
                {tier.features.map(f => (
                  <li key={f} className="flex items-start gap-2 text-sm text-text-primary">
                    <Check size={12} className="text-accent-primary flex-shrink-0 mt-0.5" />
                    {f}
                  </li>
                ))}
              </ul>

              <button
                type="button"
                onClick={() => void handleSubscribe(tier.id)}
                disabled={loadingTier !== null}
                className={[
                  'w-full flex items-center justify-center gap-2 py-2 font-heading font-bold uppercase tracking-wider rounded-card text-xs transition-opacity disabled:opacity-60 cursor-pointer',
                  tier.highlight
                    ? 'bg-accent-primary text-bg-primary'
                    : 'bg-bg-primary border border-border-color text-text-primary hover:border-accent-primary hover:text-accent-primary',
                ].join(' ')}
              >
                {loadingTier === tier.id
                  ? <><span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" /> Redirecting…</>
                  : willGetTrial
                    ? `Start free trial, then ${price}/${interval === 'month' ? 'month' : 'year'}`
                    : `Subscribe and pay ${price}`
                }
              </button>
            </div>
            )
          })}
        </div>

        {error && (
          <p className="text-accent-secondary text-xs text-center">{error}</p>
        )}

        <p className="text-xs text-text-muted text-center">
          Secure payment via Stripe. No contract. Cancel any time.
        </p>
        <p className="text-xs text-center">
          <a href="/terms" className="text-text-muted underline hover:text-text-primary transition-colors">
            Terms
          </a>
        </p>
      </div>
    </div>
  )
}
