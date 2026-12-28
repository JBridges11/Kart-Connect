import { useState, useEffect, useRef } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { Button, Input } from '@/components/ui'
import { useLanguage } from '@/contexts/LanguageContext'
import { isNative } from '@/lib/native'
import { useAuth } from '@/contexts/AuthContext'
import { clearUserData } from '@/lib/clearUserData'
import { clearQueueForUser } from '@/lib/syncService'

const TURNSTILE_SITE_KEY = '0x4AAAAAAF-rrmKqmWDR2Rwq'

type Mode = 'signin' | 'register' | 'forgot'

interface Props {
  defaultMode?: Mode
}

export function LoginPage({ defaultMode = 'signin' }: Props) {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { language } = useLanguage()
  const { user } = useAuth()

  const [signOutLoading, setSignOutLoading] = useState(false)

  async function handleSignOutAndStay() {
    setSignOutLoading(true)
    if (user?.id) await clearQueueForUser(user.id)
    await clearUserData()
    await supabase.auth.signOut()
    // user becomes null via onAuthStateChange — form renders automatically
    setSignOutLoading(false)
  }

  const [mode, setMode] = useState<Mode>(
    // Native: always sign-in only — accounts must be created via the website
    isNative ? 'signin'
      : searchParams.get('mode') === 'register' ? 'register'
      : defaultMode
  )

  const [email, setEmail]       = useState('')
  const [password, setPassword] = useState('')
  const [error, setError]       = useState<string | null>(null)
  const [loading, setLoading]   = useState(false)
  const [registered, setRegistered] = useState(false)

  // Forgot password
  const [forgotSent, setForgotSent]       = useState(false)
  const [forgotLoading, setForgotLoading] = useState(false)

  // MFA
  const [mfaStep, setMfaStep]       = useState(false)
  const [mfaCode, setMfaCode]       = useState('')
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null)
  const [mfaChallengeId, setMfaChallengeId] = useState<string | null>(null)
  const [mfaLoading, setMfaLoading] = useState(false)

  // Turnstile captcha (web only)
  const [, setCaptchaToken] = useState<string | null>(null)
  const captchaTokenRef = useRef<string | null>(null)
  const turnstileRef    = useRef<HTMLDivElement>(null)
  const widgetIdRef     = useRef<string | null>(null)

  useEffect(() => {
    if (isNative) return
    const ts = window as unknown as { turnstile?: { render: (el: HTMLElement, opts: object) => string; reset: (id: string) => void; remove: (id: string) => void } }

    const renderWidget = () => {
      if (!turnstileRef.current || !ts.turnstile) return
      widgetIdRef.current = ts.turnstile.render(turnstileRef.current, {
        sitekey: TURNSTILE_SITE_KEY,
        size: 'invisible',
        callback: (token: string) => { setCaptchaToken(token); captchaTokenRef.current = token },
        'expired-callback': () => { setCaptchaToken(null); captchaTokenRef.current = null },
        'error-callback':   () => { setCaptchaToken(null); captchaTokenRef.current = null },
      })
    }

    if (ts.turnstile) {
      renderWidget()
    } else {
      const existing = document.getElementById('turnstile-script')
      if (!existing) {
        const script = document.createElement('script')
        script.id  = 'turnstile-script'
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
        script.async = true
        script.onload = renderWidget
        document.head.appendChild(script)
      } else {
        existing.addEventListener('load', renderWidget)
      }
    }

    return () => {
      if (widgetIdRef.current && ts.turnstile) {
        ts.turnstile.remove(widgetIdRef.current)
        widgetIdRef.current = null
      }
    }
  }, [])

  const labels = {
    en:    { signin: 'Sign In',        register: 'Create Account', submit_signin: 'Sign In',       submit_register: 'Create Account', toggle_to_register: 'New here? Create an account', toggle_to_signin: 'Already have an account? Sign in', email: 'Email', password: 'Password', confirm: 'Check Your Email', confirm_body: (e: string) => `We sent a confirmation link to ${e}. Click it to activate your account.`, back: 'Back to sign in' },
    'en-us': { signin: 'Sign In',      register: 'Create Account', submit_signin: 'Sign In',       submit_register: 'Create Account', toggle_to_register: 'New here? Create an account', toggle_to_signin: 'Already have an account? Sign in', email: 'Email', password: 'Password', confirm: 'Check Your Email', confirm_body: (e: string) => `We sent a confirmation link to ${e}. Click it to activate your account.`, back: 'Back to sign in' },
    es:    { signin: 'Iniciar Sesión', register: 'Crear Cuenta',   submit_signin: 'Iniciar Sesión', submit_register: 'Crear Cuenta', toggle_to_register: '¿Nuevo? Crea una cuenta', toggle_to_signin: '¿Ya tienes cuenta? Inicia sesión', email: 'Correo', password: 'Contraseña', confirm: 'Revisa tu correo', confirm_body: (e: string) => `Enviamos un enlace de confirmación a ${e}. Haz clic para activar tu cuenta.`, back: 'Volver a iniciar sesión' },
    fr:    { signin: 'Se Connecter',   register: 'Créer un Compte', submit_signin: 'Se Connecter', submit_register: 'Créer un Compte', toggle_to_register: 'Nouveau ? Créez un compte', toggle_to_signin: 'Déjà un compte ? Connectez-vous', email: 'E-mail', password: 'Mot de passe', confirm: 'Vérifiez votre e-mail', confirm_body: (e: string) => `Nous avons envoyé un lien de confirmation à ${e}. Cliquez dessus pour activer votre compte.`, back: 'Retour à la connexion' },
    it:    { signin: 'Accedi',         register: 'Crea Account',   submit_signin: 'Accedi',        submit_register: 'Crea Account', toggle_to_register: 'Nuovo? Crea un account', toggle_to_signin: 'Hai già un account? Accedi', email: 'Email', password: 'Password', confirm: 'Controlla la tua email', confirm_body: (e: string) => `Abbiamo inviato un link di conferma a ${e}. Cliccalo per attivare il tuo account.`, back: 'Torna al login' },
    ar:    { signin: 'تسجيل الدخول',  register: 'إنشاء حساب',     submit_signin: 'تسجيل الدخول', submit_register: 'إنشاء حساب', toggle_to_register: 'جديد هنا؟ أنشئ حسابًا', toggle_to_signin: 'لديك حساب بالفعل؟ سجل الدخول', email: 'البريد الإلكتروني', password: 'كلمة المرور', confirm: 'تحقق من بريدك الإلكتروني', confirm_body: (e: string) => `أرسلنا رابط تأكيد إلى ${e}. انقر عليه لتفعيل حسابك.`, back: 'العودة لتسجيل الدخول' },
  } as const

  const L = labels[language as keyof typeof labels] ?? labels.en

  function resetCaptcha() {
    const ts = window as unknown as { turnstile?: { reset: (id: string) => void } }
    if (widgetIdRef.current && ts.turnstile) {
      ts.turnstile.reset(widgetIdRef.current)
      setCaptchaToken(null)
      captchaTokenRef.current = null
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    // Wait up to 5 seconds for Turnstile to generate a token (reads ref, not stale state)
    let token = captchaTokenRef.current
    if (!isNative && !token) {
      token = await new Promise<string | null>(resolve => {
        const deadline = Date.now() + 5000
        const poll = setInterval(() => {
          if (captchaTokenRef.current) { clearInterval(poll); resolve(captchaTokenRef.current) }
          else if (Date.now() > deadline) { clearInterval(poll); resolve(null) }
        }, 100)
      })
    }

    if (!isNative && !token) {
      setError('Security check timed out — please refresh the page and try again.')
      setLoading(false)
      return
    }

    if (mode === 'signin') {
      const { error: err } = await supabase.auth.signInWithPassword({
        email, password,
        options: { captchaToken: token ?? undefined },
      })
      resetCaptcha()
      if (err) { setError(err.message); setLoading(false); return }
      // Check if MFA is required
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
      if (aal?.nextLevel === 'aal2' && aal.nextLevel !== aal.currentLevel) {
        const { data: factors } = await supabase.auth.mfa.listFactors()
        const factor = factors?.totp?.[0]
        if (factor) {
          const { data: challenge } = await supabase.auth.mfa.challenge({ factorId: factor.id })
          setMfaFactorId(factor.id)
          setMfaChallengeId(challenge?.id ?? null)
          setMfaStep(true)
          setLoading(false)
          return
        }
      }
      navigate('/')
    } else {
      const { error: err } = await supabase.auth.signUp({
        email, password,
        options: { captchaToken: token ?? undefined },
      })
      resetCaptcha()
      if (err) setError(err.message)
      else setRegistered(true)
    }
    setLoading(false)
  }

  async function handleForgot(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setForgotLoading(true)
    const redirectTo = isNative
      ? 'com.kartconnect.app://reset-password'
      : `${window.location.origin}/reset-password`
    const { error: err } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo,
    })
    if (err) setError(err.message)
    else setForgotSent(true)
    setForgotLoading(false)
  }

  async function verifyMfa() {
    if (!mfaFactorId || !mfaChallengeId || mfaCode.length !== 6) return
    setMfaLoading(true)
    setError(null)
    const { error: err } = await supabase.auth.mfa.verify({
      factorId: mfaFactorId,
      challengeId: mfaChallengeId,
      code: mfaCode,
    })
    if (err) { setError('Incorrect code — try again.'); setMfaLoading(false); return }
    navigate('/')
  }

  function switchMode(next: Mode) {
    setMode(next)
    setError(null)
    setEmail('')
    setPassword('')
    setForgotSent(false)
  }

  // Guard: already signed in — don't allow registering a second account silently.
  if (user) {
    return (
      <div className="w-full max-w-sm">
        <div className="flex justify-center mb-8">
          <img src="/logo-pdf.png" alt="Kart Connect" className="w-48 object-contain" />
        </div>
        <div className="bg-bg-card border border-border-color rounded-card p-6 space-y-4 text-center">
          <p className="font-heading text-xs uppercase tracking-wider text-text-muted font-bold">
            Already Signed In
          </p>
          <p className="text-sm text-text-primary">
            You're signed in as <strong>{user.email}</strong>.
          </p>
          <Button className="w-full" onClick={() => navigate('/')}>
            Go to app
          </Button>
          <button
            type="button"
            disabled={signOutLoading}
            onClick={() => void handleSignOutAndStay()}
            className="w-full text-center text-xs text-text-muted hover:text-text-primary transition-colors cursor-pointer disabled:opacity-50"
          >
            {signOutLoading ? 'Signing out…' : 'Sign out to use a different account'}
          </button>
        </div>
      </div>
    )
  }

  if (mfaStep) {
    return (
      <div className="w-full max-w-sm">
        <div className="flex justify-center mb-8">
          <img src="/logo-pdf.png" alt="Kart Connect" className="w-48 object-contain" />
        </div>
        <div className="bg-bg-card border border-border-color rounded-card p-6 space-y-4">
          <div className="text-center mb-2">
            <p className="font-heading text-sm uppercase tracking-wider text-text-primary font-bold">Verification Required</p>
            <p className="text-xs text-text-muted mt-1">Enter the 6-digit code from your authenticator app</p>
          </div>
          <Input
            label="Authentication Code"
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={mfaCode}
            onChange={e => { setMfaCode(e.target.value.replace(/\D/g, '')); setError(null) }}
            placeholder="000000"
          />
          {error && (
            <p className="text-sm text-accent-secondary bg-accent-secondary/10 border border-accent-secondary/20 rounded-card px-3 py-2">
              {error}
            </p>
          )}
          <Button
            className="w-full"
            loading={mfaLoading}
            disabled={mfaCode.length !== 6}
            onClick={() => void verifyMfa()}
          >
            Verify
          </Button>
          <button
            type="button"
            onClick={() => { setMfaStep(false); setMfaCode(''); setError(null) }}
            className="w-full text-center text-xs text-text-muted hover:text-text-primary transition-colors cursor-pointer"
          >
            Back to sign in
          </button>
        </div>
      </div>
    )
  }

  // ── Forgot password: sent confirmation ─────────────────────────────────────
  if (mode === 'forgot' && forgotSent) {
    return (
      <div className="w-full max-w-sm text-center">
        <img src="/logo-pdf.png" alt="Kart Connect" className="w-36 object-contain mx-auto mb-6" />
        <h2 className="font-heading text-2xl font-bold tracking-wide uppercase text-text-primary mb-2">
          Check Your Email
        </h2>
        <p className="text-text-muted text-sm leading-relaxed">
          We sent a password reset link to <strong>{email}</strong>. Check your inbox and follow the link to set a new password.
        </p>
        <button
          type="button"
          onClick={() => switchMode('signin')}
          className="inline-block mt-6 text-accent-primary hover:underline text-sm cursor-pointer"
        >
          Back to sign in
        </button>
      </div>
    )
  }

  // ── Forgot password: email form ─────────────────────────────────────────────
  if (mode === 'forgot') {
    return (
      <div className="w-full max-w-sm">
        <div className="flex justify-center mb-8">
          <img src="/logo-pdf.png" alt="Kart Connect" className="w-48 object-contain" />
        </div>
        <div className="bg-bg-card border border-border-color rounded-card overflow-hidden">
          <div className="border-b border-border-color px-6 py-4">
            <p className="font-heading font-bold text-xs uppercase tracking-wider text-text-primary">
              Reset Password
            </p>
            <p className="text-xs text-text-muted mt-1">
              Enter your email and we'll send you a reset link.
            </p>
          </div>
          <div className="p-6">
            <form onSubmit={handleForgot} className="space-y-4">
              <Input
                label={L.email}
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
              />
              {error && (
                <p className="text-sm text-accent-secondary bg-accent-secondary/10 border border-accent-secondary/20 rounded-card px-3 py-2">
                  {error}
                </p>
              )}
              <Button type="submit" loading={forgotLoading} className="w-full">
                Send Reset Link
              </Button>
            </form>
            <button
              type="button"
              onClick={() => switchMode('signin')}
              className="w-full text-center text-xs text-text-muted hover:text-text-primary transition-colors cursor-pointer mt-4"
            >
              ← Back to sign in
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (registered) {
    return (
      <div className="w-full max-w-sm text-center">
        <img src="/logo-pdf.png" alt="Kart Connect" className="w-36 object-contain mx-auto mb-6" />
        <h2 className="font-heading text-2xl font-bold tracking-wide uppercase text-text-primary mb-2">
          {L.confirm}
        </h2>
        <p className="text-text-muted text-sm leading-relaxed">
          {L.confirm_body(email)}
        </p>
        <button
          type="button"
          onClick={() => { setRegistered(false); setMode('signin') }}
          className="inline-block mt-6 text-accent-primary hover:underline text-sm cursor-pointer"
        >
          {L.back}
        </button>
      </div>
    )
  }

  return (
    <div className="w-full max-w-sm">
      {/* Logo */}
      <div className="flex justify-center mb-8">
        <img src="/logo-pdf.png" alt="Kart Connect" className="w-48 object-contain" />
      </div>

      <div className="bg-bg-card border border-border-color rounded-card overflow-hidden">
        {/* Tab toggle — hidden on native (no sign-up in the app) */}
        {!isNative && (
          <div className="grid grid-cols-2 border-b border-border-color">
            {(['signin', 'register'] as Mode[]).map(m => (
              <button
                key={m}
                type="button"
                onClick={() => switchMode(m)}
                className={[
                  'py-3 font-heading font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer',
                  mode === m
                    ? 'bg-accent-primary text-bg-primary'
                    : 'text-text-muted hover:text-text-primary bg-bg-elevated',
                ].join(' ')}
              >
                {m === 'signin' ? L.signin : L.register}
              </button>
            ))}
          </div>
        )}

        {/* Form */}
        <div className="p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label={L.email}
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
            />
            <Input
              label={L.password}
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              minLength={mode === 'register' ? 6 : undefined}
              required
            />

            {error && (
              <p className="text-sm text-accent-secondary bg-accent-secondary/10 border border-accent-secondary/20 rounded-card px-3 py-2">
                {error}
              </p>
            )}

            <Button type="submit" loading={loading} className="w-full">
              {mode === 'signin' ? L.submit_signin : L.submit_register}
            </Button>

            {mode === 'signin' && (
              <button
                type="button"
                onClick={() => { setMode('forgot'); setError(null) }}
                className="w-full text-center text-xs text-text-muted hover:text-text-primary transition-colors cursor-pointer mt-3"
              >
                Forgot password?
              </button>
            )}

            {/* Invisible Turnstile widget — renders nothing visible */}
            {!isNative && <div ref={turnstileRef} />}
          </form>
        </div>
      </div>
    </div>
  )
}

// Keep RegisterPage as alias so existing route still works
export { LoginPage as RegisterPage }
