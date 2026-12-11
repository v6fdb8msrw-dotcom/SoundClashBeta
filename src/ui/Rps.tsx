import { Grab, Hand, Scissors } from 'lucide-react'
import type { RpsSign } from '../core/types'

/**
 * Schere-Stein-Papier (Tims Wunsch, MECHANIK §13): gemeinsame Symbole für Hauptgerät und Handy.
 * Stein = geschlossene Hand, Papier = offene Hand, Schere = Schere (Lucide, wie alle Symbole der App).
 */
export const RPS: { v: RpsSign; label: string }[] = [
  { v: 'scissors', label: 'Schere' },
  { v: 'rock', label: 'Stein' },
  { v: 'paper', label: 'Papier' },
]

export const rpsLabel = (v: RpsSign) => RPS.find((r) => r.v === v)!.label

export function RpsIcon({ v, size = 40, strokeWidth = 1.6 }: { v: RpsSign; size?: number; strokeWidth?: number }) {
  if (v === 'rock') return <Grab size={size} strokeWidth={strokeWidth} />
  if (v === 'paper') return <Hand size={size} strokeWidth={strokeWidth} />
  return <Scissors size={size} strokeWidth={strokeWidth} />
}
