import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { mmss } from '../core/game'
import type { RpsSign, Track } from '../core/types'
import { play, stopAudio } from '../services/audio'
import { picOf } from '../services/catalog'
import { MQ, TQ, dzSearchArtist, loadTopsFor, markFree, onSongQuery, trackList } from '../services/deezer'
import { Eq, useAudio, useDeezer } from '../ui/primitives'
import { RPS, RpsIcon, rpsLabel } from '../ui/Rps'
import { Vinyl } from '../ui/Vinyl'
import { ask, chooseRole, connect, getClient, lastHeard, subscribeClient } from './client'
import { viewArtist, type HostView, type Role } from './protocol'

/**
 * Handy-Begleiter (Seite nach dem QR-Scan). Gespielt und abgespielt wird auf dem Hauptgerät;
 * das Handy schickt Wünsche, die dort wie ein Tippen ausgeführt werden.
 * Spieler: drehen, blind setzen, Songs wählen (Hörprobe leise am Handy), abstimmen, Line-up.
 * Publikum: abstimmen und sehen, welcher Song gerade läuft und von wem er ist.
 */

const vib = (p: number | number[]) => {
  try {
    navigator.vibrate?.(p)
  } catch {
    // nicht unterstützt
  }
}

function Avatar({ src, color, size = 40 }: { src?: string; color: string; size?: number }) {
  return src ? (
    <img className="r-av" src={src} alt="" style={{ width: size, height: size, boxShadow: `0 0 0 2px ${color}, 0 0 18px -4px ${color}` }} />
  ) : (
    <span className="r-av" style={{ width: size, height: size, background: color }} />
  )
}

function ArtistPic({ V, name, size = 44, round }: { V: HostView; name: string; size?: number; round?: boolean }) {
  const u = V.pics[name] || picOf(name)
  return u ? (
    <img className={'r-pic' + (round ? ' round' : '')} src={u} alt="" style={{ width: size, height: size }} />
  ) : (
    <span className={'r-pic ph' + (round ? ' round' : '')} style={{ width: size, height: size }}>
      ♪
    </span>
  )
}

function Dots() {
  return (
    <span className="dots" aria-hidden>
      <i />
      <i />
      <i />
    </span>
  )
}

/** Oberer „Bühnen“-Bereich: großer Status in Spielerfarbe. */
function Hero({ color, kicker, title, sub, pulse, children }: { color: string; kicker: string; title: React.ReactNode; sub?: React.ReactNode; pulse?: boolean; children?: React.ReactNode }) {
  return (
    <motion.section className={'r-hero' + (pulse ? ' pulse' : '')} style={{ ['--pc' as string]: color }} initial={{ opacity: 0, y: 16, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 24 }}>
      <span className="r-hero-glow" aria-hidden />
      <p className="r-kicker">{kicker}</p>
      <h2 className="r-title">{title}</h2>
      {sub ? <p className="r-sub">{sub}</p> : null}
      {children}
    </motion.section>
  )
}

function RolePicker({ code, V, avatars }: { code: string; V: HostView; avatars: Record<number, string> }) {
  return (
    <div className="r-roles">
      <Vinyl spinning size={120} className="r-roles-vinyl" />
      <p className="r-kicker">Code {code}</p>
      <h2 className="r-title big">Wer bist du?</h2>
      <div className="r-rolegrid">
        {V.names.map((n, j) => (
          <motion.button
            key={j}
            className={'r-role' + (V.online.includes(j + 1) ? ' taken' : '')}
            style={{ ['--pc' as string]: V.colors[j + 1] }}
            data-role={j + 1}
            whileTap={{ scale: 0.94 }}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: j * 0.05 }}
            onClick={() => (vib(20), chooseRole(code, j + 1))}
          >
            <Avatar src={avatars[j + 1]} color={V.colors[j + 1]} size={56} />
            <span>{n}</span>
            {V.online.includes(j + 1) ? <small>schon verbunden</small> : <small>{j === 0 ? 'Spieler 1 · Spielleiter' : 'Spieler ' + (j + 1)}</small>}
          </motion.button>
        ))}
      </div>
      <button className="r-aud" data-role="audience" onClick={() => (vib(20), chooseRole(code, 'audience'))}>
        🙋 Ich schaue zu und stimme ab
      </button>
    </div>
  )
}

/** Songwahl auf dem Handy: Top-Tracks des Künstlers, Suche, Vorschau leise am Handy. */
function SongPicker({ V, me, i, artist }: { V: HostView; me: number; i: number; artist: string }) {
  useDeezer()
  const { playing } = useAudio()
  const key = 'r' + i
  useEffect(() => {
    // „Was läuft?“: freie Suche, ohne Suchbegriff die Charts
    if (V.situ) void markFree([artist])
    else void loadTopsFor([artist], { genre: () => V.genre, eras: () => 'off' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [artist])
  const { list, stale } = trackList(key, artist)
  const chosen = (V.songs[me] || [])[i]
  const [manual, setManual] = useState(MQ[key] || '')
  return (
    <div className="r-picker">
      <div className="r-searchwrap">
        <span aria-hidden>⌕</span>
        <input type="text" className="r-search" placeholder="Song suchen…" defaultValue={TQ[key] || ''} onChange={(e) => onSongQuery(key, artist, e.target.value)} autoComplete="off" />
      </div>
      <p className="r-label">
        {(TQ[key] || '').trim() ? 'Suchergebnisse' : V.situ ? 'Aktuelle Charts · oder such jeden Song' : 'Top Tracks'}
        {stale ? ' · sucht…' : ''}
      </p>
      <div className="r-tracks">
        {list === null ? (
          <p className="r-hint">
            Lade Top-Tracks <Dots />
          </p>
        ) : !list.length ? (
          <p className="r-hint">Nichts gefunden — trag den Song unten von Hand ein.</p>
        ) : (
          list.slice(0, 40).map((t: Track, j: number) => {
            const k = 'rt' + i + '_' + j
            const cov = (t.album && (t.album.cover_medium || t.album.cover_small)) || ''
            const isSel = !!chosen && (chosen.id !== undefined ? String(chosen.id) === String(t.id) : chosen.title === (t.title_short || t.title))
            return (
              <motion.div
                key={k + t.id}
                className={'r-trk' + (isSel ? ' on' : '') + (playing === k ? ' playing' : '')}
                data-rpick={j}
                onClick={() => (vib(15), ask({ t: 'pickSong', i, track: t }))}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: Math.min(j, 12) * 0.02 }}
              >
                <span className="r-rank">{String(j + 1).padStart(2, '0')}</span>
                <span className="r-cov">{cov ? <img src={cov} alt="" /> : <span className="r-pic ph">♪</span>}</span>
                <span className="r-meta">
                  <b>{t.title_short || t.title}</b>
                  <small>
                    {t.artist?.name || artist} · {mmss(t.duration)}
                  </small>
                </span>
                {isSel ? <span className="r-check">✓</span> : null}
                <button
                  className={'r-pv' + (playing === k ? ' on' : '')}
                  aria-label="Vorschau auf dem Handy"
                  onClick={(e) => {
                    e.stopPropagation()
                    play(t.preview || '', k, cov)
                  }}
                >
                  {playing === k ? '⏸' : '▶'}
                  <Eq on={playing === k} />
                </button>
              </motion.div>
            )
          })
        )}
      </div>
      <div className="r-manual">
        <input type="text" placeholder="Song fehlt? Titel eintippen" value={manual} onChange={(e) => (setManual(e.target.value), (MQ[key] = e.target.value))} />
        <button
          onClick={() => {
            if (!manual.trim()) return
            ask({ t: 'manualSong', i, text: manual })
            setManual('')
            MQ[key] = ''
          }}
        >
          Übernehmen
        </button>
      </div>
    </div>
  )
}

function MyLineup({ V, me }: { V: HostView; me: number }) {
  const n = V.sd ? 1 : V.size
  const next = ['pick', 'duel', 'songs', 'listen'].includes(V.screen) ? V.duel : -1
  const rows = []
  for (let i = 0; i < n; i++) {
    const a = viewArtist(V, me, i)
    const so = (V.songs[me] || [])[i]
    const w = V.winners[i]
    rows.push(
      <div key={i} className={'r-slot' + (i === next ? ' next' : '') + (w ? (w === me ? ' won' : ' lost') : '')}>
        <span className="r-pos">{V.sd ? 'SD' : '#' + (i + 1)}</span>
        {a ? <ArtistPic V={V} name={a} size={42} round /> : <span className="r-pic ph round">?</span>}
        <span className="r-meta">
          <b>{a || 'noch frei'}</b>
          <small>{so ? '♫ ' + so.title : a ? 'kein Song gewählt' : ''}</small>
        </span>
        {!V.sd && V.slotPts[i] === 2 ? <span className="r-x2">×2</span> : null}
        {i === next ? <span className="r-nextbadge">jetzt</span> : w === me ? <span className="r-won">+{V.sd ? 1 : V.slotPts[i]}</span> : null}
      </div>,
    )
  }
  return (
    <section className="r-card">
      <p className="r-kicker">Dein Line-up · {V.scores[me] || 0} Punkte</p>
      {rows}
    </section>
  )
}

/** „Was läuft?“ (MECHANIK §15): wer hinten liegt, schreibt am Handy die letzte Situation. */
function SituWritePhone({ V, me, avatars }: { V: HostView; me: number; avatars: Record<number, string> }) {
  const w = V.situWriter || 0
  const [text, setText] = useState('')
  if (w !== me) {
    return (
      <Hero color={V.colors[w] || 'var(--primary)'} kicker="Was läuft? · letzte Situation" title={<>{V.names[w - 1]} schreibt die letzte Karte</>} sub="Wer hinten liegt, bestimmt die letzte Situation.">
        <div className="r-draw">
          <Avatar src={avatars[w]} color={V.colors[w]} size={72} />
        </div>
      </Hero>
    )
  }
  return (
    <>
      <Hero color={V.colors[me]} kicker="Du liegst hinten" title="Schreib die letzte Karte" sub="Eine Situation – alle suchen den Song, der dazu laufen muss." pulse />
      <section className="r-card r-situwrite">
        <textarea className="r-situ-input" data-rsitu maxLength={160} rows={4} placeholder="Du stehst … welcher Song läuft?" value={text} onChange={(e) => setText(e.target.value)} />
        <div className="r-actions">
          <button className="r-primary" data-rsitusend disabled={!text.trim()} onClick={() => (vib([20, 30, 20]), ask({ t: 'situCard', text }))}>
            Karte spielen
          </button>
          <button className="r-ghost" onClick={() => ask({ t: 'situSkip' })}>
            Karte aus dem Stapel
          </button>
        </div>
      </section>
    </>
  )
}

/**
 * Sudden Death im Handy-Modus (MECHANIK §13): erst Schere-Stein-Papier, wer zuerst wählt,
 * dann wählt einer nach dem anderen einen Song des gemeinsamen Künstlers (jeder Song nur einmal).
 */
function sdGate(V: HostView, p: number, avatars: Record<number, string>) {
  if (!V.sd) return null
  const art = Object.values(V.sdArt || {})[0] || ''
  if (V.rps?.purpose === 'order' && !V.rps.winner) {
    return (
      <>
        <Hero color="var(--primary)" kicker="Sudden Death" title="Wer wählt zuerst?" sub={'Alle haben ' + art + ' – wer gewinnt, schnappt sich den besten Song.'} />
        <RpsPhone V={V} me={p || 'audience'} avatars={avatars} />
      </>
    )
  }
  const turn = V.sdTurn
  if (turn && turn !== p && !(p && V.ready[p])) {
    return (
      <Hero color={V.colors[turn]} kicker="Sudden Death · Songwahl" title={<>{V.names[turn - 1]} wählt zuerst</>} sub={p && V.parts.includes(p) ? 'Gleich bist du dran – denselben Song kannst du nicht nehmen.' : 'Danach die anderen.'}>
        <div className="r-draw">
          <Avatar src={avatars[turn]} color={V.colors[turn]} size={72} />
        </div>
      </Hero>
    )
  }
  return null
}

/**
 * Schere-Stein-Papier am Handy (MECHANIK §13): Wer im Gleichstand ist, tippt geheim sein Zeichen.
 * Alle anderen sehen, wer schon gewählt hat. Die Auflösung läuft groß am Hauptgerät.
 */
function RpsPhone({ V, me, avatars }: { V: HostView; me: Role; avatars: Record<number, string> }) {
  const R = V.rps!
  const p = typeof me === 'number' ? me : 0
  const [mine, setMine] = useState<{ n: number; v: RpsSign } | null>(null)
  const inGame = !!p && R.alive.includes(p) && !R.winner
  const picked = R.picked.includes(p) || mine?.n === R.n
  const last = R.last && R.last.n === R.n - 1 ? R.last : null
  const wasOut = !!p && !!last && last.out.includes(p)
  const vsNames = R.alive.map((q) => V.names[q - 1]).join(' vs ')
  return (
    <section className={'r-card r-rps' + (R.winner ? ' done' : '')}>
      <p className="r-kicker">{R.winner ? 'Entschieden' : 'Schere · Stein · Papier' + (R.n > 1 ? ' · Runde ' + R.n : '')}</p>
      {R.winner ? (
        <motion.div className="r-rps-win" initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 16 }} style={{ ['--pc' as string]: V.colors[R.winner] }}>
          <Avatar src={avatars[R.winner]} color={V.colors[R.winner]} size={56} />
          <b>{R.purpose === 'order' ? (R.winner === p ? 'Du wählst zuerst!' : V.names[R.winner - 1] + ' wählt zuerst') : R.winner === p ? 'Du gewinnst!' : V.names[R.winner - 1] + ' gewinnt'}</b>
        </motion.div>
      ) : inGame ? (
        picked ? (
          <div className="r-rps-wait">
            {mine?.n === R.n ? (
              <motion.span className="r-rps-chosen" initial={{ scale: 0.5, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 320, damping: 15 }}>
                <RpsIcon v={mine.v} size={54} />
              </motion.span>
            ) : null}
            <b>{mine?.n === R.n ? rpsLabel(mine.v) + ' – gewählt' : 'Gewählt'}</b>
            <small>Warte auf {R.alive.filter((q) => q !== p && !R.picked.includes(q)).map((q) => V.names[q - 1]).join(', ') || 'die Auflösung'} …</small>
          </div>
        ) : (
          <>
            <h3 className="r-rps-q">{last?.draw ? 'Unentschieden – nochmal!' : 'Wähl dein Zeichen'}</h3>
            <div className="r-rps-btns">
              {RPS.map((r, i) => (
                <motion.button
                  key={r.v}
                  className="r-rps-btn"
                  data-rrps={r.v}
                  initial={{ y: 24, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ delay: i * 0.06, type: 'spring', stiffness: 300, damping: 20 }}
                  whileTap={{ scale: 0.88, rotate: -6 }}
                  onClick={() => {
                    vib([20, 40, 20])
                    setMine({ n: R.n, v: r.v })
                    ask({ t: 'rps', v: r.v, n: R.n })
                  }}
                >
                  <RpsIcon v={r.v} size={44} />
                  <span>{r.label}</span>
                </motion.button>
              ))}
            </div>
            <p className="r-hint">Geheim – erst wenn alle gewählt haben, wird aufgedeckt.</p>
          </>
        )
      ) : (
        <div className="r-rps-wait">
          <b>{wasOut ? 'Du bist raus' : vsNames}</b>
          <small>
            {R.alive.map((q) => (
              <span key={q} className={'r-rps-chip' + (R.picked.includes(q) ? ' on' : '')} style={{ ['--pc' as string]: V.colors[q] }}>
                {V.names[q - 1]} {R.picked.includes(q) ? '✓' : '…'}
              </span>
            ))}
          </small>
        </div>
      )}
    </section>
  )
}

/** Abstimmen und „läuft gerade“: deutlich, wer welchen Song gewählt hat. */
function Vote({ V, me, mineVote, avatars }: { V: HostView; me: Role; mineVote: number | null; avatars: Record<number, string> }) {
  const total = Object.values(V.tally || {}).reduce((a, b) => a + b, 0) || 1
  const done = V.votePhase === 'result'
  // Abgestimmt wird im Versus-Screen (Handy-Modus: erst wenn alle Songs aufgedeckt sind)
  const canVote = V.screen === 'duel' && V.audience && V.votePhase === 'tally'
  // Mit Handys bleibt geheim, wer wofür gestimmt hat, bis die Abstimmung zu ist (MECHANIK §16)
  const secret = canVote && V.phoneMode
  const i = V.sd ? 0 : V.duel
  return (
    <section className="r-vote">
      {V.parts.map((p) => {
        const a = viewArtist(V, p, V.duel) || ''
        const so = (V.songs[p] || [])[i]
        const v = V.tally[p] || 0
        const pct = Math.round((v / total) * 100)
        const mine = mineVote === p
        const now = V.nowPlaying === p
        const who = (V.voters || {})[p] || []
        // Für den eigenen Song kann man nicht stimmen (Tims Vorgabe)
        const own = me === p
        const can = canVote && !own
        return (
          <motion.button
            key={p}
            layout
            className={'r-vbtn' + (mine ? ' mine' : '') + (own ? ' own' : '') + (now ? ' now' : '') + (done && V.voteWinner === p ? ' win' : '')}
            style={{ ['--pc' as string]: V.colors[p] }}
            data-rvote={p}
            disabled={!can}
            whileTap={can ? { scale: 0.97 } : undefined}
            onClick={() => {
              if (!can) return
              vib(25)
              ask({ t: 'vote', p, key: V.duelKey })
            }}
          >
            {V.audience && !secret ? <span className="r-vfill" style={{ width: pct + '%' }} /> : null}
            <span className="r-vtop">
              <Avatar src={avatars[p]} color={V.colors[p]} size={30} />
              <b className="r-vwho">{V.names[p - 1]}</b>
              <span className="r-vlabel">{own ? 'dein Song' : 'hat gewählt'}</span>
              {now ? (
                <span className="r-now">
                  <span className="r-eq" aria-hidden>
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                  läuft gerade
                </span>
              ) : null}
            </span>
            <span className="r-vbody">
              {so?.cover ? <img className="r-vcover" src={so.cover} alt="" /> : <ArtistPic V={V} name={a} size={56} />}
              <span className="r-meta">
                <b>{so?.title || 'Kein Song gewählt'}</b>
                {V.situ ? null : <small>{a}</small>}
              </span>
              {V.audience && !secret ? <span className="r-pct">{pct}%</span> : null}
            </span>
            {!secret && who.length ? (
              <span className="r-voters">
                {who.map((r, j) =>
                  r === 'audience' ? (
                    <span key={'a' + j} className="r-voter aud">
                      🙋
                    </span>
                  ) : (
                    <span key={r} className="r-voter" style={{ ['--pc' as string]: V.colors[r] }}>
                      <Avatar src={avatars[r]} color={V.colors[r]} size={18} />
                      {V.names[r - 1]}
                    </span>
                  ),
                )}
              </span>
            ) : null}
            {mine ? <span className="r-mine">✓ Deine Stimme</span> : null}
          </motion.button>
        )
      })}
      <p className="r-hint">
        {!V.audience
          ? 'Ihr entscheidet gemeinsam am Hauptgerät.'
          : done
            ? V.voteWinner
              ? V.names[V.voteWinner - 1] + ' gewinnt die Abstimmung.'
              : V.rps
                ? 'Stimmengleichheit – Schere, Stein, Papier entscheidet.'
                : 'Stimmengleichheit – entscheidet am Hauptgerät.'
            : secret
              ? 'Geheim – aufgedeckt wird, sobald alle gestimmt haben.' + (mineVote ? ' Du kannst noch wechseln.' : '')
              : mineVote
              ? 'Du kannst deine Stimme noch ändern.'
              : typeof me === 'number' && V.parts.includes(me)
                ? 'Tippe auf deinen Favoriten – für deinen eigenen Song kannst du nicht stimmen.'
                : 'Tippe auf deinen Favoriten – eine Stimme pro Handy.'}
      </p>
    </section>
  )
}

/** Aufdecken am Handy: wer dran ist, drückt Play und „Weiter“; alle sehen, was gerade läuft. */
function RevealPhone({ V, me, avatars }: { V: HostView; me: number; avatars: Record<number, string> }) {
  const L = V.listen!
  const cur = L.order[L.idx]
  const i = V.sd ? 0 : V.duel
  const so = (V.songs[cur] || [])[i]
  const a = viewArtist(V, cur, V.duel) || ''
  const mine = me === cur
  const last = L.idx + 1 >= L.order.length
  const playingNow = L.shown && !L.paused
  const label = (V.sd ? 'Sudden Death' : 'Platz #' + (V.duel + 1)) + ' · Song ' + (L.idx + 1) + ' von ' + L.order.length
  return (
    <>
      <Hero
        color={V.colors[cur]}
        kicker={label}
        pulse={mine && !L.shown}
        title={mine ? (L.shown ? 'Dein Song läuft' : 'Du bist dran!') : L.shown ? <>{V.names[cur - 1]}s Song läuft</> : <>{V.names[cur - 1]} deckt auf …</>}
        sub={mine && !L.shown ? 'Drück Play – dein Song läuft groß auf dem Hauptgerät.' : undefined}
      >
        <div className="r-draw">
          <Vinyl cover={L.shown || mine ? so?.cover || undefined : undefined} spinning={playingNow} size={mine ? 170 : 130} color={V.colors[cur]} />
        </div>
        <p className="r-songline">
          <b>{L.shown || mine ? so?.title || 'Kein Song gewählt' : 'Noch geheim'}</b>
          {V.situ ? null : <small>{a}</small>}
        </p>
        {mine ? (
          <div className="r-revealctl">
            <motion.button className={'r-play' + (playingNow ? ' on' : '')} data-rreveal whileTap={{ scale: 0.94 }} onClick={() => (vib(30), ask({ t: 'reveal' }))}>
              {!L.shown ? '▶ Song abspielen' : L.paused ? '▶ Weiter abspielen' : '⏸ Pause'}
            </motion.button>
            {L.shown ? (
              <button className="r-ghost" data-rlnext onClick={() => (vib(20), ask({ t: 'listenNext' }))}>
                {last ? 'Fertig – zum Versus →' : 'Weiter – nächster Spieler →'}
              </button>
            ) : null}
            {L.shown ? <p className="r-hint">Nach 30 Sekunden geht es automatisch weiter.</p> : null}
          </div>
        ) : null}
      </Hero>
      <section className="r-card r-queue">
        <p className="r-kicker">Reihenfolge</p>
        {L.order.map((q, k) => {
          const qso = (V.songs[q] || [])[i]
          const open = k < L.idx || (k === L.idx && L.shown) || q === me
          const now = k === L.idx && playingNow
          return (
            <div key={q} className={'r-qrow' + (k === L.idx ? ' cur' : '') + (k < L.idx ? ' done' : '')} style={{ ['--pc' as string]: V.colors[q] }} data-rq={q}>
              <Avatar src={avatars[q]} color={V.colors[q]} size={34} />
              <span className="r-meta">
                <b>
                  {V.names[q - 1]}
                  {q === me ? ' (du)' : ''}
                </b>
                <small>{open ? '♫ ' + (qso?.title || 'kein Song') : 'noch geheim'}</small>
              </span>
              {now ? (
                <span className="r-now">
                  <span className="r-eq" aria-hidden>
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                  läuft gerade
                </span>
              ) : (
                <span className="r-soon">{k < L.idx ? 'gehört' : k > L.idx ? 'gleich' : L.shown ? 'pausiert' : 'deckt auf'}</span>
              )}
            </div>
          )
        })}
        <p className="r-hint">Abgestimmt wird, wenn alle Songs gelaufen sind.</p>
      </section>
    </>
  )
}

/** Favoriten-Modus: eigene Lieblingskünstler am Handy suchen und in den Topf legen */
function FavPicker({ V, me }: { V: HostView; me: number }) {
  const [q, setQ] = useState('')
  const [res, setRes] = useState<{ name: string; pic: string; fans: number }[]>([])
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const term = q.trim()
    if (term.length < 2) {
      setRes([])
      return
    }
    setBusy(true)
    const t = setTimeout(() => {
      void dzSearchArtist(term, 12)
        .then((a) => {
          // gleichnamige Künstler zusammenfassen (der bekannteste zählt)
          const best = new Map<string, { name: string; pic: string; fans: number }>()
          for (const x of a) {
            const k = x.name.toLowerCase().trim()
            const cur = best.get(k)
            if (!cur || (x.nb_fan || 0) > cur.fans) best.set(k, { name: x.name, pic: x.picture_medium || '', fans: x.nb_fan || 0 })
          }
          setRes([...best.values()])
        })
        .catch(() => setRes([]))
        .finally(() => setBusy(false))
    }, 280)
    return () => clearTimeout(t)
  }, [q])
  const owner = V.favOwner || {}
  const mine = V.pool.filter((a) => owner[a.toLowerCase().trim()] === me)
  const inPool = (n: string) => V.pool.some((a) => a.toLowerCase().trim() === n.toLowerCase().trim())
  const color = V.colors[me]
  return (
    <Hero color={color} kicker="Favoriten-Modus" title="Deine Lieblinge" sub={`${mine.length} im Topf · ungefähr 10 sind ideal`}>
      <input className="r-fav-search" type="search" placeholder="Künstler suchen …" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
      <div className="r-fav-list">
        {busy && !res.length ? (
          <p className="r-hint">
            Sucht <Dots />
          </p>
        ) : null}
        {res.map((a) => {
          const on = inPool(a.name)
          const theirs = on && owner[a.name.toLowerCase().trim()] && owner[a.name.toLowerCase().trim()] !== me
          return (
            <button key={a.name} type="button" className={'r-fav' + (on ? ' on' : '')} disabled={!!theirs} onClick={() => ask({ t: 'favToggle', name: a.name })}>
              {a.pic ? <img src={a.pic} alt="" /> : <span className="r-fav-ph" />}
              <span>
                <b>{a.name}</b>
                <small>{theirs ? 'schon von jemand anderem gewählt' : a.fans >= 1e6 ? (a.fans / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' Mio. Fans' : a.fans >= 1000 ? Math.round(a.fans / 1000) + ' Tsd. Fans' : 'Künstler'}</small>
              </span>
              <i>{on ? '✓' : '+'}</i>
            </button>
          )
        })}
      </div>
      {mine.length ? (
        <div className="r-fav-mine">
          {mine.map((a) => (
            <button key={a} type="button" className="r-fav-chip" onClick={() => ask({ t: 'favToggle', name: a })}>
              {a} <span>×</span>
            </button>
          ))}
        </div>
      ) : null}
    </Hero>
  )
}

function Turn({ code, V, me, avatars }: { code: string; V: HostView; me: Role; avatars: Record<number, string> }) {
  const p = typeof me === 'number' ? me : 0
  const mine = getClient().mine
  const mineVote = mine && mine.key === V.duelKey ? mine.vote : null
  void code
  if (V.screen === 'setup' && V.favMode && p) return <FavPicker V={V} me={p} />
  if (V.screen === 'draft') {
    if (V.spin && V.pool.length > 1) {
      const who = V.drawer
      return (
        <Hero color={V.colors[who]} kicker={who === p ? 'Du drehst' : 'Künstler ziehen'} title={who === p ? 'Das Rad dreht …' : <>{V.names[who - 1]} dreht …</>} sub="Schau auf den großen Bildschirm" />
      )
    }
    if (V.pending && V.pending.player === p) {
      const free = (V.sameArtist ? V.lineup[1] : V.lineup[p]) || []
      return (
        <Hero color={V.colors[p]} kicker="Du bist dran · blind setzen" title={V.pending.artist} pulse>
          <motion.div className="r-draw" key={V.pending.artist} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 18 }}>
            <ArtistPic V={V} name={V.pending.artist} size={110} round />
          </motion.div>
          <p className="r-sub">Auf welchen Platz? Was noch kommt, weiß keiner.</p>
          <div className="r-slots">
            {free.map((a, i) => (
              <motion.button key={i} className={'r-sl' + (a ? ' taken' : '') + (V.slotPts[i] === 2 ? ' two' : '')} disabled={!!a} data-rplace={i} whileTap={{ scale: 0.9 }} onClick={() => (vib(30), ask({ t: 'place', pos: i }))}>
                <b>#{i + 1}</b>
                <small>{a ? a : '×' + V.slotPts[i]}</small>
              </motion.button>
            ))}
          </div>
        </Hero>
      )
    }
    if (!V.pending && V.drawer === p && p) {
      return (
        <Hero color={V.colors[p]} kicker="Du bist am Zug" title="Dreh das Rad!" pulse>
          <motion.button className="r-spin" data-rspin disabled={V.spinning || !V.poolCount} whileTap={{ scale: 0.92 }} onClick={() => (vib(40), ask({ t: 'spin' }))}>
            <Vinyl spinning={V.spinning} size={150} color={V.colors[p]} />
            <span>{V.spinning ? 'dreht …' : V.poolCount === 1 ? 'Letzten ziehen' : 'SPIN'}</span>
          </motion.button>
          <p className="r-sub">Das Rad dreht sich groß auf dem Hauptgerät.</p>
        </Hero>
      )
    }
    const who = V.pending ? V.pending.player : V.drawer
    return (
      <Hero
        color={V.colors[who]}
        kicker={V.pending ? V.names[who - 1] + ' hat gezogen' : 'Künstler ziehen'}
        title={V.pending ? V.pending.artist : <>{V.names[who - 1]} ist am Zug</>}
        sub={V.pending ? 'setzt gerade blind auf einen Platz' : V.spinning ? 'Das Rad dreht …' : 'Gleich wird gedreht.'}
      >
        {V.pending ? (
          <motion.div className="r-draw" key={V.pending.artist} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 18 }}>
            <ArtistPic V={V} name={V.pending.artist} size={110} round />
          </motion.div>
        ) : null}
      </Hero>
    )
  }
  if (V.screen === 'pick') {
    const i = V.duel
    const slotLabel = V.sd ? 'Sudden Death' : (V.situ ? 'Situation ' + (i + 1) : 'Platz #' + (i + 1)) + ' · ×' + V.slotPts[i]
    // Handy-Modus: alle wählen gleichzeitig
    if (V.phoneMode) {
      const gate = sdGate(V, p, avatars)
      if (gate) return gate
      if (p && V.parts.includes(p)) {
        const a = viewArtist(V, p, i) || ''
        const so = (V.songs[p] || [])[V.sd ? 0 : i]
        if (V.ready[p]) {
          return (
            <Hero color={V.colors[p]} kicker={'✓ Bereit · ' + slotLabel} title={so ? '„' + so.title + '“' : 'Ohne Song'} sub={a}>
              <div className="r-draw">
                <Vinyl cover={so?.cover || V.pics[a] || picOf(a) || undefined} spinning={false} size={120} color={V.colors[p]} />
              </div>
              <div className="r-readylist">
                {V.parts.map((q) => (
                  <span key={q} className={'r-rchip' + (V.ready[q] ? ' on' : '')} style={{ ['--pc' as string]: V.colors[q] }}>
                    {V.names[q - 1]} {V.ready[q] ? '✓' : <Dots />}
                  </span>
                ))}
              </div>
              <button className="r-ghost" onClick={() => ask({ t: 'pickDone', on: false })}>
                Song ändern
              </button>
            </Hero>
          )
        }
        return (
          <>
            {V.situ ? (
              <Hero color={V.colors[p]} kicker={'Was läuft? · ' + slotLabel} title={<span className="r-situ">{a}</span>} sub="Such den Song, der hier laufen muss – egal von wem." />
            ) : (
              <Hero color={V.colors[p]} kicker={'Deine Songwahl · ' + slotLabel} title={a} sub="Alle wählen gleichzeitig. Hör leise am Handy rein.">
                <div className="r-draw small">
                  <ArtistPic V={V} name={a} size={64} round />
                </div>
              </Hero>
            )}
            <section className="r-card">
              <SongPicker V={V} me={p} i={V.sd ? 0 : i} artist={a} />
              <div className="r-actions">
                <button className={'r-primary' + (so ? ' has' : '')} data-rdone onClick={() => (stopAudio(), vib([20, 30, 20]), ask({ t: 'pickDone' }))}>
                  {so?.cover ? <img className="r-pcov" src={so.cover} alt="" /> : null}
                  <span>{so ? '„' + so.title + '“ nehmen ✓' : 'Ohne Song fertig'}</span>
                </button>
              </div>
            </section>
          </>
        )
      }
      return (
        <Hero color="var(--primary)" kicker={'Songwahl · ' + slotLabel} title="Alle wählen gerade …">
          <div className="r-readylist">
            {V.parts.map((q) => (
              <span key={q} className={'r-rchip' + (V.ready[q] ? ' on' : '')} style={{ ['--pc' as string]: V.colors[q] }}>
                {V.names[q - 1]} {V.ready[q] ? '✓' : <Dots />}
              </span>
            ))}
          </div>
        </Hero>
      )
    }
    const picker = V.pickOrder[V.pickIdx]
    if (picker === p && p) {
      const a = viewArtist(V, p, V.sd ? 0 : i) || ''
      const so = (V.songs[p] || [])[V.sd ? 0 : i]
      return (
        <>
          <Hero color={V.colors[p]} kicker={'Du wählst · ' + slotLabel} title={a} pulse />
          <section className="r-card">
            <SongPicker V={V} me={p} i={V.sd ? 0 : i} artist={a} />
            <div className="r-actions">
              <button className="r-primary" data-rnext disabled={!so} onClick={() => (stopAudio(), ask({ t: 'pickNext' }))}>
                {so ? (
                  <>
                    <span className="r-ptitle">{so.title}</span> bestätigen
                  </>
                ) : (
                  'Erst einen Song wählen'
                )}
              </button>
              <button className="r-ghost" onClick={() => (stopAudio(), ask({ t: 'pickNext' }))}>
                Überspringen
              </button>
            </div>
          </section>
        </>
      )
    }
    return <Hero color={V.colors[picker]} kicker={'Songwahl · ' + slotLabel} title={<>{V.names[picker - 1]} wählt gerade</>} sub={<Dots />} />
  }
  if (V.screen === 'songs' && p && !(V.sd && !V.sdArt?.[p])) {
    const gate = sdGate(V, p, avatars)
    if (gate) return gate
    return <SongsAll V={V} me={p} />
  }
  if (V.screen === 'listen' && V.listen) return <RevealPhone V={V} me={p} avatars={avatars} />
  if (V.screen === 'situWrite') return <SituWritePhone V={V} me={p} avatars={avatars} />
  if (V.screen === 'duel') {
    const nowP = V.nowPlaying
    return (
      <>
        <Hero
          color={nowP ? V.colors[nowP] : 'var(--primary)'}
          kicker={(V.phoneMode ? 'Versus · ' : '') + (V.sd ? 'Sudden Death' : 'Platz #' + (V.duel + 1) + ' · ' + V.slotPts[V.duel] + ' PTS')}
          title={nowP ? <>♫ {V.names[nowP - 1]}s Song läuft</> : V.rps && !V.rps.winner ? 'Stimmengleichheit!' : V.votePhase === 'result' ? 'Abstimmung beendet' : V.audience && V.phoneMode ? 'Jetzt abstimmen!' : 'Wer hat den besseren Song?'}
          sub={nowP ? (V.songs[nowP] || [])[V.sd ? 0 : V.duel]?.title : undefined}
        >
          {nowP ? (
            <div className="r-draw small">
              <Vinyl cover={(V.songs[nowP] || [])[V.sd ? 0 : V.duel]?.cover} spinning size={86} color={V.colors[nowP]} />
            </div>
          ) : null}
        </Hero>
        {V.rps ? <RpsPhone V={V} me={me} avatars={avatars} /> : null}
        <Vote V={V} me={me} mineVote={mineVote} avatars={avatars} />
      </>
    )
  }
  if (V.screen === 'round' || V.screen === 'final') {
    const best = Math.max(...Object.values(V.scores))
    return (
      <Hero color="var(--primary)" kicker={V.screen === 'final' ? 'Endstand' : 'Runde ' + V.round + ' · Endstand'} title="Ergebnis">
        {Array.from({ length: V.players }, (_, j) => j + 1)
          .sort((x, y) => (V.wins[y] || 0) - (V.wins[x] || 0) || V.scores[y] - V.scores[x])
          .map((q) => (
            <div key={q} className={'r-score' + (V.scores[q] === best ? ' top' : '')} style={{ ['--pc' as string]: V.colors[q] }}>
              <Avatar src={avatars[q]} color={V.colors[q]} size={34} />
              <b>{V.names[q - 1]}</b>
              <span>
                {V.scores[q]} Punkte · {V.wins[q] || 0}/{V.target} Siege
              </span>
            </div>
          ))}
      </Hero>
    )
  }
  return <Hero color="var(--primary)" kicker="Hauptgerät" title="Gleich geht’s los" sub="Sobald du dran bist oder abgestimmt wird, erscheint es hier." />
}

function SongsAll({ V, me }: { V: HostView; me: number }) {
  const [open, setOpen] = useState<number | null>(null)
  const n = V.sd ? 1 : V.size
  const ready = !!V.ready[me]
  return (
    <>
      <Hero color={V.colors[me]} kicker="Wähle deine Songs" title={ready ? '✓ Fertig' : 'Deine Songs'} sub={ready ? 'Warte auf die anderen …' : 'Tippe einen Platz an und such deinen Song aus.'} />
      <section className="r-card">
        {Array.from({ length: n }, (_, i) => {
          const a = viewArtist(V, me, i)
          if (!a) return null
          const so = (V.songs[me] || [])[i]
          return (
            <div key={i} className="r-acc">
              <button className={'r-slot' + (so ? ' won' : '')} onClick={() => setOpen(open === i ? null : i)}>
                <span className="r-pos">{V.sd ? 'SD' : '#' + (i + 1)}</span>
                <ArtistPic V={V} name={a} size={42} round />
                <span className="r-meta">
                  <b>{a}</b>
                  <small>{so ? '♫ ' + so.title : 'Song wählen ▾'}</small>
                </span>
              </button>
              {open === i ? <SongPicker V={V} me={me} i={i} artist={a} /> : null}
            </div>
          )
        })}
        {V.phoneMode ? (
          <div className="r-actions">
            {ready ? (
              <button className="r-ghost" onClick={() => ask({ t: 'pickDone', on: false })}>
                Doch noch ändern
              </button>
            ) : (
              <button className="r-primary" data-rdone onClick={() => (stopAudio(), ask({ t: 'pickDone' }))}>
                Fertig ✓
              </button>
            )}
          </div>
        ) : null}
      </section>
    </>
  )
}

/** Spielleiter-Leiste: Spieler 1 bedient das Hauptgerät (Start, Rad, Weiter, Abstimmung schließen …). */
function CtlBar({ V }: { V: HostView }) {
  // Was Spieler 1 ohnehin gerade selbst als großen Knopf hat (eigener Dreh, eigenes Aufdecken), nicht doppelt zeigen
  const own = (V.screen === 'draft' && V.drawer === 1) || (V.screen === 'listen' && V.listen?.order[V.listen.idx] === 1)
  const list = (V.ctl || []).filter((b) => !(own && (b.a === 'spin' || b.a === 'listenPlay' || b.a === 'listenNext')))
  if (!list.length) return null
  return (
    <motion.section className="r-ctl" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} key={V.screen}>
      <p className="r-ctl-k">Spielleiter · steuert das Hauptgerät</p>
      <div className="r-ctl-row">
        {list.map((b) => (
          <button
            key={b.a + (b.p ?? '')}
            className={'r-ctl-b ' + (b.kind || 'primary') + (b.on ? ' on' : '')}
            data-ctl={b.a}
            data-p={b.p ?? ''}
            style={b.color ? { ['--pc' as string]: b.color } : undefined}
            onClick={() => (vib(15), ask({ t: 'ctl', a: b.a, p: b.p }))}
          >
            {b.label}
          </button>
        ))}
      </div>
    </motion.section>
  )
}

/**
 * Handy: immer die neueste Version. Die Handy-Seite teilt sich den Zwischenspeicher (Service Worker) mit der App.
 * Ohne diesen Schritt liefen Handys tagelang mit altem Stand (z. B. alten Koppel-Servern). Gibt es eine neue
 * Version, lädt das Handy sofort neu – Rolle und Spielcode bleiben erhalten (sessionStorage und Link).
 */
function usePhoneUpdate() {
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
    let reg: ServiceWorkerRegistration | undefined
    const check = () => void reg?.update().catch(() => undefined)
    void import('virtual:pwa-register').then(({ registerSW }) => {
      const update = registerSW({
        immediate: true,
        onNeedRefresh: () => void update(true),
        onRegisteredSW: (_url, r) => {
          reg = r
          check()
        },
      })
    })
    const t = window.setInterval(check, 60 * 1000)
    document.addEventListener('visibilitychange', check)
    return () => (window.clearInterval(t), document.removeEventListener('visibilitychange', check))
  }, [])
}

export function RemoteApp({ code }: { code: string }) {
  const st = useSyncExternalStore(subscribeClient, getClient, getClient)
  const [pickRole, setPickRole] = useState(false)
  const lastHot = useRef('')
  useEffect(() => connect(code), [code])
  usePhoneUpdate()
  const [, tick] = useState(0)
  useEffect(() => {
    // Funkstille: Hört das Handy 13 s nichts vom Hauptgerät, lädt es neu und setzt sich wieder an seinen Platz
    // (Rolle und Code bleiben in sessionStorage und im Link). Idee aus „Die Quote“.
    const t = setInterval(() => {
      tick((x) => x + 1)
      const h = lastHeard()
      if (h && !document.hidden && Date.now() - h > 13000) location.reload()
    }, 1000)
    return () => clearInterval(t)
  }, [])
  useLayoutEffect(() => {
    if (st.view) document.body.setAttribute('data-theme', st.view.theme)
  }, [st.view?.theme, st.view])
  const V = st.view
  const me = st.role
  const hot =
    V && typeof me === 'number'
      ? V.pending?.player === me
        ? 'place'
        : V.screen === 'draft' && !V.pending && V.drawer === me
          ? 'spin'
          : V.screen === 'pick' && (V.phoneMode ? V.parts.includes(me) && !V.ready[me] : V.pickOrder[V.pickIdx] === me)
            ? 'pick' + V.duel
            : V.screen === 'listen' && V.listen && V.listen.order[V.listen.idx] === me && !V.listen.shown
              ? 'reveal' + V.duel + '-' + V.listen.idx
              : ''
      : ''
  useEffect(() => {
    if (hot && hot !== lastHot.current) {
      vib([30, 40, 30])
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
    lastHot.current = hot
  }, [hot])
  const isPlayer = V && typeof me === 'number' && me <= V.players
  // „Mein Line-up“ steht immer unten – so sieht man jederzeit, wer als Nächstes kommt
  const showLineup = isPlayer && ['draft', 'pick', 'songs', 'listen', 'duel', 'round', 'final'].includes(V!.screen)

  return (
    <div className="remote">
      <header className="r-head">
        <span className="r-logo" aria-hidden />
        <div>
          <b>
            Sound <em>Clash</em>
          </b>
          <small>{st.status === 'online' ? 'verbunden' : st.status === 'lost' ? 'Verbindung weg …' : 'verbinde …'}</small>
        </div>
        {V && me !== null ? (
          <button className="r-me" onClick={() => setPickRole(true)} style={{ ['--pc' as string]: typeof me === 'number' ? V.colors[me] : 'var(--muted)' }}>
            {typeof me === 'number' ? <Avatar src={st.avatars[me]} color={V.colors[me]} size={24} /> : '🙋'}
            {typeof me === 'number' ? V.names[me - 1] : 'Publikum'}
          </button>
        ) : null}
      </header>
      <AnimatePresence mode="wait">
        {!V ? (
          <motion.div key="wait" className="r-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <Vinyl spinning size={150} />
            <p className="r-title">Verbinde mit dem Hauptgerät …</p>
            <p className="r-hint">Code {code}</p>
            {Date.now() - st.since > 12000 ? (
              <>
                <p className="r-hint">Dauert es lange? Ist Sound Clash am Hauptgerät noch offen? Am besten sind alle im selben WLAN. Sonst den QR-Code neu scannen.</p>
                <div className="r-actions" style={{ justifyContent: 'center' }}>
                  <button className="r-primary" onClick={() => location.reload()}>
                    Neu versuchen
                  </button>
                </div>
              </>
            ) : null}
          </motion.div>
        ) : me === null || pickRole ? (
          <motion.div key="role" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} onClick={() => setPickRole(false)}>
            <RolePicker code={code} V={V} avatars={st.avatars} />
          </motion.div>
        ) : (
          <motion.main key="main" className="r-main" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
            {st.status === 'lost' ? <p className="r-warn">Verbindung zum Hauptgerät unterbrochen – warte auf Wiederverbindung …</p> : null}
            {me === 1 ? <CtlBar V={V} /> : null}
            <Turn code={code} V={V} me={me} avatars={st.avatars} />
            {showLineup ? <MyLineup V={V} me={me as number} /> : null}
          </motion.main>
        )}
      </AnimatePresence>
    </div>
  )
}
