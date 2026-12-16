import { describe, expect, it } from 'vitest'
import catalog from '../data/catalog.json'
import { drawer, initialState, pickOrder, pts, reduce, savedSettings, score, totalPts, type Action, type Env, type Genres } from './game'
import type { State } from './types'

/** Schnelle Prüfungen der reinen Spiellogik (die vollständigen Vergleiche mit dem Original laufen in tests/). */

const GEN = (catalog as unknown as { genres: Genres }).genres
const env = (r = 0.5): Env => ({ rng: () => r, now: () => 0, reduce: true })

function run(S: State, ...actions: Action[]) {
  for (const a of actions) S = reduce(S, a, env(), GEN).state
  return S
}
function started(players: number, size = 5): State {
  let S = run(initialState(), { type: 'load', saved: null }, { type: 'go', to: 'setup' })
  S = run(S, { type: 'pick', id: 'players', v: String(players) }, { type: 'pick', id: 'size', v: String(size) })
  for (const n of GEN.rnb.artists!.slice(0, players * size)) S = run(S, { type: 'poolToggle', name: n })
  return run(S, { type: 'start' })
}

describe('Punkte pro Platz', () => {
  it('doppelte Plätze am Ende wie im Original', () => {
    const S = { ...initialState(), size: 10 }
    expect([1, 8, 9, 10].map((p) => pts(S, p))).toEqual([1, 1, 2, 2])
    expect(totalPts(S)).toBe(12)
    const same = { ...initialState(), size: 7, sameArtist: true }
    expect([5, 6, 7].map((p) => pts(same, p))).toEqual([1, 2, 2])
  })
})

describe('Zählweisen (Tims Wunsch, MECHANIK §14)', () => {
  it('steigend: Platz n bringt n Punkte; Stufen: 1, 1, 2, 2, 3', () => {
    const rising = { ...initialState(), size: 5, scoring: 'rising' as const }
    expect([1, 2, 3, 4, 5].map((p) => pts(rising, p))).toEqual([1, 2, 3, 4, 5])
    expect(totalPts(rising)).toBe(15)
    const steps = { ...initialState(), size: 5, scoring: 'steps' as const }
    expect([1, 2, 3, 4, 5].map((p) => pts(steps, p))).toEqual([1, 1, 2, 2, 3])
    expect(totalPts(steps)).toBe(9)
    // klassisch bleibt wie im Original
    expect([1, 2, 3, 4, 5].map((p) => pts({ ...initialState(), size: 5 }, p))).toEqual([1, 1, 1, 1, 2])
  })
  it('wird gespeichert und wieder geladen, klassisch ohne neuen Schlüssel', () => {
    let S = run(initialState(), { type: 'load', saved: null }, { type: 'go', to: 'setup' }, { type: 'pick', id: 'scoring', v: 'steps' })
    expect(S.scoring).toBe('steps')
    const saved = savedSettings(S)
    expect(saved.scoring).toBe('steps')
    expect(run(initialState(), { type: 'load', saved }).scoring).toBe('steps')
    expect('scoring' in savedSettings(run(S, { type: 'pick', id: 'scoring', v: 'classic' }))).toBe(false)
  })
})

describe('Snake-Draft', () => {
  it('Reihenfolge 1-2-3, 3-2-1, 1-2-3 …', () => {
    let S = started(3)
    const order: number[] = []
    for (let k = 0; k < 9; k++) {
      order.push(drawer(S))
      S = run(S, { type: 'spin' }, { type: 'land' })
      S = run(S, { type: 'place', pos: S.lineup[S.pending!.player].indexOf(null) })
    }
    expect(order).toEqual([1, 2, 3, 3, 2, 1, 1, 2, 3])
  })
})

describe('Songwahl-Reihenfolge pro Duell', () => {
  it('gerade Duelle vorwärts, ungerade rückwärts', () => {
    const S = { ...initialState(), players: 3 }
    expect(pickOrder(S, 0)).toEqual([1, 2, 3])
    expect(pickOrder(S, 1)).toEqual([3, 2, 1])
  })
})

describe('Gleichstand → Sudden Death', () => {
  it('startet Sudden Death nur bei Gleichstand an der Spitze', () => {
    let S = started(2)
    while (S.screen === 'draft') {
      S = run(S, { type: 'spin' }, { type: 'land' })
      S = run(S, { type: 'place', pos: S.lineup[S.pending!.player].indexOf(null) })
    }
    expect(S.screen).toBe('pick')
    S = { ...S, audience: false }
    // P1 gewinnt #1, #2, #3 (3 Punkte), P2 gewinnt #4 und #5 (1 + 2 = 3 Punkte)
    for (const w of [1, 1, 1, 2, 2]) S = run(S, { type: 'pickNext' }, { type: 'pickNext' }, { type: 'win', p: w })
    // Im Sudden Death zählen nur noch SD-Punkte (Sieger zurückgesetzt, siehe MECHANIK.md)
    expect(score(S, 1)).toBe(0)
    expect(S.sd).toBe(true)
    expect(Object.keys(S.sdArt!)).toEqual(['1', '2'])
    expect(S.regularWinners!.map((r) => r.p)).toEqual([1, 1, 1, 2, 2])
  })
})

describe('Turnier (auf Tims Wunsch korrigiert)', () => {
  function tourney(series: string) {
    let S = run(initialState(), { type: 'load', saved: null }, { type: 'go', to: 'setup' }, { type: 'pick', id: 'mode', v: 't4' }, { type: 'pick', id: 'series', v: series })
    for (const n of GEN.uk.artists!.slice(0, 10)) S = run(S, { type: 'poolToggle', name: n })
    return run(S, { type: 'start' })
  }
  function playMatch(S: State, winner: number) {
    S = run(S, { type: 'tGo' })
    while (S.screen === 'draft') {
      S = run(S, { type: 'spin' }, { type: 'land' })
      S = run(S, { type: 'place', pos: S.lineup[S.pending!.player].indexOf(null) })
    }
    for (let d = 0; d < 5; d++) S = run(S, { type: 'pickNext' }, { type: 'pickNext' }, { type: 'win', p: d === 4 ? winner : d % 2 ? 2 : 1 })
    return S
  }
  it('jedes Match zieht aus dem vollen Topf', () => {
    let S = tourney('single')
    expect(S.T!.pool).toHaveLength(10)
    S = playMatch(S, 1)
    expect(S.screen).toBe('round')
    S = run(S, { type: 'tNext' })
    expect(S.screen).toBe('bracket')
    S = run(S, { type: 'tGo' })
    expect(S.pool).toHaveLength(10)
  })
  it('Best of 3 im Turnier spielt die nächste Runde direkt weiter', () => {
    let S = tourney('bo3')
    S = playMatch(S, 1)
    expect(S.screen).toBe('round')
    S = run(S, { type: 'nextRound' })
    expect(S.screen).toBe('draft')
    expect(S.round).toBe(2)
    expect(S.pool).toHaveLength(10)
    expect(S.T!.r).toBe(0)
  })
})

describe('Handy-Modus (Tims Vorgabe, MECHANIK §11)', () => {
  function phoneStarted(players: number) {
    let S = run(initialState(), { type: 'load', saved: null }, { type: 'go', to: 'setup' }, { type: 'pick', id: 'phoneMode', v: '1' })
    S = run(S, { type: 'pick', id: 'players', v: String(players) }, { type: 'pick', id: 'size', v: '5' })
    for (const n of GEN.rnb.artists!.slice(0, players * 5)) S = run(S, { type: 'poolToggle', name: n })
    S = run(S, { type: 'start' })
    while (S.screen === 'draft') {
      S = run(S, { type: 'spin' }, { type: 'land' })
      S = run(S, { type: 'place', pos: S.lineup[S.pending!.player].indexOf(null) })
    }
    return { ...S, audience: false }
  }
  const ready = (...ps: number[]): Action[] => ps.map((p) => ({ type: 'phoneReady', p }))

  it('alle wählen gleichzeitig, dann laufen die Songs nacheinander', () => {
    let S = phoneStarted(3)
    expect(S.phoneMode).toBe(true)
    expect(S.screen).toBe('pick')
    S = run(S, ...ready(1, 2))
    expect(S.screen).toBe('pick')
    // „Song ändern“ nimmt das Fertig zurück
    S = run(S, { type: 'phoneReady', p: 2, on: false }, ...ready(3))
    expect(S.screen).toBe('pick')
    S = run(S, ...ready(2))
    expect(S.screen).toBe('listen')
    expect(S.listen).toEqual({ order: [1, 2, 3], idx: 0, shown: false, paused: false })
    // Aufdecken, anhalten, weiter abspielen
    S = run(S, { type: 'listenPlay' })
    expect(S.listen).toMatchObject({ shown: true, paused: false })
    S = run(S, { type: 'listenPlay' })
    expect(S.listen).toMatchObject({ shown: true, paused: true })
    S = run(S, { type: 'listenPlay' })
    expect(S.listen).toMatchObject({ shown: true, paused: false })
    S = run(S, { type: 'listenNext' })
    expect(S.listen).toEqual({ order: [1, 2, 3], idx: 1, shown: false, paused: false })
    expect(S.votePhase).toBe(null)
    S = run(S, { type: 'listenNext' })
    expect(S.screen).toBe('listen')
    S = run(S, { type: 'listenNext' })
    expect(S.screen).toBe('duel')
  })

  it('Abspiel-Reihenfolge rückt pro Duell um eins weiter', () => {
    let S = phoneStarted(3)
    const orders: number[][] = []
    for (let d = 0; d < 4; d++) {
      S = run(S, ...ready(1, 2, 3))
      orders.push(S.listen!.order)
      S = run(S, { type: 'listenNext' }, { type: 'listenNext' }, { type: 'listenNext' }, { type: 'win', p: 1 })
      expect(S.ready).toEqual({})
    }
    expect(orders).toEqual([
      [1, 2, 3],
      [2, 3, 1],
      [3, 1, 2],
      [1, 2, 3],
    ])
  })

  const draftDone = (reveal: boolean) => {
    let S = run(started(2), { type: 'pick', id: 'reveal', v: reveal ? '1' : '0' })
    while (S.screen === 'draft') {
      S = run(S, { type: 'spin' }, { type: 'land' })
      S = run(S, { type: 'place', pos: S.lineup[S.pending!.player].indexOf(null) })
    }
    return S
  }

  it('„Nur Hauptgerät“ ohne Einzeln-Aufdecken bleibt wie das Original', () => {
    let S = draftDone(false)
    expect(S.phoneMode).toBe(false)
    S = run(S, ...ready(1, 2))
    expect(S.screen).toBe('pick')
    S = run(S, { type: 'pickNext' }, { type: 'pickNext' })
    expect(S.screen).toBe('duel')
    expect(S.listen).toBeNull()
  })

  it('„Nur Hauptgerät“ mit Einzeln-Aufdecken (Standard): erst jeder Song einzeln, dann das Duell', () => {
    let S = draftDone(true)
    S = run(S, ...ready(1, 2))
    S = run(S, { type: 'pickNext' }, { type: 'pickNext' })
    expect(S.screen).toBe('listen')
    expect(S.listen!.order).toEqual([1, 2])
    S = run(S, { type: 'listenPlay' }, { type: 'listenNext' }, { type: 'listenPlay' }, { type: 'listenNext' })
    expect(S.screen).toBe('duel')
  })
})

describe('Gleichstand und Schere-Stein-Papier (Tims Wunsch, MECHANIK §13)', () => {
  function toDuel(players: number, opts: { phone: boolean; extra: number }) {
    let S = run(initialState(), { type: 'load', saved: null }, { type: 'go', to: 'setup' }, { type: 'pick', id: 'phoneMode', v: opts.phone ? '1' : '0' })
    S = run(S, { type: 'pick', id: 'players', v: String(players) }, { type: 'pick', id: 'size', v: '5' })
    for (const n of GEN.rnb.artists!.slice(0, players * 5 + opts.extra)) S = run(S, { type: 'poolToggle', name: n })
    S = run(S, { type: 'start' })
    while (S.screen === 'draft') {
      S = run(S, { type: 'spin' }, { type: 'land' })
      S = run(S, { type: 'place', pos: S.lineup[S.pending!.player].indexOf(null) })
    }
    return S
  }
  const toVote = (S: State) => {
    if (S.phoneMode) {
      for (let p = 1; p <= S.players; p++) S = run(S, { type: 'phoneReady', p })
      while (S.screen === 'listen') S = run(S, { type: 'listenPlay' }, { type: 'listenNext' })
    }
    return S
  }

  it('Sudden Death: alle im Gleichstand bekommen denselben übrig gebliebenen Künstler aus dem Topf', () => {
    let S = toDuel(2, { phone: false, extra: 3 })
    S = { ...S, audience: false }
    for (const w of [1, 1, 1, 2, 2]) S = run(S, { type: 'pickNext' }, { type: 'pickNext' }, { type: 'win', p: w })
    expect(S.sd).toBe(true)
    expect(S.sdArt![1]).toBe(S.sdArt![2])
    // aus dem Lostopf, aber keiner, der schon in einem Line-up steht
    expect(S.pool).toContain(S.sdArt![1])
    expect([...S.lineup[1], ...S.lineup[2]]).not.toContain(S.sdArt![1])
  })

  it('Stimmengleichheit im Handy-Modus: Schere-Stein-Papier, bis einer übrig ist', () => {
    let S = toVote(toDuel(3, { phone: true, extra: 0 }))
    expect(S.screen).toBe('duel')
    expect(S.votePhase).toBe('tally')
    S = run(S, { type: 'bump', p: 1, d: 1 }, { type: 'bump', p: 2, d: 1 }, { type: 'voteClose' })
    expect(S.voteWinner).toBe(null)
    expect(S.rps).toMatchObject({ alive: [1, 2], n: 1, winner: null })
    // P3 ist nicht im Gleichstand und darf nicht mitspielen
    S = run(S, { type: 'rpsPick', p: 3, v: 'rock' })
    expect(S.rps!.picks).toEqual({})
    // beide Stein: Unentschieden, nochmal
    S = run(S, { type: 'rpsPick', p: 1, v: 'rock' }, { type: 'rpsPick', p: 1, v: 'paper' }, { type: 'rpsPick', p: 2, v: 'rock' })
    expect(S.rps).toMatchObject({ n: 2, picks: {}, alive: [1, 2], last: { draw: true, picks: { 1: 'rock', 2: 'rock' } } })
    // Papier schlägt Stein
    S = run(S, { type: 'rpsPick', p: 2, v: 'rock' }, { type: 'rpsPick', p: 1, v: 'paper' })
    expect(S.rps).toMatchObject({ winner: 1, alive: [1], last: { draw: false, out: [2] } })
    expect(S.voteWinner).toBe(1)
    // danach geht es wie gewohnt mit „holt die Punkte“ weiter
    S = run(S, { type: 'vwin', p: 1 })
    expect(S.rps).toBe(null)
    expect(S.winners[0]).toBe(1)
  })

  it('drei im Gleichstand: alle drei Zeichen = nochmal, sonst fliegen die Verlierer raus', () => {
    let S = toVote(toDuel(3, { phone: true, extra: 0 }))
    S = run(S, { type: 'bump', p: 1, d: 1 }, { type: 'bump', p: 2, d: 1 }, { type: 'bump', p: 3, d: 1 }, { type: 'voteClose' })
    S = run(S, { type: 'rpsPick', p: 1, v: 'rock' }, { type: 'rpsPick', p: 2, v: 'paper' }, { type: 'rpsPick', p: 3, v: 'scissors' })
    expect(S.rps).toMatchObject({ alive: [1, 2, 3], last: { draw: true } })
    S = run(S, { type: 'rpsPick', p: 1, v: 'scissors' }, { type: 'rpsPick', p: 2, v: 'scissors' }, { type: 'rpsPick', p: 3, v: 'paper' })
    expect(S.rps).toMatchObject({ alive: [1, 2], winner: null, last: { out: [3] } })
    S = run(S, { type: 'rpsPick', p: 1, v: 'rock' }, { type: 'rpsPick', p: 2, v: 'scissors' })
    expect(S.voteWinner).toBe(1)
  })

  it('Sudden Death mit Handys: Schere-Stein-Papier entscheidet, wer zuerst wählt; jeder Song nur einmal', () => {
    let S = toDuel(2, { phone: true, extra: 3 })
    S = { ...S, audience: false }
    // P1 gewinnt #1–#3, P2 #4–#5 → 3 : 3
    for (const w of [1, 1, 1, 2, 2]) {
      S = run(S, { type: 'phoneReady', p: 1 }, { type: 'phoneReady', p: 2 })
      while (S.screen === 'listen') S = run(S, { type: 'listenPlay' }, { type: 'listenNext' })
      S = run(S, { type: 'win', p: w })
    }
    expect(S.sd).toBe(true)
    expect(S.sdArt![1]).toBe(S.sdArt![2])
    expect(S.rps).toMatchObject({ purpose: 'order', alive: [1, 2] })
    const t = (id: number) => ({ id, title: 'Song ' + id, title_short: 'Song ' + id, duration: 30, preview: '', album: { cover_medium: '' } }) as never
    // vor Schere-Stein-Papier darf niemand wählen
    S = run(S, { type: 'pickSong', p: 1, i: 0, track: t(7) })
    expect(S.songs[1][0]).toBe(null)
    // P2 gewinnt (Schere schlägt Papier) und wählt zuerst
    S = run(S, { type: 'rpsPick', p: 1, v: 'paper' }, { type: 'rpsPick', p: 2, v: 'scissors' })
    expect(S.sdOrder).toEqual([2, 1])
    expect(S.voteWinner).toBe(null)
    S = run(S, { type: 'pickSong', p: 1, i: 0, track: t(7) })
    expect(S.songs[1][0]).toBe(null)
    S = run(S, { type: 'pickSong', p: 2, i: 0, track: t(7) }, { type: 'phoneReady', p: 2 })
    // P1 darf denselben Song nicht nehmen
    S = run(S, { type: 'pickSong', p: 1, i: 0, track: t(7) })
    expect(S.songs[1][0]).toBe(null)
    S = run(S, { type: 'pickSong', p: 1, i: 0, track: t(8) }, { type: 'phoneReady', p: 1 })
    expect(S.songs[1][0]!.title).toBe('Song 8')
    expect(S.screen).toBe('listen')
    expect(S.rps ?? null).toBe(null)
  })

  it('ohne Handys bleibt Stimmengleichheit wie bisher (gemeinsam entscheiden)', () => {
    let S = toDuel(2, { phone: false, extra: 0 })
    S = run(S, { type: 'pickNext' }, { type: 'pickNext' })
    while (S.screen === 'listen') S = run(S, { type: 'listenPlay' }, { type: 'listenNext' })
    expect(S.screen).toBe('duel')
    S = run(S, { type: 'bump', p: 1, d: 1 }, { type: 'bump', p: 2, d: 1 }, { type: 'voteClose' })
    expect(S.voteWinner).toBe(null)
    expect(S.rps ?? null).toBe(null)
  })
})

describe('„Was läuft?“ (Tims Wunsch, MECHANIK §15)', () => {
  function situStart(players: number, size = 5) {
    let S = run(initialState(), { type: 'load', saved: null }, { type: 'go', to: 'setup' }, { type: 'pick', id: 'situ', v: '1' })
    S = run(S, { type: 'pick', id: 'players', v: String(players) }, { type: 'pick', id: 'size', v: String(size) })
    // kein Künstler-Topf nötig
    return run(S, { type: 'start' })
  }
  it('zieht Karten statt Künstler, kein Glücksrad, alle haben dieselbe Situation', () => {
    const S = situStart(3)
    expect(S.screen).toBe('pick')
    expect(S.situCards).toHaveLength(5)
    expect(new Set(S.situCards).size).toBe(5)
    expect(S.lineup[1]).toEqual(S.situCards)
    expect(S.lineup[3]).toEqual(S.situCards)
  })
  it('vor der letzten Karte schreibt der Letztplatzierte; danach ganz normal weiter', () => {
    let S = { ...situStart(3), audience: false }
    // P1 gewinnt 1–3, P2 gewinnt 4 → P3 liegt hinten
    for (const w of [1, 1, 2, 2]) {
      S = run(S, { type: 'pickNext' }, { type: 'pickNext' }, { type: 'pickNext' })
      while (S.screen === 'listen') S = run(S, { type: 'listenPlay' }, { type: 'listenNext' })
      S = run(S, { type: 'win', p: w })
    }
    expect(S.screen).toBe('situWrite')
    expect(S.situWriter).toBe(3)
    S = run(S, { type: 'situCard', text: '  Du hast im Lotto gewonnen und es ist Montag.  ' })
    expect(S.screen).toBe('pick')
    expect(S.situCards![4]).toBe('Du hast im Lotto gewonnen und es ist Montag.')
    expect(S.lineup[2][4]).toBe('Du hast im Lotto gewonnen und es ist Montag.')
  })
  it('„Karte aus dem Stapel“ behält die gezogene Karte; nächste Runde ohne Wiederholung', () => {
    let S = { ...situStart(2), audience: false }
    const first = S.situCards!.slice()
    for (const w of [1, 1, 2, 2]) {
      S = run(S, { type: 'pickNext' }, { type: 'pickNext' })
      while (S.screen === 'listen') S = run(S, { type: 'listenPlay' }, { type: 'listenNext' })
      S = run(S, { type: 'win', p: w })
    }
    expect(S.screen).toBe('situWrite')
    S = run(S, { type: 'situSkip' })
    expect(S.situCards).toEqual(first)
    S = run(S, { type: 'pickNext' }, { type: 'pickNext' })
    while (S.screen === 'listen') S = run(S, { type: 'listenPlay' }, { type: 'listenNext' })
    S = run(S, { type: 'win', p: 1 })
    expect(S.screen).toBe('round')
    S = run(S, { type: 'pick', id: 'series', v: 'bo3' })
    S = run(S, { type: 'nextRound' })
    expect(S.screen).toBe('pick')
    expect(S.situCards!.some((c) => first.includes(c))).toBe(false)
  })
  it('Song bekommt den Künstler in den Titel (es gibt keinen Künstler-Platz)', () => {
    let S = situStart(2)
    S = run(S, { type: 'pickSong', p: 1, i: 0, track: { id: 1, title: 'Mr. Brightside', title_short: 'Mr. Brightside', duration: 222, preview: '', artist: { name: 'The Killers' }, album: { cover_medium: '' } } as never })
    expect(S.songs[1][0]!.title).toBe('Mr. Brightside – The Killers')
  })
})
