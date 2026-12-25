import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import Stripe from 'npm:stripe'

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!)

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const TIER_ANNUAL_ENV: Record<string, string> = {
  privateer: 'STRIPE_PRICE_ID_PRIVATEER_ANNUAL',
  team:      'STRIPE_PRICE_ID_TEAM_ANNUAL',
  pro_team:  'STRIPE_PRICE_ID_PRO_TEAM_ANNUAL',
}

const TIER_PRICES: Record<string, { monthly: number; annual: number }> = {
  privateer: { monthly: 12.99, annual: 84.99 },
  team:      { monthly: 29.99, annual: 149.99 },
  pro_team:  { monthly: 49.99, annual: 199.99 },
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

  try {
    const authHeader = req.headers.get('Authorization')
    const token = authHeader?.replace('Bearer ', '') ?? ''
    if (!token) return json({ success: false, error: 'Unauthorized' }, 401)

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    )

    // Full JWT verification via Supabase auth
    const { data: { user }, error: authError } = await supabase.auth.getUser(token)
    if (authError || !user) return json({ success: false, error: `Auth failed: ${authError?.message ?? 'no user'}` }, 401)

    const { data: sub } = await supabase
      .from('subscriptions')
      .select('stripe_subscription_id, tier, status')
      .eq('user_id', user.id)
      .single()

    if (!sub?.stripe_subscription_id) return json({ success: false, error: 'No subscription found' })
    if (sub.status === 'trialing')     return json({ eligible: false, reason: 'trial' })
    if (sub.status !== 'active')       return json({ eligible: false, reason: 'not_active' })

    const stripeSub = await stripe.subscriptions.retrieve(sub.stripe_subscription_id)
    const interval  = stripeSub.items.data[0]?.price?.recurring?.interval

    const prices       = TIER_PRICES[sub.tier as string]
    const annualPriceId = Deno.env.get(TIER_ANNUAL_ENV[sub.tier as string] ?? '')

    // Parse action from body (defaults to 'check')
    let action = 'check'
    try {
      const body = await req.json()
      if (body?.action === 'switch') action = 'switch'
    } catch { /* no body — stays 'check' */ }

    // ── CHECK eligibility ────────────────────────────────────────────────────
    if (action === 'check') {
      if (interval === 'year')       return json({ eligible: false, reason: 'already_annual' })
      if (!prices || !annualPriceId) return json({ eligible: false, reason: 'config_error' })

      const annualSaving = Math.round((prices.monthly * 12 - prices.annual) * 100) / 100
      const savingPct    = Math.round((annualSaving / (prices.monthly * 12)) * 100)
      return json({
        eligible:    true,
        tier:        sub.tier,
        annualPrice: prices.annual,
        monthlyCost: prices.monthly,
        annualSaving,
        savingPct,
      })
    }

    // ── SWITCH to annual ─────────────────────────────────────────────────────
    if (interval === 'year') return json({ success: false, error: 'Already on annual billing' })
    if (!annualPriceId)      return json({ success: false, error: `Annual price not configured for tier: ${sub.tier}` })

    const itemId = stripeSub.items.data[0].id
    await stripe.subscriptions.update(sub.stripe_subscription_id, {
      items: [{ id: itemId, price: annualPriceId }],
      proration_behavior: 'create_prorations',
    })

    // Pay the prorated invoice immediately
    const refreshed = await stripe.subscriptions.retrieve(
      sub.stripe_subscription_id,
      { expand: ['latest_invoice'] },
    )
    const latestInvoice = refreshed.latest_invoice as Stripe.Invoice | null
    if (latestInvoice?.status === 'open' && latestInvoice.id) {
      await stripe.invoices.pay(latestInvoice.id)
    }

    return json({ success: true })

  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[switch-to-annual]', msg)
    return json({ success: false, error: msg })
  }
})
