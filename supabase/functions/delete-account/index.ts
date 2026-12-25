import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import Stripe from 'npm:stripe'

function formatDate(ts: number): string {
  return new Date(ts * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}

async function sendDeletionEmail(to: string, firstName: string, cancelDate: string): Promise<void> {
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/><title>Your account has been deleted — Kart Connect</title><style>*{margin:0;padding:0;box-sizing:border-box}body{background:#F2F2F2;font-family:Arial,sans-serif;color:#1A1A1A;-webkit-font-smoothing:antialiased}.wrapper{max-width:600px;margin:32px auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 2px 16px rgba(0,0,0,.08)}.bar{height:4px;background:linear-gradient(90deg,#F5C518 0%,#7AC943 50%,#7B5EA7 100%)}.hdr{padding:16px 40px;border-bottom:1px solid #F0F0F0;text-align:center}.logo{height:90px;width:auto}.body{padding:32px 40px}p{font-size:15px;color:#333;line-height:1.65;margin-bottom:16px}p:last-child{margin-bottom:0}.ftr{background:#FAFAFA;border-top:1px solid #F0F0F0;padding:24px 40px;text-align:center}.ftr p{font-size:11px;color:#BBB;line-height:1.7;margin-bottom:4px}.ftr a{color:#BBB;text-decoration:none;margin:0 7px}.ftr-legal{margin-top:10px;padding-top:10px;border-top:1px solid #EBEBEB}</style></head><body><div class="wrapper"><div class="bar"></div><div class="hdr"><img src="https://kartconnect.netlify.app/logo-email.png" alt="Kart Connect" class="logo"/></div><div class="body"><p>Hi ${firstName},</p><p>Your Kart Connect account was deleted on <strong>${cancelDate}</strong>. Your subscription was cancelled at the same time and you will not be charged again.</p><p>All your data has been permanently deleted.</p><p>If you have any questions, email <a href="mailto:info@kart-connect.com" style="color:#333;text-decoration:underline">info@kart-connect.com</a>.</p></div><div class="ftr"><p>&copy; 2026 Kart Connect Ltd. All rights reserved.</p><div class="ftr-legal"><p><a href="https://find-and-update.company-information.service.gov.uk/company/17357229" target="_blank">Kart Connect Ltd</a> &nbsp;&middot;&nbsp; Company No. 17357229<br/>71&ndash;75 Shelton Street, Covent Garden, London, United Kingdom, WC2H&nbsp;9JQ</p></div></div><div class="bar"></div></div></body></html>`

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from: 'noreply@kart-connect.com', to: [to], subject: 'Your Kart Connect account has been deleted', html }),
  })
  if (!res.ok) console.error('[delete-account] Resend error:', await res.text())
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })

  try {
    // ── 1. Authenticate the caller ────────────────────────────────────────────
    const authHeader = req.headers.get('Authorization') ?? ''
    const token = authHeader.replace('Bearer ', '').trim()
    if (!token) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401, headers: { ...CORS, 'Content-Type': 'application/json' },
      })
    }

    const adminClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    )

    // Verify the JWT and resolve the user via the admin client
    const { data: { user }, error: userErr } = await adminClient.auth.getUser(token)
    if (userErr || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401, headers: { ...CORS, 'Content-Type': 'application/json' },
      })
    }
    const userId = user.id
    console.log('[delete-account] user:', userId)

    // Save email and name before any deletion — auth user is removed at the end
    const userEmail = user.email ?? null
    const userFirstName = ((user.user_metadata?.full_name as string | undefined) ?? '').split(' ')[0].trim() || 'there'

    // ── 2. Cancel Stripe subscription (before deleting anything) ─────────────
    const { data: sub } = await adminClient
      .from('subscriptions')
      .select('stripe_subscription_id, stripe_customer_id, status')
      .eq('user_id', userId)
      .maybeSingle()

    // Track whether we should send a confirmation email (populated during Stripe cancellation)
    let emailCancelDate = ''

    if (sub?.stripe_subscription_id) {
      try {
        const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!)
        // Tag the subscription so the webhook skips its own cancellation email — we send ours below
        try {
          await stripe.subscriptions.update(sub.stripe_subscription_id, { metadata: { account_deletion: 'true' } })
        } catch (metaErr: any) {
          console.warn('[delete-account] metadata update failed (best-effort):', metaErr?.message)
        }
        // Cancel immediately; customer + invoice records are preserved in Stripe for accounting
        const cancelledSub = await stripe.subscriptions.cancel(sub.stripe_subscription_id)
        console.log('[delete-account] Stripe subscription cancelled:', sub.stripe_subscription_id)

        const wasLive = sub.status === 'active' || sub.status === 'trialing' ||
                        sub.status === 'past_due' || sub.status === 'unpaid'
        if (wasLive) {
          emailCancelDate = formatDate(cancelledSub.canceled_at ?? Math.floor(Date.now() / 1000))
        }
      } catch (stripeErr: any) {
        // Safe to continue only when Stripe confirms the subscription no longer exists
        // or was already cancelled. Any other error aborts to protect the user's billing.
        const isAlreadyGone =
          stripeErr?.code === 'resource_missing' ||
          stripeErr?.statusCode === 404 ||
          (typeof stripeErr?.message === 'string' && /already.{0,30}cancel/i.test(stripeErr.message))
        if (isAlreadyGone) {
          console.log('[delete-account] Stripe subscription already cancelled or not found — continuing:', sub.stripe_subscription_id)
        } else {
          console.error('[delete-account] Stripe cancel failed — aborting to prevent data loss:', stripeErr)
          return new Response(JSON.stringify({ error: 'Failed to cancel subscription. Please try again or contact support.' }), {
            status: 500, headers: { ...CORS, 'Content-Type': 'application/json' },
          })
        }
      }
    }

    // ── 3. Delete user data in dependency order ───────────────────────────────

    // setup_changes → references setups
    await adminClient.from('setup_changes').delete().eq('user_id', userId)

    // lap_times + track_sf_positions → reference sessions
    const { data: sessionRows } = await adminClient
      .from('sessions')
      .select('id, storage_path')
      .eq('user_id', userId)
    const sessionStoragePaths: string[] = []
    if (sessionRows?.length) {
      const ids = sessionRows.map(s => s.id)
      await adminClient.from('lap_times').delete().in('session_id', ids)
      await adminClient.from('track_sf_positions').delete().in('session_id', ids)
      for (const s of sessionRows) {
        if (s.storage_path) sessionStoragePaths.push(s.storage_path)
      }
    }

    // data_sessions (Data Logger library) — collect storage paths before deleting rows
    const { data: dataSessionRows } = await adminClient
      .from('data_sessions')
      .select('storage_path')
      .eq('user_id', userId)
    if (dataSessionRows?.length) {
      for (const r of dataSessionRows) {
        if (r.storage_path) sessionStoragePaths.push(r.storage_path)
      }
      await adminClient.from('data_sessions').delete().eq('user_id', userId)
    }

    // setups → references sessions / karts
    await adminClient.from('setups').delete().eq('user_id', userId)

    // sessions
    await adminClient.from('sessions').delete().eq('user_id', userId)

    // karts
    await adminClient.from('karts').delete().eq('user_id', userId)

    // race_weekend_drivers — rows where the user is listed as a driver
    await adminClient.from('race_weekend_drivers').delete().eq('user_id', userId)

    // race_weekends the user manages (cascade also removes their driver rows)
    const { data: weekendIds } = await adminClient
      .from('race_weekends')
      .select('id')
      .eq('manager_id', userId)
    if (weekendIds?.length) {
      const ids = weekendIds.map(w => w.id)
      await adminClient.from('race_weekend_drivers').delete().in('race_weekend_id', ids)
      await adminClient.from('race_weekends').delete().in('id', ids)
    }

    // tracks created by the user
    await adminClient.from('tracks').delete().eq('user_id', userId)

    // team_branding
    await adminClient.from('team_branding').delete().eq('user_id', userId)

    // subscriptions
    await adminClient.from('subscriptions').delete().eq('user_id', userId)

    // ── 4. Delete Storage files ───────────────────────────────────────────────

    // session-files bucket: paths come from the sessions rows we fetched above
    if (sessionStoragePaths.length) {
      await adminClient.storage.from('session-files').remove(sessionStoragePaths)
      console.log('[delete-account] removed session-files:', sessionStoragePaths.length)
    }

    const { data: logoFiles } = await adminClient.storage
      .from('team-logos')
      .list(userId)
    if (logoFiles?.length) {
      const paths = logoFiles.map(f => `${userId}/${f.name}`)
      await adminClient.storage.from('team-logos').remove(paths)
      console.log('[delete-account] removed team-logo files:', paths)
    }

    // ── 5. Delete the auth user (last, so we can still act on their behalf above)
    const { error: deleteErr } = await adminClient.auth.admin.deleteUser(userId)
    if (deleteErr) {
      console.error('[delete-account] auth.admin.deleteUser failed:', deleteErr.message)
      return new Response(JSON.stringify({ error: 'Account data deleted but auth record removal failed. Contact support.' }), {
        status: 500, headers: { ...CORS, 'Content-Type': 'application/json' },
      })
    }

    console.log('[delete-account] complete for user:', userId)

    // ── 6. Send confirmation email (after full deletion — failure must not fail the request)
    if (emailCancelDate && userEmail) {
      try {
        await sendDeletionEmail(userEmail, userFirstName, emailCancelDate)
      } catch (emailErr: any) {
        console.error('[delete-account] Failed to send deletion email:', emailErr?.message)
      }
    }

    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...CORS, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    console.error('[delete-account] unexpected error:', err)
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500, headers: { ...CORS, 'Content-Type': 'application/json' },
    })
  }
})
