import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

async function resolveUserId(req: Request, body: Record<string, unknown>): Promise<{ userId: string } | Response> {
  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )

  // Guest QR mode: token being valid + race weekend being live is sufficient auth
  const guestToken = body.guestToken as string | undefined
  if (guestToken) {
    const { data: driver } = await admin
      .from('race_weekend_drivers')
      .select('race_weekend_id')
      .eq('token', guestToken)
      .eq('token_is_active', true)
      .maybeSingle()
    if (!driver) {
      return new Response(JSON.stringify({ error: 'Invalid guest token' }), {
        status: 401, headers: { ...CORS, 'Content-Type': 'application/json' },
      })
    }
    const { data: weekend } = await admin
      .from('race_weekends')
      .select('went_live_at, ended_at')
      .eq('id', driver.race_weekend_id)
      .maybeSingle()
    if (!weekend?.went_live_at || weekend.ended_at) {
      return new Response(JSON.stringify({ error: 'Session not active' }), {
        status: 403, headers: { ...CORS, 'Content-Type': 'application/json' },
      })
    }
    return { userId: 'guest' }
  }

  // Authenticated user: validate JWT
  const jwt = (req.headers.get('Authorization') ?? '').replace('Bearer ', '').trim()
  if (!jwt) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401, headers: { ...CORS, 'Content-Type': 'application/json' },
    })
  }
  const { data: { user }, error } = await admin.auth.getUser(jwt)
  if (error || !user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401, headers: { ...CORS, 'Content-Type': 'application/json' },
    })
  }
  return checkSubscription(admin, user.id)
}

async function checkSubscription(admin: ReturnType<typeof createClient>, userId: string): Promise<{ userId: string } | Response> {
  const { data: sub } = await admin
    .from('subscriptions')
    .select('status, trial_end')
    .eq('user_id', userId)
    .maybeSingle()
  const isActive =
    sub?.status === 'active' ||
    (sub?.status === 'trialing' && sub?.trial_end != null && new Date(sub.trial_end) > new Date())
  if (!isActive) {
    return new Response(JSON.stringify({ error: 'Subscription required' }), {
      status: 403, headers: { ...CORS, 'Content-Type': 'application/json' },
    })
  }
  return { userId }
}

const PROMPT = `You are analysing a karting data logger or dashboard display.

Your goal is to extract data specifically from the FASTEST/BEST lap only. If the display shows per-lap breakdowns, use only the row or section corresponding to the best lap time. If the display shows session totals or averages, ignore those and focus on the best lap figures.

Extract the following values (return null for anything not visible or unclear):
- best_lap_time: the fastest lap time as a string in "M:SS.mmm" format e.g. "1:23.456"
- max_engine_temp_c: maximum engine temperature on the best lap in Celsius (number)
- low_engine_temp_c: minimum engine temperature on the best lap in Celsius (number)
- max_exhaust_temp_c: maximum exhaust temperature on the best lap in Celsius (number)
- low_exhaust_temp_c: minimum exhaust temperature on the best lap in Celsius (number)
- max_rpm: maximum RPM on the best lap as a FULL integer (number) — see RPM note below
- low_rpm: minimum RPM on the best lap as a FULL integer (number) — see RPM note below
- top_speed: top/maximum speed value on the best lap as shown on the display (number, do not convert)
- low_speed: lowest/minimum speed value on the best lap as shown on the display (number, do not convert)
- top_speed_unit: the unit shown on the display — exactly "kph" or "mph" (string)

IMPORTANT — RPM: ALWAYS read from the labelled field
Find the label first ("MAX RPM", "MIN RPM", "REVS", "REV", "RPM MAX", etc.) and read the number in that field. Do not infer RPM from number magnitude alone — a number in the speed column is speed, not RPM.

RPM can appear in several formats — always return a full integer:
  • "16,800" or "12500"  → already full (16800, 12500)
  • "16.8K" or "16.8k"  → multiply by 1000 → 16800
  • "16.8" or "15,9" in an RPM field → multiply by 1000 → 16800, 15900
  • "14.2" in an RPM field → 14200
  • "5.7" or "4.5" in an RPM field → multiply by 1000 → 5700, 4500 (low RPM is valid)
  • "2.5" or "2.1" in an RPM field → multiply by 1000 → 2500, 2100 (very low is still valid)

Kart RPM falls between 2000 and 22000. If your reading falls outside this range, recheck — you have likely misread the label or missed the abbreviation.

SANITY RANGES (recheck any reading outside these):
  • Engine temp: 30°C – 200°C
  • Exhaust temp: 200°C – 800°C
  • Speed: 10 – 200 (kph or mph)
  • RPM: 2000 – 22000 (after expanding abbreviations)

Return ONLY a valid JSON object with exactly these keys. No explanation, no markdown.`

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })

  try {
    const body = await req.json() as Record<string, unknown>
    const authResult = await resolveUserId(req, body)
    if (authResult instanceof Response) return authResult

    const { image, mimeType } = body as { image: string; mimeType: string }
    console.log('scan-dashboard: received image, mimeType:', mimeType, 'size:', image.length)

    const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
    if (!apiKey) {
      console.error('scan-dashboard: ANTHROPIC_API_KEY not set')
      throw new Error('ANTHROPIC_API_KEY not set')
    }
    console.log('scan-dashboard: API key found, calling Anthropic...')

    const anthropicRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 512,
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: mimeType, data: image } },
            { type: 'text', text: PROMPT },
          ],
        }],
      }),
    })

    console.log('scan-dashboard: Anthropic status:', anthropicRes.status)

    if (!anthropicRes.ok) {
      const err = await anthropicRes.text()
      console.error('scan-dashboard: Anthropic error:', err)
      throw new Error(`Anthropic error ${anthropicRes.status}: ${err}`)
    }

    const data = await anthropicRes.json()
    let text: string = data.content?.[0]?.text ?? '{}'
    console.log('scan-dashboard: raw response:', text)
    text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim()
    const result = JSON.parse(text)

    // Server-side safety net: if RPM still came back abbreviated, expand it
    for (const key of ['max_rpm', 'low_rpm'] as const) {
      const v = (result as Record<string, unknown>)[key]
      if (typeof v === 'number' && v > 0 && v < 1000) {
        (result as Record<string, unknown>)[key] = Math.round(v * 1000)
      }
    }

    console.log('scan-dashboard: parsed result:', JSON.stringify(result))

    return new Response(JSON.stringify(result), {
      headers: { ...CORS, 'content-type': 'application/json' },
    })
  } catch (err) {
    console.error('scan-dashboard: caught error:', err)
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...CORS, 'content-type': 'application/json' },
    })
  }
})
