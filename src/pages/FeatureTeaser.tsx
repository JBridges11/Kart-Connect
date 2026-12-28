import { useSearchParams, useNavigate } from 'react-router-dom'
import { ArrowLeft, BarChart2, Film, QrCode, Check } from 'lucide-react'
import { Button } from '@/components/ui'

type FeatureConfig = {
  icon: React.ReactNode
  name: string
  description: string
  bullets: string[]
  tier: string
  comingSoon?: boolean
}

const FEATURES: Record<string, FeatureConfig> = {
  'data-logger': {
    icon: <BarChart2 size={32} />,
    name: 'Data Logger Analysis',
    description: 'Analyse lap-by-lap data from your data logger or GPS device.',
    bullets: [
      'Import AiM, Unipro & Alfano lap data',
      'GPS lap timing & track maps',
      'Side-by-side lap comparison',
      'Speed, RPM & temperature charts',
    ],
    tier: 'Team & Pro Team',
  },
  'video-comparison': {
    icon: <Film size={32} />,
    name: 'GoPro & DJI Video Comparison',
    description: 'Side-by-side video playback with live telemetry overlay.',
    bullets: [
      'Upload GoPro or DJI footage',
      'Both cameras play in sync',
      'Speed, RPM & delta timer overlays',
      'Compare driver styles visually',
    ],
    tier: 'Pro Team',
    comingSoon: true,
  },
  'qr-mode': {
    icon: <QrCode size={32} />,
    name: 'QR Live Setup Mode',
    description: 'Share your kart setup in real time with crew and mechanics.',
    bullets: [
      'Generate a QR code for your live setup',
      'Mechanics scan and view on any device',
      'Real-time setup changes visible instantly',
      'No app needed for viewers',
    ],
    tier: 'Team & Pro Team',
  },
}

export function FeatureTeaserPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const featureKey = searchParams.get('feature') ?? ''
  const feature = FEATURES[featureKey]

  if (!feature) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 p-6">
        <p className="text-text-muted text-sm">Feature not found.</p>
        <Button variant="secondary" size="sm" onClick={() => navigate(-1)}>
          <ArrowLeft size={14} /> Back
        </Button>
      </div>
    )
  }

  return (
    <div className="max-w-md mx-auto px-4 py-10 flex flex-col gap-6">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="flex items-center gap-1.5 text-text-muted hover:text-text-primary transition-colors text-sm w-fit"
      >
        <ArrowLeft size={14} /> Back
      </button>

      <div className="flex flex-col items-center text-center gap-4">
        <div className="w-16 h-16 rounded-2xl bg-accent-primary/10 flex items-center justify-center text-accent-primary">
          {feature.icon}
        </div>

        <div>
          {feature.comingSoon && (
            <span className="inline-block text-xs font-heading font-bold uppercase tracking-wider text-amber-400 bg-amber-400/10 px-3 py-1 rounded-full mb-2">
              Coming Soon
            </span>
          )}
          <span className={['inline-block text-xs font-heading font-bold uppercase tracking-wider text-accent-primary bg-accent-primary/10 px-3 py-1 rounded-full', feature.comingSoon ? '' : 'mb-3'].join(' ')}>
            Available on {feature.tier}
          </span>
          <h1 className="font-heading text-2xl font-bold text-text-primary mt-3">{feature.name}</h1>
          <p className="text-text-muted text-sm mt-2">{feature.description}</p>
        </div>

        <ul className="w-full space-y-2.5 text-left">
          {feature.bullets.map(bullet => (
            <li key={bullet} className="flex items-start gap-3">
              <Check size={14} className="text-accent-primary flex-shrink-0 mt-0.5" />
              <span className="text-sm text-text-primary">{bullet}</span>
            </li>
          ))}
        </ul>

        <Button className="w-full mt-2" onClick={() => navigate('/subscribe')}>
          Upgrade Plan
        </Button>
      </div>
    </div>
  )
}
