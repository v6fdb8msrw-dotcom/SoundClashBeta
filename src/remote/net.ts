import { joinRoom } from 'trystero'
import { roomConfig } from './protocol'

/**
 * Verbindung zwischen Hauptgerät und Handys. Normal: WebRTC über Trystero (kostenlose Nostr-Relays nur für
 * den Verbindungsaufbau, nichts wird gespeichert). Mit `?net=local` läuft alles über BroadcastChannel –
 * zum Testen mit mehreren Tabs desselben Browsers, ganz ohne Internet (Idee aus „Die Quote“).
 */

export interface NetAction {
  send(data: unknown, opts?: { target?: string | string[] }): void
  onMessage: ((data: unknown, meta: { peerId: string }) => void) | null
}
export interface NetRoom {
  makeAction(name: string): NetAction
  onPeerJoin: ((peerId: string) => void) | null
  onPeerLeave: ((peerId: string) => void) | null
  leave(): void
}

export const LOCAL = typeof location !== 'undefined' && new URLSearchParams(location.search).get('net') === 'local'

export function openRoom(code: string): NetRoom {
  if (LOCAL) return localRoom(code)
  const room = joinRoom(roomConfig(code), 'room-' + code)
  const out: NetRoom = {
    makeAction(name) {
      const a = room.makeAction(name)
      const act: NetAction = {
        send: (data, opts) => void a.send(data as never, opts as never),
        onMessage: null,
      }
      a.onMessage = ((data: unknown, meta: { peerId: string }) => act.onMessage?.(data, meta)) as never
      return act
    },
    onPeerJoin: null,
    onPeerLeave: null,
    leave: () => void room.leave(),
  }
  room.onPeerJoin = (id: string) => out.onPeerJoin?.(id)
  room.onPeerLeave = (id: string) => out.onPeerLeave?.(id)
  return out
}

/** Tabs desselben Browsers: Begrüßung, Herzschlag alle 3 s, wer 12 s schweigt, gilt als weg. */
function localRoom(code: string): NetRoom {
  const ch = new BroadcastChannel('soundclash-' + code)
  const me = Math.random().toString(36).slice(2)
  const seen = new Map<string, number>()
  const actions = new Map<string, NetAction>()
  const post = (m: object) => ch.postMessage({ from: me, ...m })
  const room: NetRoom = {
    makeAction(name) {
      const act: NetAction = {
        send: (data, opts) => {
          const t = opts?.target
          if (Array.isArray(t)) t.forEach((to) => post({ kind: 'data', action: name, to, data }))
          else post({ kind: 'data', action: name, to: t, data })
        },
        onMessage: null,
      }
      actions.set(name, act)
      return act
    },
    onPeerJoin: null,
    onPeerLeave: null,
    leave: () => {
      clearInterval(beat)
      post({ kind: 'bye' })
      ch.close()
    },
  }
  const meet = (id: string) => {
    const fresh = !seen.has(id)
    seen.set(id, Date.now())
    if (fresh) room.onPeerJoin?.(id)
  }
  const drop = (id: string) => {
    if (seen.delete(id)) room.onPeerLeave?.(id)
  }
  ch.onmessage = (e) => {
    const { from, to, kind, action, data } = e.data || {}
    if (!from || from === me || (to && to !== me)) return
    if (kind === 'hi') {
      post({ kind: 'yo', to: from })
      seen.delete(from)
      meet(from)
    } else if (kind === 'bye') drop(from)
    else if (kind === 'ping' && !seen.has(from)) post({ kind: 'hi', to: from })
    else {
      meet(from)
      if (kind === 'data') actions.get(action)?.onMessage?.(data, { peerId: from })
    }
  }
  // erst nach dem Einrichten der Aktionen grüßen
  setTimeout(() => post({ kind: 'hi' }), 0)
  const beat = setInterval(() => {
    post({ kind: 'ping' })
    const t = Date.now()
    for (const [id, at] of seen) if (t - at > 12000) drop(id)
  }, 3000)
  addEventListener('pagehide', () => post({ kind: 'bye' }))
  return room
}
