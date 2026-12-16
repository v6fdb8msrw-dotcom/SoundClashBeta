import { motion } from 'motion/react'
import { useState } from 'react'
import { dispatch, env } from '../app/store'
import { N, pcol, pname } from '../core/game'
import type { State } from '../core/types'
import { AvImg, Btn } from '../ui/primitives'
import { Pencil } from '../ui/icons'

/**
 * „Was läuft?“ (MECHANIK §15): Vor der letzten Situation schreibt der Letztplatzierte die Karte selbst –
 * am eigenen Handy oder hier am Hauptgerät. Wer nicht will, nimmt die Karte aus dem Stapel.
 */
export function SituWrite({ S }: { S: State }) {
  const w = S.situWriter || 1
  const drawn = (S.situCards || [])[N(S) - 1] || ''
  const [text, setText] = useState('')
  return (
    <div className="situwrite" style={{ ['--pc' as string]: pcol(S, w) }}>
      <p className="kicker">Runde {S.round} · letzte Situation</p>
      <motion.div className="sw-who" initial={env.reduce ? false : { y: -40, opacity: 0, scale: 0.8 }} animate={{ y: 0, opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 240, damping: 15 }}>
        <AvImg S={S} p={w} className="sw-av" />
        <h2 className="sw-title">{pname(S, w)} schreibt die letzte Karte</h2>
        <p className="sw-sub">Wer hinten liegt, bestimmt die letzte Situation. {S.phoneMode ? 'Am eigenen Handy – oder hier.' : ''}</p>
      </motion.div>
      <motion.div className="situcard sw-card" initial={env.reduce ? false : { rotateY: -90, opacity: 0 }} animate={{ rotateY: 0, opacity: 1 }} transition={{ delay: 0.15, type: 'spring', stiffness: 170, damping: 18 }}>
        <span className="sc-label">Deine Situation</span>
        <textarea
          id="situText"
          className="sc-input"
          maxLength={160}
          rows={3}
          placeholder="Du stehst … welcher Song läuft?"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </motion.div>
      <div className="row">
        <Btn id="situSend" className={text.trim() ? 'ready' : ''} disabled={!text.trim()} onClick={() => dispatch({ type: 'situCard', text })}>
          <Pencil /> Karte spielen
        </Btn>
        <Btn className="ghost" id="situSkip" onClick={() => dispatch({ type: 'situSkip' })}>
          Karte aus dem Stapel nehmen
        </Btn>
      </div>
      {drawn ? <p className="hint sw-drawn">Aus dem Stapel käme: „{drawn}“</p> : null}
    </div>
  )
}
