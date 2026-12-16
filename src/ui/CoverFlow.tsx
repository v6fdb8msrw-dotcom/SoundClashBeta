import { useEffect, useState } from 'react'
import { env } from '../app/store'
import { N, pcol, pname, pts, sdArt } from '../core/game'
import type { State } from '../core/types'
import { picBigOf, picOf } from '../services/catalog'
import { Music2 } from './icons'

/**
 * Rückblick am Rundenende als Coverflow (Tims Wunsch): die Sieger-Songs jedes Battles als Cover in
 * einer Reihe, das mittlere groß und frontal, die anderen schräg nach hinten gedreht, mit Spiegelung
 * am Boden. Läuft von selbst durch, Tippen auf ein Cover holt es nach vorn. Rein optisch –
 * der ausführliche Rückblick (.recap) bleibt darunter.
 */
interface Item {
  key: string
  label: string
  cover: string
  who: number
  title: string
  pt: number
}

function items(S: State): Item[] {
  const out: Item[] = []
  const reg = S.sd && S.regular ? S.regular : null
  const winners = reg ? reg.winners : S.winners
  const songs = reg ? reg.songs : S.songs
  const n = S.sd && !reg ? 0 : N(S)
  for (let i = 0; i < n; i++) {
    const w = winners[i]
    if (!w) continue
    const a = S.lineup[w]?.[i] || ''
    const so = (songs[w] || [])[i]
    out.push({ key: 'd' + i, label: '#' + (i + 1), cover: so?.cover || picBigOf(a) || picOf(a) || '', who: w, title: so?.title || a, pt: pts(S, i + 1) })
  }
  if (S.sd && S.winners[0]) {
    const w = S.winners[0]
    const a = sdArt(S, w) || ''
    const so = (S.songs[w] || [])[0]
    out.push({ key: 'sd', label: 'SD', cover: so?.cover || picBigOf(a) || picOf(a) || '', who: w, title: so?.title || a, pt: 1 })
  }
  return out
}

export function CoverFlow({ S }: { S: State }) {
  const list = items(S)
  const [cur, setCur] = useState(0)
  const [hold, setHold] = useState(false)
  useEffect(() => {
    if (env.reduce || hold || list.length < 2) return
    const t = setInterval(() => setCur((c) => (c + 1) % list.length), 2400)
    return () => clearInterval(t)
  }, [hold, list.length])
  if (!list.length) return null
  return (
    <div className="cflow" aria-label="Rückblick: Sieger-Songs dieser Runde" onPointerEnter={() => setHold(true)} onPointerLeave={() => setHold(false)}>
      <div className="cf-stage">
        {list.map((it, k) => {
          const d = k - cur,
            ad = Math.abs(d)
          const style = {
            ['--pc' as string]: pcol(S, it.who),
            transform: `translateX(${d === 0 ? 0 : Math.sign(d) * (62 + (ad - 1) * 34)}%) translateZ(${d === 0 ? 0 : -140 - ad * 30}px) rotateY(${d === 0 ? 0 : -Math.sign(d) * 52}deg)`,
            zIndex: 50 - ad,
            opacity: ad > 3 ? 0 : 1,
          }
          return (
            <button key={it.key} type="button" className={'cf-item' + (d === 0 ? ' on' : '')} style={style} onClick={() => setCur(k)} tabIndex={-1} aria-hidden={d !== 0}>
              <span className="cf-cover gloss">{it.cover ? <img src={it.cover} alt="" /> : <Music2 />}</span>
            </button>
          )
        })}
      </div>
      <div className="cf-cap" key={cur} style={{ ['--pc' as string]: pcol(S, list[cur].who) }}>
        <span className="cf-pos">{list[cur].label}</span>
        <span className="cf-title">{list[cur].title}</span>
        <span className="cf-who">
          {pname(S, list[cur].who)} · +{list[cur].pt}
        </span>
      </div>
    </div>
  )
}
