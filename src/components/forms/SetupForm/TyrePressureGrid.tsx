import { useRef } from 'react'
import type { SetupFormData } from '@/types'
import type { PressureUnit } from '@/types'

interface TyrePressureGridProps {
  setup: Partial<SetupFormData>
  onChange: <K extends keyof SetupFormData>(field: K, value: SetupFormData[K] | null) => void
  unit: PressureUnit
  readOnly?: boolean
  prevPressureRec?: { fl: number | null; fr: number | null; rl: number | null; rr: number | null; sessionLabel: string } | null
}

const CORNERS = [
  { label: 'FL', recKey: 'fl' as const, field: 'tyre_pressure_fl' as const },
  { label: 'FR', recKey: 'fr' as const, field: 'tyre_pressure_fr' as const },
  { label: 'RL', recKey: 'rl' as const, field: 'tyre_pressure_rl' as const },
  { label: 'RR', recKey: 'rr' as const, field: 'tyre_pressure_rr' as const },
]

export function TyrePressureGrid({ setup, onChange, unit, readOnly, prevPressureRec }: TyrePressureGridProps) {
  const inputRefs = useRef<(HTMLInputElement | null)[]>([])

  const hasRec = prevPressureRec && (
    prevPressureRec.fl != null || prevPressureRec.fr != null ||
    prevPressureRec.rl != null || prevPressureRec.rr != null
  )

  function applyRec() {
    if (!prevPressureRec) return
    if (prevPressureRec.fl != null) onChange('tyre_pressure_fl', prevPressureRec.fl)
    if (prevPressureRec.fr != null) onChange('tyre_pressure_fr', prevPressureRec.fr)
    if (prevPressureRec.rl != null) onChange('tyre_pressure_rl', prevPressureRec.rl)
    if (prevPressureRec.rr != null) onChange('tyre_pressure_rr', prevPressureRec.rr)
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="font-heading text-xs uppercase tracking-wider text-text-muted">
          Tyre Pressures ({unit})
        </span>
        {hasRec && !readOnly && (
          <button
            type="button"
            onClick={applyRec}
            className="text-xs font-heading font-bold uppercase tracking-wider text-bg-primary bg-accent-primary hover:opacity-90 transition-opacity px-2.5 py-1 rounded cursor-pointer"
          >
            Apply rec ({prevPressureRec!.sessionLabel}) →
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        {CORNERS.map(({ label, recKey, field }, idx) => {
          const rec = hasRec ? prevPressureRec![recKey] : null
          return (
            <div key={label}>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-text-muted uppercase tracking-wider">{label}</label>
                {rec != null && (
                  <span className="text-xs text-accent-primary font-mono">rec {rec.toFixed(2)}</span>
                )}
              </div>
              <div className="relative">
                <input
                  ref={el => { inputRefs.current[idx] = el }}
                  type="number"
                  step="0.05"
                  placeholder="0.00"
                  value={setup[field] ?? ''}
                  onChange={e => onChange(field, e.target.value ? Number(e.target.value) : null)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      inputRefs.current[idx + 1]?.focus()
                    }
                  }}
                  readOnly={readOnly}
                  className="w-full rounded-card border border-border-color bg-bg-elevated px-3 py-2 text-sm text-text-primary pr-12 focus:outline-none focus:border-accent-primary"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-text-muted pointer-events-none">{unit}</span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
