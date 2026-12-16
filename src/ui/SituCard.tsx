import { motion } from 'motion/react'
import { env } from '../app/store'
import { N } from '../core/game'
import type { State } from '../core/types'

/**
 * „Was läuft?“ (MECHANIK §15): die aktuelle Situation als große Karte. Klappt beim Wechsel wie eine
 * umgedrehte Spielkarte herein. `small` für Aufdecken und Duell.
 */
export function SituCard({ S, small }: { S: State; small?: boolean }) {
  const i = S.sd ? 0 : S.duel
  const text = S.sd ? Object.values(S.sdArt || {})[0] || '' : (S.situCards || [])[i] || ''
  if (!text) return null
  const own = !S.sd && i === N(S) - 1 && S.situWriter
  const label = S.sd ? 'Sudden Death' : 'Situation ' + (i + 1) + ' von ' + N(S)
  return (
    <motion.div
      key={text}
      className={'situcard' + (small ? ' small' : '')}
      data-situ={i}
      initial={env.reduce ? false : { rotateY: -90, scale: 0.85, opacity: 0 }}
      animate={{ rotateY: 0, scale: 1, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 170, damping: 18 }}
    >
      <span className="sc-label">
        {label}
        {own ? ' · geschrieben von ' + (S.names[(S.situWriter as number) - 1] || 'P' + S.situWriter) : ''}
      </span>
      <p className="sc-text">{text}</p>
      {!small ? <span className="sc-q">Welcher Song läuft?</span> : null}
    </motion.div>
  )
}
