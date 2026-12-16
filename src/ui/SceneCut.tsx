import { motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { env } from '../app/store'
import { N, pname, pts } from '../core/game'
import { Vinyl } from './Vinyl'
import { Crown } from './icons'
import { pop, swoosh, thump } from '../services/sfx'
import type { State } from '../core/types'

/**
 * Überblendungen zwischen den Spielphasen: Wisch von links nach rechts mit Titelkarte, in beiden
 * Modi gleich. Rein optisch, blockiert keine Eingaben; bei „Bewegung reduzieren“ aus.
 */

interface Cut {
  key: string
  title: string
  sub?: string
  /** Art der Wisch-Überblendung */
  kind: 'roll' | 'battle' | 'vs' | 'plain' | 'final'
  num?: number
  /** Großer Show-Übergang (Jackbox-Stil) für Rundenstart, erste Battle und Abpfiff */
  show?: boolean
}

/** Die drei großen Momente (Tims Wunsch): Rundenstart → Rad, Rad → erste Battle, Battles → Siegerehrung. */
function showOf(cut: Cut | null, prevKey: string | null, S: State): Cut | null {
  if (!cut) return cut
  // „Was läuft?“ startet ohne Rad: großer Auftakt direkt zur ersten Situation
  if (S.situ && !S.sd && S.duel === 0 && /^(pick|songs)-/.test(cut.key) && (!prevKey || prevKey.startsWith('round'))) return { ...cut, title: 'Was läuft?', sub: 'Runde ' + S.round + ' · ' + N(S) + ' Situationen', kind: 'roll', show: true }
  if (cut.kind === 'roll') return { ...cut, show: true, title: cut.title, sub: cut.sub }
  if (prevKey && prevKey.startsWith('draft') && /^(pick|songs|duel|listen)-/.test(cut.key)) return { ...cut, key: cut.key, title: 'Let’s Battle', sub: 'Die Songs entscheiden', kind: 'battle', show: true, num: undefined }
  if (cut.key.startsWith('round-') || cut.key === 'final') return { ...cut, show: true }
  return cut
}

/**
 * Normaler Modus („An diesem Gerät“): verspielte Wisch-Überblendung von links nach rechts zwischen
 * den Spielphasen – Start → Drehrad → Song Battle 1 → Song Battle 2 … → Endstand.
 */
function wipeOf(S: State, prevKey: string | null): Cut | null {
  const d = S.round + '-' + (S.sd ? 'sd' : S.duel)
  const n = S.duel + 1
  const p = pts(S, n)
  const last = !S.sd && n === N(S)
  const battle = S.sd ? 'Sudden Death' : (S.situ ? 'Situation ' : 'Song Battle ') + n
  const classic = !S.scoring || S.scoring === 'classic'
  const slot = S.sd ? 'Ein Song. Eine Entscheidung.' : last ? 'Das letzte Battle · ×' + p : classic && p === 2 ? 'Platz #' + n + ' · doppelte Punkte' : 'Platz #' + n + (classic ? '' : ' · ' + p + (p === 1 ? ' Punkt' : ' Punkte'))
  switch (S.screen) {
    case 'draft': {
      const DRAW = ['Das Rad entscheidet', 'Wer zieht wen?', 'Neue Runde, neues Glück']
      return { key: 'draft-' + S.round + (S.T ? '-' + S.T.r + '-' + S.T.m : ''), title: DRAW[(S.round - 1) % DRAW.length], sub: 'Runde ' + S.round + ' · blind ziehen, blind setzen', kind: 'roll' }
    }
    case 'pick':
      return { key: 'pick-' + d, title: battle, sub: slot + ' · wähl deinen Song', kind: 'battle', num: S.sd ? undefined : n }
    case 'songs':
      return { key: 'songs-' + S.round + (S.sd ? '-sd' : ''), title: S.sd ? 'Sudden Death' : 'Plattenkiste', sub: S.sd ? 'Ein Song. Eine Entscheidung.' : 'alle Songs vorab wählen', kind: 'plain' }
    case 'duel':
      // Nach der Songwahl desselben Duells nur noch das „VS“, sonst die Battle-Nummer
      return prevKey === 'pick-' + d
        ? { key: 'duel-' + d, title: 'VS', sub: battle + ' · wer hat den besseren Song?', kind: 'vs' }
        : { key: 'duel-' + d, title: battle, sub: slot, kind: 'battle', num: S.sd ? undefined : n }
    case 'situWrite':
      return { key: 'situw-' + S.round, title: 'Letzte Karte', sub: (S.situWriter ? pname(S, S.situWriter) : '') + ' schreibt die Situation', kind: 'plain' }
    case 'round':
      return { key: 'round-' + S.round, title: 'Abpfiff', sub: 'Runde ' + S.round + ' ist entschieden', kind: 'final' }
    case 'final':
      return { key: 'final', title: 'Die Krönung', sub: 'Wer holt die Krone?', kind: 'final' }
    case 'bracket':
      return { key: 'bracket-' + (S.T ? S.T.r + '-' + S.T.m : ''), title: 'Turnierbaum', sub: 'Wer kommt weiter?', kind: 'plain' }
  }
  return null
}

function cutOf(S: State, prevKey: string | null): Cut | null {
  if (!S.phoneMode) return wipeOf(S, prevKey)
  // Handy-Modus: dieselbe Wisch-Überblendung wie im normalen Modus (Tims Wunsch), eigene Texte
  const d = S.round + '-' + (S.sd ? 'sd' : S.duel)
  switch (S.screen) {
    case 'pick': {
      const w = wipeOf(S, prevKey)
      return w && { ...w, sub: (S.sd ? 'Ein Song. Eine Entscheidung.' : 'Platz #' + (S.duel + 1)) + ' · Songwahl am Handy' }
    }
    case 'songs': {
      const w = wipeOf(S, prevKey)
      return w && { ...w, sub: 'alle Songs am Handy wählen' }
    }
    case 'listen': {
      const L = S.listen
      if (!L) return null
      const p = L.order[L.idx]
      return L.idx === 0
        ? { key: 'listen-' + d + '-0', title: 'Alle haben gewählt', sub: pname(S, p) + ' deckt zuerst auf', kind: 'plain' }
        : { key: 'listen-' + d + '-' + L.idx, title: pname(S, p) + ' ist dran', sub: 'Song ' + (L.idx + 1) + ' von ' + L.order.length, kind: 'plain' }
    }
    case 'duel':
      return { key: 'duel-' + d, title: 'VS', sub: S.audience ? 'Jetzt am Handy abstimmen' : 'Wer hat den besseren Song?', kind: 'vs' }
  }
  return wipeOf(S, prevKey)
}

export function SceneCut({ S }: { S: State }) {
  const last = useRef<string | null>(null)
  const cut = showOf(cutOf(S, last.current), last.current, S)
  const [shown, setShown] = useState<Cut | null>(null)
  const key = cut?.key ?? null
  useEffect(() => {
    if (key === last.current) return
    last.current = key
    if (!cut || env.reduce) return
    setShown(cut)
    // Ton zum Übergang: großer Moment = Wusch + Schlag, sonst leiser Wusch
    if (cut.show) {
      swoosh(0.55, 0.16)
      thump(SHOW * 0.19 + 0.12, 95, 0.3)
      pop(SHOW * 0.32, 880)
    } else swoosh(0.5, 0.07)
    const t = setTimeout(() => setShown(null), (cut.show ? SHOW : WIPE) * 1000 + 50)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  if (!shown) return null
  return shown.show ? <Show cut={shown} /> : <Wipe cut={shown} />
}

const WIPE = 2.8
const SHOW = 3

/**
 * Großer Show-Übergang (Jackbox-/Mario-Party-Stil): schräge Farbbänder in den Album-Farben schießen
 * versetzt ins Bild, der Titel knallt mit Überschwung herein, ein Strahlenkranz dreht sich dahinter,
 * dann ziehen die Bänder nach rechts ab. Nur Verschieben und Skalieren (GPU), blockiert keine Eingaben.
 */
function Show({ cut }: { cut: Cut }) {
  const bands = ['b1', 'b2', 'b3', 'b4']
  const ease = [0.7, 0, 0.2, 1] as const
  return (
    <div className={'showcut sc-' + cut.kind} key={cut.key} aria-hidden>
      {bands.map((b, i) => (
        <motion.div
          key={b}
          className={'sc-band ' + b}
          initial={{ x: '-130%' }}
          animate={{ x: ['-130%', '0%', '0%', '130%'] }}
          transition={{ duration: SHOW, times: [0, 0.16, 0.8, 0.97], ease, delay: i * 0.05 }}
        />
      ))}
      <motion.div className="sc-rays" initial={{ opacity: 0, scale: 0.4, rotate: 0 }} animate={{ opacity: [0, 0.9, 0.9, 0], scale: [0.4, 1, 1.1, 1.3], rotate: 70 }} transition={{ duration: SHOW, times: [0.12, 0.25, 0.75, 0.88], ease: 'easeOut' }} />
      <motion.div className="sc-card" initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 1, 0], x: [0, 0, 0, 160] }} transition={{ duration: SHOW, times: [0.17, 0.2, 0.76, 0.86] }}>
        {cut.kind === 'roll' ? (
          <motion.span className="sc-icon" initial={{ x: -220, rotate: -360, opacity: 0 }} animate={{ x: 0, rotate: 0, opacity: 1 }} transition={{ delay: SHOW * 0.2, duration: 0.7, ease: [0.2, 0.9, 0.25, 1] }}>
            <Vinyl spinning size={96} />
          </motion.span>
        ) : null}
        {cut.kind === 'final' ? (
          <motion.span className="sc-icon sc-crown" initial={{ y: -80, rotate: -25, opacity: 0 }} animate={{ y: 0, rotate: 0, opacity: 1 }} transition={{ delay: SHOW * 0.24, type: 'spring', stiffness: 300, damping: 12 }}>
            <Crown size={74} strokeWidth={1.6} />
          </motion.span>
        ) : null}
        <motion.b className="sc-title" initial={{ scale: 2.6, rotate: -6, opacity: 0 }} animate={{ scale: [2.6, 0.92, 1.04, 1], rotate: [-6, 2, -1.5, -2], opacity: [0, 1, 1, 1] }} transition={{ delay: SHOW * 0.19, duration: 0.65, times: [0, 0.55, 0.8, 1], ease: 'easeOut' }}>
          {cut.title}
        </motion.b>
        {cut.sub ? (
          <motion.small className="sc-sub" initial={{ opacity: 0, y: 16, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: SHOW * 0.32, type: 'spring', stiffness: 320, damping: 20 }}>
            {cut.sub}
          </motion.small>
        ) : null}
      </motion.div>
    </div>
  )
}

/**
 * Wisch-Überblendung von links nach rechts: eine Fläche in den Farben des gewählten Albums gleitet
 * mit einer leuchtenden Kante durchs Bild, der Titel baut sich Wort für Wort auf, dann zieht die
 * Fläche nach rechts weiter und gibt die neue Szene frei. Nur Verschieben (GPU) – läuft flüssig.
 */
function Wipe({ cut }: { cut: Cut }) {
  const ease = [0.65, 0, 0.35, 1] as const
  const words = cut.title.split(' ')
  return (
    <div className={'phasewipe pw-' + cut.kind} key={cut.key} aria-hidden>
      <motion.div className="pw-ghost" initial={{ x: '-110%' }} animate={{ x: ['-110%', '0%', '0%', '110%'] }} transition={{ duration: WIPE, times: [0, 0.18, 0.76, 0.95], ease }} />
      <motion.div className="pw-panel" initial={{ x: '-115%' }} animate={{ x: ['-115%', '0%', '0%', '115%'] }} transition={{ duration: WIPE, times: [0.02, 0.2, 0.78, 1], ease }}>
        <span className="pw-edge lead" />
        <span className="pw-edge trail" />
      </motion.div>
      <motion.div className="pw-card" initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 1, 0], x: [0, 0, 18, 120] }} transition={{ duration: WIPE, times: [0.14, 0.22, 0.74, 0.88], ease: 'easeInOut' }}>
        {cut.num ? (
          <motion.span className="pw-num" initial={{ scale: 1.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: WIPE * 0.18, duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }}>
            {cut.num}
          </motion.span>
        ) : null}
        {cut.kind === 'roll' ? (
          <motion.span className="pw-disc" initial={{ x: -180, rotate: -270, opacity: 0 }} animate={{ x: 0, rotate: 0, opacity: 1 }} transition={{ delay: WIPE * 0.16, duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }}>
            <Vinyl spinning size={84} />
          </motion.span>
        ) : null}
        {cut.kind === 'final' ? (
          <motion.span className="pw-crown" initial={{ y: -40, rotate: -20, opacity: 0 }} animate={{ y: 0, rotate: 0, opacity: 1 }} transition={{ delay: WIPE * 0.18, type: 'spring', stiffness: 260, damping: 14 }}>
            👑
          </motion.span>
        ) : null}
        <b className={'pw-title' + (cut.kind === 'vs' ? ' pw-vs' : '')}>
          {words.map((w, i) => (
            <span className="pw-wmask" key={i}>
              <motion.span className="pw-word" initial={{ y: '105%' }} animate={{ y: '0%' }} transition={{ delay: WIPE * 0.2 + i * 0.08, duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }}>
                {w}
              </motion.span>
            </span>
          ))}
        </b>
        {cut.sub ? (
          <motion.small initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: WIPE * 0.27, duration: 0.4 }}>
            {cut.sub}
          </motion.small>
        ) : null}
        <span className="pw-eq">
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
      </motion.div>
    </div>
  )
}
