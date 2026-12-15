import { motion } from 'motion/react'
import { useEffect, useRef } from 'react'
import { env } from '../app/store'
import { pcol, pname } from '../core/game'
import type { State } from '../core/types'
import { burstAt } from '../ui/Fx'
import { drumroll, tada, thump } from '../services/sfx'
import { Crown } from '../ui/icons'
import { AvImg } from '../ui/primitives'

export interface PodiumEntry {
  p: number
  /** Wert für die Platzierung (gleicher Wert = gleicher Platz) */
  v: number
  sub: string
}

/**
 * Siegerehrung (Tims Wunsch): Podest wie bei Mario Party. Erst steigt Platz 3 auf, dann Platz 2,
 * nach einer kurzen Spannungspause Platz 1 mit Krone, Lichtkegeln und Konfetti.
 * `delay` wartet den Show-Übergang ab. Rein optisch, alle Bedienelemente stehen darunter.
 */
export function Podium({ S, entries, delay = 0 }: { S: State; entries: PodiumEntry[]; delay?: number }) {
  // Plätze vergeben: gleicher Wert teilt sich den Platz
  const ranked = entries.map((e, i) => ({ ...e, place: entries.findIndex((x) => x.v === e.v) + 1, i }))
  const top = ranked.slice(0, 3)
  // Reihenfolge auf der Bühne: 2 – 1 – 3
  const stage = top.length === 1 ? [top[0]] : top.length === 2 ? [top[1], top[0]] : [top[1], top[0], top[2]]
  const d = env.reduce ? 0 : delay
  // Auftritt: letzter Platz zuerst, Platz 1 zum Schluss mit Pause
  const at = (i: number) => (env.reduce ? 0 : d + (top.length - 1 - i) * 0.75 + (i === 0 ? 0.55 : 0))
  const winRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (env.reduce) return
    const ts: ReturnType<typeof setTimeout>[] = []
    // Plätze 3, 2 mit Schlag, dann Trommelwirbel und Tusch für Platz 1
    for (let i = top.length - 1; i >= 1; i--) ts.push(setTimeout(() => thump(0, 110 + i * 15, 0.28), at(i) * 1000))
    ts.push(setTimeout(() => drumroll(Math.max(0.6, at(0) - at(1) - 0.1)), (at(1) + 0.1) * 1000))
    ts.push(setTimeout(() => tada(), (at(0) + 0.3) * 1000))
    ts.push(setTimeout(() => burstAt(winRef.current, pcol(S, top[0].p), 70, 1.6), (at(0) + 0.55) * 1000))
    return () => ts.forEach(clearTimeout)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div className={'podium n' + stage.length} aria-label="Siegerehrung">
      <motion.div className="pod-lights" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: at(0), duration: 0.6 }} style={{ ['--pc' as string]: pcol(S, top[0].p) }} />
      {stage.map((e) => {
        const first = e.i === 0
        return (
          <div key={e.p} className={'pod-col place' + e.place + (first ? ' first' : '')} style={{ ['--pc' as string]: pcol(S, e.p) }}>
            <motion.div
              ref={first ? winRef : undefined}
              className="pod-who"
              initial={env.reduce ? false : { y: -260, opacity: 0, scale: 0.6 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              transition={{ delay: at(e.i) + 0.35, type: 'spring', stiffness: 260, damping: 13 }}
            >
              {first ? (
                <motion.span className="pod-crown" initial={env.reduce ? false : { y: -60, rotate: -30, opacity: 0 }} animate={{ y: 0, rotate: -8, opacity: 1 }} transition={{ delay: at(0) + 0.9, type: 'spring', stiffness: 320, damping: 10 }}>
                  <Crown size={44} strokeWidth={1.7} />
                </motion.span>
              ) : null}
              <AvImg S={S} p={e.p} className="pod-av" />
              <b className="pod-name">{pname(S, e.p)}</b>
              <small className="pod-sub">{e.sub}</small>
            </motion.div>
            <motion.div className="pod-block" initial={env.reduce ? false : { scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ delay: at(e.i), type: 'spring', stiffness: 170, damping: 17 }}>
              <span className="pod-num">{e.place}</span>
            </motion.div>
          </div>
        )
      })}
    </div>
  )
}
