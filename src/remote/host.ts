import { openRoom, type NetRoom } from './net'
import { dispatch, getState, subscribe } from '../app/store'
import { play, playing, stopAudio, subscribeAudio } from '../services/audio'
import { allFull, drawer, parts, pickOrder, voteTotal } from '../core/game'
import type { State } from '../core/types'
import { MAX_PLAYERS } from '../core/constants'
import { buildView, ctlButtons, duelKey, newCode, slimTrack, type PhoneMsg, type PhoneState, type Role } from './protocol'

/**
 * Hauptgerät: öffnet einen Raum mit Spielcode, schickt den Spielstand an gekoppelte Handys
 * und führt deren Wünsche als normale Spielaktionen aus – nur wenn sie gerade erlaubt sind.
 * Verbindung: WebRTC direkt zwischen den Geräten (Trystero). Für den Verbindungsaufbau dienen
 * kostenlose öffentliche Nostr-Relays; Spieldaten werden nirgends gespeichert.
 */

const SS_KEY = 'soundclash.app.pair'

interface Phone {
  role: Role | null
}

let room: NetRoom | null = null
let code: string | null = null
const phones = new Map<string, Phone>()
/** Stimme je Handy für das aktuelle Duell. */
const votes = new Map<string, number>()
let votesKey = ''
let sendView: ((v: unknown, o?: { target?: string | string[] }) => void) | null = null
let sendAvatars: ((v: unknown, o?: { target?: string | string[] }) => void) | null = null
let sendMine: ((v: unknown, o?: { target?: string | string[] }) => void) | null = null
let unsub: (() => void) | null = null
let viewT: ReturnType<typeof setTimeout> | undefined
/** Herzschlag: Handys merken so, wenn das Hauptgerät weg ist, und verbinden sich selbst neu. */
let beatT: ReturnType<typeof setInterval> | undefined
let lastAvatars = ''

const listeners = new Set<() => void>()
let version = 0
const notify = () => {
  version++
  listeners.forEach((f) => f())
}
export const subscribeHost = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}
export const hostVersion = () => version
export const hostInfo = () => ({ code, phones: [...phones.values()] })

export function joinUrl(c: string) {
  return location.origin + location.pathname + '?join=' + c
}

function avatarsOf(S: State) {
  const out: Record<number, string> = {}
  for (let p = 1; p <= S.players; p++) out[p] = S.avatar[p] || ''
  return out
}

/** Spieler, dessen Song gerade auf dem Hauptgerät läuft (Schlüssel d1_0, l2_3, s1_0 …). */
function nowPlayingPlayer(): number | null {
  const m = playing ? /^(?:d|v|l|s)(\d+)_/.exec(playing) : null
  return m ? +m[1] : null
}
/** Spielerplätze mit verbundenem Handy. */
/**
 * Wer fehlt, hält niemanden auf (Idee aus „Die Quote“): Ein Spieler, dessen Handy schon verbunden war und
 * seit GONE_MS weg ist, wird übersprungen – Songwahl gilt als fertig, sein Song wird aufgedeckt,
 * bei Schere-Stein-Papier bekommt er ein Zufallszeichen, die letzte Karte kommt aus dem Stapel.
 * Wer von Anfang an ohne Handy spielt (am Hauptgerät), ist davon nicht betroffen.
 */
const GONE_MS = 20000
const everOnline = new Set<number>()
const goneSince = new Map<number, number>()
function gone(p: number) {
  if (!everOnline.has(p)) return false
  const t = goneSince.get(p)
  return t !== undefined && Date.now() - t > GONE_MS
}
function watchdog() {
  const S = getState()
  const on = new Set(onlineRoles())
  const now = Date.now()
  everOnline.forEach((p) => {
    if (on.has(p)) goneSince.delete(p)
    else if (!goneSince.has(p)) goneSince.set(p, now)
  })
  if (!S.phoneMode) return
  if ((S.screen === 'pick' || S.screen === 'songs') && !S.rps) {
    const missing = parts(S).filter((q) => !S.ready[q])
    if (missing.length && missing.length < parts(S).length && missing.every(gone)) missing.forEach((q) => dispatch({ type: 'phoneReady', p: q }))
  }
  if (S.screen === 'listen' && S.listen && !S.listen.shown && gone(S.listen.order[S.listen.idx])) dispatch({ type: 'listenPlay' })
  if (S.rps && !S.rps.winner) {
    const signs = ['rock', 'paper', 'scissors'] as const
    S.rps.alive.filter((q) => !S.rps!.picks[q] && gone(q)).forEach((q) => dispatch({ type: 'rpsPick', p: q, v: signs[Math.floor(Math.random() * 3)] }))
  }
  if (S.screen === 'situWrite' && S.situWriter && gone(S.situWriter)) dispatch({ type: 'situSkip' })
}

export function onlineRoles(): number[] {
  const out = new Set<number>()
  phones.forEach((p) => typeof p.role === 'number' && out.add(p.role))
  return [...out].sort()
}

/** Wer per Handy wofür gestimmt hat: Song (Spieler-Nr.) → Rollen der Handys. */
export function voterRoles(): Record<number, Role[]> {
  const out: Record<number, Role[]> = {}
  if (votesKey !== duelKey(getState())) return out
  votes.forEach((p, peerId) => {
    const r = phones.get(peerId)?.role
    if (r == null) return
    ;(out[p] = out[p] || []).push(r)
  })
  for (const k in out) out[k].sort((a, b) => (a === 'audience' ? 99 : a) - (b === 'audience' ? 99 : b))
  return out
}

function pushView(target?: string) {
  if (!room || !sendView) return
  const S = getState()
  sendView(buildView(S, { playingKey: playing, nowPlaying: nowPlayingPlayer(), online: onlineRoles(), voters: voterRoles() }), target ? { target } : undefined)
  const av = avatarsOf(S)
  const sig = JSON.stringify(av).length + ':' + Object.values(av).map((x) => x.slice(-24)).join('|')
  if (target || sig !== lastAvatars) {
    lastAvatars = sig
    sendAvatars?.(av, target ? { target } : undefined)
  }
}

function pushMine(peerId: string) {
  const S = getState()
  const st: PhoneState = { vote: votesKey === duelKey(S) ? (votes.get(peerId) ?? null) : null, key: duelKey(S) }
  sendMine?.(st, { target: peerId })
}

function onState() {
  const S = getState()
  // Stimmen gelten pro Duell; nach „Zurücksetzen“/„Nochmal abstimmen“ am Host wieder frei
  const k = duelKey(S)
  if (k !== votesKey || (S.votePhase === 'tally' && voteTotal(S) === 0 && votes.size)) {
    votesKey = k
    votes.clear()
    phones.forEach((_, id) => pushMine(id))
    notify()
  }
  clearTimeout(viewT)
  viewT = setTimeout(() => pushView(), 120)
}

/**
 * Mit Handys: Haben alle verbundenen Handys abgestimmt, schließt die Abstimmung von selbst und das
 * Ergebnis wird aufgedeckt (Tims Wunsch, MECHANIK §16).
 */
function autoClose() {
  const S = getState()
  if (!S.phoneMode || S.screen !== 'duel' || S.votePhase !== 'tally') return
  const voters = [...phones.entries()].filter(([, ph]) => ph.role !== null)
  if (voters.length < 2 || !voters.every(([id]) => votes.has(id))) return
  const key = duelKey(S)
  setTimeout(() => {
    const T = getState()
    if (T.screen === 'duel' && T.votePhase === 'tally' && duelKey(T) === key) dispatch({ type: 'voteClose' })
  }, 900)
}

function canAct(S: State, role: Role | null, m: PhoneMsg): boolean {
  if (role === null) return false
  switch (m.t) {
    case 'vote':
      // Handy-Modus: abgestimmt wird erst im Versus-Screen, wenn alle Songs aufgedeckt sind
      // Für den eigenen Song kann man nicht stimmen (Tims Vorgabe, MECHANIK §11)
      if (m.p === role) return false
      return S.screen === 'duel' && S.audience && S.votePhase === 'tally' && m.key === duelKey(S) && (S.sd ? !!(S.sdArt && S.sdArt[m.p]) : m.p >= 1 && m.p <= S.players)
    case 'rps':
      // nur Spieler, die im Gleichstand noch drin sind, und nur für die laufende Runde
      return (
        typeof role === 'number' &&
        (S.screen === 'duel' || (!!S.sd && (S.screen === 'pick' || S.screen === 'songs'))) &&
        !!S.rps &&
        !S.rps.winner &&
        S.rps.alive.includes(role) &&
        !S.rps.picks[role] &&
        m.n === S.rps.n
      )
    case 'spin':
      return role !== 'audience' && S.screen === 'draft' && !S.pending && !S.spin && !allFull(S) && drawer(S) === role
    case 'place':
      return role !== 'audience' && S.screen === 'draft' && !!S.pending && S.pending.player === role
    case 'pickSong':
    case 'manualSong':
      if (role === 'audience') return false
      // Handy-Modus: alle Teilnehmer wählen gleichzeitig
      if (S.screen === 'pick' && S.phoneMode) return parts(S).includes(role) && m.i === S.duel
      if (S.screen === 'pick') return pickOrder(S, S.duel)[S.pickIdx] === role && m.i === S.duel
      if (S.screen === 'songs') return !!(S.songs[role] && m.i >= 0 && m.i < S.songs[role].length) && !(S.sd && !S.sdArt?.[role])
      return false
    case 'pickNext':
      return role !== 'audience' && !S.phoneMode && S.screen === 'pick' && pickOrder(S, S.duel)[S.pickIdx] === role
    case 'pickDone':
      return role !== 'audience' && S.phoneMode && (S.screen === 'pick' || S.screen === 'songs') && parts(S).includes(role)
    case 'reveal':
      return S.screen === 'listen' && !!S.listen && S.listen.order[S.listen.idx] === role
    case 'listenNext':
      return S.screen === 'listen' && !!S.listen && S.listen.shown && S.listen.order[S.listen.idx] === role
    case 'ctl':
      // Spielleiter: Spieler 1 darf alles, was gerade auch am Hauptgerät als Knopf steht
      return role === 1 && ctlButtons(S, playing).some((b) => b.a === m.a && (b.p ?? null) === (m.p ?? null))
    case 'favToggle':
      return typeof role === 'number' && role <= S.players && S.screen === 'setup' && S.favMode && typeof m.name === 'string' && m.name.length < 80
    case 'situCard':
    case 'situSkip':
      // nur wer hinten liegt, schreibt die letzte Karte
      return S.screen === 'situWrite' && role === S.situWriter && (m.t === 'situSkip' || (typeof m.text === 'string' && m.text.length <= 200))
  }
  return false
}

function onPhone(m: PhoneMsg, peerId: string) {
  const ph = phones.get(peerId) || { role: null }
  phones.set(peerId, ph)
  if (m.t === 'hello') {
    ph.role = m.role === 'audience' || (typeof m.role === 'number' && m.role >= 1 && m.role <= MAX_PLAYERS) ? m.role : null
    if (typeof ph.role === 'number') everOnline.add(ph.role)
    notify()
    pushView()
    pushMine(peerId)
    return
  }
  const S = getState()
  if (!canAct(S, ph.role, m)) return
  switch (m.t) {
    case 'vote': {
      // Eine Stimme pro Handy und Duell; Wechsel = alte Stimme zurück, neue dazu (wie − und +1 am Host)
      const prev = votes.get(peerId)
      if (prev === m.p) return
      if (prev != null && (S.tally[prev] || 0) > 0) dispatch({ type: 'bump', p: prev, d: -1 })
      dispatch({ type: 'bump', p: m.p, d: 1 })
      votes.set(peerId, m.p)
      votesKey = duelKey(getState())
      pushMine(peerId)
      notify()
      autoClose()
      return
    }
    case 'rps':
      return dispatch({ type: 'rpsPick', p: ph.role as number, v: m.v })
    case 'situCard':
      return dispatch({ type: 'situCard', text: m.text })
    case 'situSkip':
      return dispatch({ type: 'situSkip' })
    case 'spin':
      return dispatch({ type: 'spin' })
    case 'place':
      return dispatch({ type: 'place', pos: m.pos })
    case 'pickSong':
      return dispatch({ type: 'pickSong', p: ph.role as number, i: m.i, track: slimTrack(m.track) })
    case 'manualSong':
      return dispatch({ type: 'manualSong', p: ph.role as number, i: m.i, text: String(m.text || '').slice(0, 120), id: 'm' + Date.now() })
    case 'pickNext':
      return dispatch({ type: 'pickNext' })
    case 'pickDone':
      return dispatch({ type: 'phoneReady', p: ph.role as number, on: m.on !== false })
    case 'reveal':
      return dispatch({ type: 'listenPlay' })
    case 'listenNext':
      return dispatch({ type: 'listenNext' })
    case 'ctl': {
      if (m.a === 'play') {
        const i = S.duel
        const so = (S.songs[m.p!] || [])[i]
        const k = 'd' + m.p + '_' + i
        if (playing === k) return stopAudio()
        return play(so?.preview || '', k, so?.cover)
      }
      if (m.a === 'forceReady') return parts(S).forEach((q) => !S.ready[q] && dispatch({ type: 'phoneReady', p: q }))
      if (m.a === 'win' || m.a === 'vwin') return dispatch({ type: m.a, p: m.p! })
      return dispatch({ type: m.a } as never)
    }
    case 'favToggle': {
      // Vom Handy nur eigene Favoriten wieder herausnehmen
      const n = m.name.trim()
      const key = n.toLowerCase()
      if (S.pool.some((x) => x.toLowerCase().trim() === key) && S.favOwner[key] && S.favOwner[key] !== ph.role) return
      return dispatch({ type: 'poolToggle', name: n, by: ph.role as number })
    }
  }
}

/** Kopplung starten (oder mit gespeichertem Code wieder aufnehmen). */
export function startHost(): string {
  if (room && code) return code
  try {
    code = sessionStorage.getItem(SS_KEY) || newCode()
    sessionStorage.setItem(SS_KEY, code)
  } catch {
    code = code || newCode()
  }
  room = openRoom(code)
  const view = room.makeAction('view')
  const avatars = room.makeAction('avatars')
  const mine = room.makeAction('mine')
  const msg = room.makeAction('msg')
  sendView = (v, o) => void view.send(v as never, o as never)
  sendAvatars = (v, o) => void avatars.send(v as never, o as never)
  sendMine = (v, o) => void mine.send(v as never, o as never)
  msg.onMessage = (data: unknown, meta: { peerId: string }) => onPhone(data as PhoneMsg, meta.peerId)
  room.onPeerJoin = (peerId: string) => {
    phones.set(peerId, phones.get(peerId) || { role: null })
    notify()
    pushView(peerId)
  }
  room.onPeerLeave = (peerId: string) => {
    phones.delete(peerId)
    // Stimme bleibt im Ergebnis (wie am Host gezählt), nur die Zuordnung zum Handy entfällt
    votes.delete(peerId)
    notify()
    pushView()
  }
  const u1 = subscribe(onState)
  const u2 = subscribeAudio(() => {
    clearTimeout(viewT)
    viewT = setTimeout(() => pushView(), 120)
  })
  unsub = () => (u1(), u2())
  clearInterval(beatT)
  beatT = setInterval(() => {
    if (phones.size) pushView()
    watchdog()
  }, 4000)
  votesKey = duelKey(getState())
  notify()
  return code
}

export function stopHost() {
  unsub?.()
  unsub = null
  clearInterval(beatT)
  void room?.leave()
  room = null
  code = null
  phones.clear()
  votes.clear()
  sendView = sendAvatars = sendMine = null
  try {
    sessionStorage.removeItem(SS_KEY)
  } catch {
    // ignorieren
  }
  notify()
}

/** Nach einem Neuladen des Hauptgeräts die Kopplung automatisch fortsetzen. */
export function resumeHost() {
  try {
    if (sessionStorage.getItem(SS_KEY)) startHost()
  } catch {
    // ignorieren
  }
}

/* ------------------------------------------------------------------ */
/* Testspieler (Idee aus „Die Quote“): ?bots=N                          */
/* ------------------------------------------------------------------ */

/**
 * Testspieler spielen über dieselben Handy-Nachrichten mit wie echte Handys (alles läuft durch `canAct`).
 * Sie übernehmen die Spieler 2 bis N+1. Spieler 1 bleibt frei – zum Testen mit einem echten Handy
 * oder einem zweiten Tab (`?join=CODE&net=local`). Nur zum Entwickeln, nicht im normalen Spiel.
 */
export function startBots(n: number) {
  startHost()
  const ids: { id: string; role: number }[] = []
  for (let k = 0; k < n; k++) {
    const id = 'bot-' + (k + 2)
    phones.set(id, { role: null })
    onPhone({ t: 'hello', role: k + 2 }, id)
    ids.push({ id, role: k + 2 })
  }
  const voted = new Set<string>()
  let lastListen = ''
  setInterval(() => {
    const S = getState()
    for (const { id, role: p } of ids) {
      if (p > S.players) continue
      const say = (m: PhoneMsg) => onPhone(m, id)
      if (S.screen === 'draft') {
        if (S.pending?.player === p) say({ t: 'place', pos: Math.max(0, (S.sameArtist ? S.lineup[1] : S.lineup[p]).indexOf(null)) })
        else if (!S.pending && !S.spin && drawer(S) === p) say({ t: 'spin' })
      }
      if (S.rps && !S.rps.winner && S.rps.alive.includes(p) && !S.rps.picks[p]) {
        say({ t: 'rps', v: (['rock', 'paper', 'scissors'] as const)[Math.floor(Math.random() * 3)], n: S.rps.n })
        continue
      }
      if ((S.screen === 'pick' || S.screen === 'songs') && parts(S).includes(p) && !S.ready[p]) {
        const idxs = S.screen === 'songs' ? (S.songs[p] || []).map((_, i) => i) : [S.sd ? 0 : S.duel]
        idxs.forEach((i) => !(S.songs[p] || [])[i] && say({ t: 'manualSong', i, text: 'Testsong ' + p + '.' + (i + 1) }))
        say({ t: 'pickDone' })
      }
      if (S.screen === 'listen' && S.listen && S.listen.order[S.listen.idx] === p) {
        const k = S.round + '-' + S.duel + '-' + S.listen.idx
        if (!S.listen.shown) say({ t: 'reveal' })
        else if (lastListen === k) say({ t: 'listenNext' })
        lastListen = k
      }
      if (S.screen === 'duel' && S.audience && S.votePhase === 'tally') {
        const key = duelKey(S) + '|' + id
        const others = parts(S).filter((q) => q !== p)
        if (!voted.has(key) && others.length) {
          voted.add(key)
          say({ t: 'vote', p: others[Math.floor(Math.random() * others.length)], key: duelKey(S) })
        }
      }
      if (S.screen === 'situWrite' && S.situWriter === p) say({ t: 'situCard', text: 'Testspieler ' + p + ' schreibt: Du stehst im Regen ohne Schirm.' })
    }
  }, 1500)
}
