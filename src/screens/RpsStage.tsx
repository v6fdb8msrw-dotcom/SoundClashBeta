import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { env } from '../app/store'
import { pcol, pname } from '../core/game'
import type { RpsSign, RpsState, State } from '../core/types'
import { burstAt } from '../ui/Fx'
import { pop, tada, thump } from '../services/sfx'
import { AvImg } from '../ui/primitives'
import { RpsIcon, rpsLabel } from '../ui/Rps'

/**
 * Schere-Stein-Papier am Hauptgerät (Tims Wunsch, MECHANIK §13).
 * Karte im Duell: wer spielt mit, wer hat schon am Handy gewählt (nicht was).
 * Sobald alle gewählt haben, läuft die große Auflösung über den ganzen Bildschirm:
 * Fäuste wippen zu „Schere – Stein – Papier!“, dann klappen die Zeichen auf und der Sieger wird gekürt.
 */
export function RpsStage({ S }: { S: State }) {
  const R = S.rps!
  const [reveal, setReveal] = useState<RpsState['last'] | null>(null)
  const seen = useRef(R.last?.n ?? 0)
  useEffect(() => {
    if (!R.last || R.last.n === seen.current) return
    seen.current = R.last.n
    setReveal(R.last)
    const hold = R.winner ? 5200 : 4000
    const t = setTimeout(() => setReveal(null), env.reduce ? 1800 : hold)
    return () => clearTimeout(t)
  }, [R.last, R.winner])
  return (
    <>
      <motion.div className="rps-card" initial={env.reduce ? false : { opacity: 0, y: 18, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 240, damping: 22 }}>
        <p className="rps-kicker">
          {R.winner ? 'Entschieden' : (R.purpose === 'order' ? 'Sudden Death · Wer wählt zuerst?' : 'Stimmengleichheit') + ' · Schere, Stein, Papier' + (R.n > 1 ? ' · Runde ' + R.n : '')}
        </p>
        <div className="rps-players">
          {(R.winner ? [R.winner] : R.alive).map((p) => {
            const done = !R.winner && !!R.picks[p]
            return (
              <div key={p} className={'rps-pl' + (done ? ' on' : '') + (R.winner ? ' win' : '')} style={{ ['--pc' as string]: pcol(S, p) }}>
                <AvImg S={S} p={p} />
                <b>{pname(S, p)}</b>
                <small>{R.winner ? (R.purpose === 'order' ? 'wählt zuerst einen Song' : 'gewinnt Schere-Stein-Papier') : done ? '✓ hat gewählt' : 'wählt am Handy …'}</small>
              </div>
            )
          })}
        </div>
      </motion.div>
      <AnimatePresence>{reveal ? <Reveal key={reveal.n} S={S} last={reveal} winner={R.winner} order={R.purpose === 'order'} /> : null}</AnimatePresence>
    </>
  )
}

const BEAT = 0.5 // Sekunden pro Wippen

function Reveal({ S, last, winner, order }: { S: State; last: NonNullable<RpsState['last']>; winner: number | null; order: boolean }) {
  const ps = Object.keys(last.picks).map(Number)
  const [phase, setPhase] = useState<'shake' | 'show' | 'verdict'>(env.reduce ? 'verdict' : 'shake')
  const winRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (env.reduce) return
    // drei Schläge zu „Schere – Stein – Papier“, Plopp beim Aufdecken, Tusch für den Sieger
    ;[0, 1, 2].forEach((i) => thump(i * BEAT + BEAT / 2, i === 2 ? 95 : 130, i === 2 ? 0.34 : 0.26))
    const a = setTimeout(() => (setPhase('show'), pop(0, 740)), BEAT * 3 * 1000 + 250)
    const b = setTimeout(() => (setPhase('verdict'), winner ? tada() : pop(0, 520)), BEAT * 3 * 1000 + 1100)
    return () => (clearTimeout(a), clearTimeout(b))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (phase === 'verdict' && winner && winRef.current) burstAt(winRef.current, pcol(S, winner), 60, 1.5)
  }, [phase, winner, S])
  const words = ['Schere', 'Stein', 'Papier!']
  const headline = last.draw ? 'Unentschieden – nochmal!' : winner ? pname(S, winner) + (order ? ' wählt zuerst!' : ' gewinnt!') : last.out.map((q) => pname(S, q)).join(', ') + (last.out.length === 1 ? ' ist raus' : ' sind raus')
  return (
    <motion.div className="rps-reveal" aria-hidden initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.35 } }}>
      <motion.div className="rps-rays" initial={{ scale: 0.6, rotate: 0 }} animate={{ scale: 1, rotate: 90 }} transition={{ duration: 6, ease: 'linear' }} />
      <div className="rps-words">
        <AnimatePresence mode="popLayout">
          {phase === 'shake'
            ? words.map((w, i) => (
                <motion.span key={w} className="rps-word" initial={{ opacity: 0, scale: 2.2, y: -10 }} animate={{ opacity: [0, 1, 1, i === 2 ? 1 : 0.25], scale: [2.2, 1, 1, 1], y: 0 }} transition={{ delay: i * BEAT, duration: BEAT, times: [0, 0.3, 0.8, 1] }}>
                  {w}
                </motion.span>
              ))
            : null}
          {phase === 'verdict' ? (
            <motion.span key="v" className={'rps-head' + (last.draw ? ' draw' : '')} style={{ ['--pc' as string]: winner ? pcol(S, winner) : 'var(--primary)' }} initial={{ opacity: 0, scale: 0.6, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 15 }}>
              {headline}
            </motion.span>
          ) : null}
        </AnimatePresence>
      </div>
      <div className={'rps-hands n' + ps.length}>
        {ps.map((p, i) => {
          const sign: RpsSign = last.picks[p]
          const out = last.out.includes(p)
          const won = !last.draw && !out
          const shown = phase !== 'shake'
          return (
            <motion.div
              key={p}
              ref={winner === p ? winRef : undefined}
              className={'rps-hand' + (phase === 'verdict' ? (out ? ' out' : won ? ' won' : ' tie') : '')}
              style={{ ['--pc' as string]: pcol(S, p) }}
              initial={{ y: 80, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: i * 0.06, type: 'spring', stiffness: 220, damping: 20 }}
            >
              <motion.div
                className="rps-orb"
                animate={phase === 'shake' ? { y: [0, -34, 0, -34, 0, -34, 0], rotate: [0, -8, 0, -8, 0, -8, 0] } : phase === 'verdict' && out ? { scale: 0.82, y: 0, rotate: 0 } : phase === 'verdict' && won ? { scale: 1.12, y: -6, rotate: 0 } : { scale: 1, y: 0, rotate: 0 }}
                transition={phase === 'shake' ? { duration: BEAT * 3, ease: 'easeInOut', times: [0, 1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6, 1] } : { type: 'spring', stiffness: 280, damping: 14 }}
              >
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span key={shown ? sign : 'fist'} className="rps-glyph" initial={{ scale: 0.3, rotateY: 90, opacity: 0 }} animate={{ scale: 1, rotateY: 0, opacity: 1 }} exit={{ scale: 0.3, rotateY: -90, opacity: 0 }} transition={{ type: 'spring', stiffness: 360, damping: 18 }}>
                    <RpsIcon v={shown ? sign : 'rock'} size={86} strokeWidth={1.4} />
                  </motion.span>
                </AnimatePresence>
                {phase !== 'shake' ? <span className="rps-ring" /> : null}
                {phase === 'verdict' && out ? <span className="rps-x">✕</span> : null}
              </motion.div>
              <div className="rps-name">
                <AvImg S={S} p={p} />
                <b>{pname(S, p)}</b>
              </div>
              <motion.small className="rps-sign" initial={{ opacity: 0 }} animate={{ opacity: shown ? 1 : 0 }}>
                {rpsLabel(sign)}
              </motion.small>
            </motion.div>
          )
        })}
      </div>
    </motion.div>
  )
}
