import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { env } from '../app/store'
import { introSting, swoosh } from '../services/sfx'

const DUR = 2.9

/**
 * Intro beim Öffnen (Tims Wunsch, Jackbox-Stil): Strahlenkranz in den Album-Farben, die Platte knallt
 * mit Schwung herein, der Schriftzug springt Buchstabe für Buchstabe auf, dann fegen Farbbänder alles
 * weg und geben die App frei. Ein Tipp überspringt es.
 */
export function Splash() {
  const [on, setOn] = useState(true)
  const [out, setOut] = useState(false)
  useEffect(() => {
    if (env.reduce) {
      const t = setTimeout(() => setOn(false), 300)
      return () => clearTimeout(t)
    }
    introSting()
    const a = setTimeout(() => (setOut(true), swoosh(0.6, 0.1)), (DUR - 0.75) * 1000)
    const b = setTimeout(() => setOn(false), DUR * 1000)
    return () => (clearTimeout(a), clearTimeout(b))
  }, [])
  const letters = 'Sound Clash'.split('')
  return (
    <AnimatePresence>
      {on ? (
        <motion.div id="splash" key="splash" className={out ? 'out' : ''} aria-hidden onClick={() => setOn(false)} exit={{ opacity: 0, transition: { duration: 0.25 } }}>
          <motion.div className="sp-rays" initial={{ scale: 0.3, rotate: -40, opacity: 0 }} animate={{ scale: 1, rotate: 40, opacity: 1 }} transition={{ duration: DUR, ease: 'easeOut' }} />
          <motion.div className="sp-glow" initial={{ scale: 0.2, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.9, ease: [0.2, 0.9, 0.2, 1] }} />
          <div className="sp-deck">
            <motion.div className="sp-ring" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: [0.4, 1.25, 1], opacity: [0, 1, 1] }} transition={{ delay: 0.25, duration: 0.7, times: [0, 0.6, 1] }} />
            <motion.div className="sp-disc" initial={{ scale: 3, rotate: -200, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 160, damping: 13, delay: 0.05 }}>
              <span className="sp-label" />
            </motion.div>
          </div>
          <div className="sp-title">
            {letters.map((ch, i) => (
              <motion.span
                key={i}
                className={i > 5 ? 'em' : ''}
                initial={{ opacity: 0, y: 60, scale: 0.4, rotate: i % 2 ? 12 : -12 }}
                animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
                transition={{ delay: 0.45 + i * 0.05, type: 'spring', stiffness: 420, damping: 14 }}
              >
                {ch === ' ' ? ' ' : ch}
              </motion.span>
            ))}
          </div>
          <motion.div className="sp-sub" initial={{ opacity: 0, y: 10, letterSpacing: '0.6em' }} animate={{ opacity: 1, y: 0, letterSpacing: '0.3em' }} transition={{ delay: 1.15, duration: 0.6 }}>
            Blind ranken · Song für Song
          </motion.div>
          {out
            ? ['b1', 'b2', 'b3'].map((b, i) => (
                <motion.div key={b} className={'sp-band ' + b} initial={{ x: '-130%' }} animate={{ x: '130%' }} transition={{ duration: 0.75, delay: i * 0.05, ease: [0.7, 0, 0.3, 1] }} />
              ))
            : null}
        </motion.div>
      ) : null}
    </AnimatePresence>
  )
}
