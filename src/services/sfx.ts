/**
 * Klänge per Web Audio – unverändert aus dem Original (Frequenzen, Längen, Lautstärken).
 * Stumm, wenn der Ton-Schalter aus ist. Die Song-Vorschau ist davon unabhängig.
 */

let isMuted = () => false
let reduce = false
export function configureSfx(muted: () => boolean, reducedMotion: boolean) {
  isMuted = muted
  reduce = reducedMotion
}

let actx: AudioContext | null = null
export function ac(): AudioContext | null {
  if (isMuted()) return null
  try {
    if (!actx) actx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
    if (actx.state === 'suspended') void actx.resume()
    return actx
  } catch {
    return null
  }
}

export function tone(f: number, st: number, d: number, v?: number, ty?: OscillatorType) {
  const c = ac()
  if (!c) return
  const o = c.createOscillator(),
    g = c.createGain()
  o.type = ty || 'triangle'
  o.frequency.value = f
  const t = c.currentTime + st
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(v || 0.16, t + 0.02)
  g.gain.exponentialRampToValueAtTime(0.0001, t + d)
  o.connect(g).connect(c.destination)
  o.start(t)
  o.stop(t + d + 0.03)
}

let lastTick = 0
export function tick() {
  const now = performance.now()
  if (now - lastTick <= 16) return
  lastTick = now
  const c = ac()
  if (!c) return
  const t = c.currentTime,
    sr = c.sampleRate,
    len = Math.ceil(sr * 0.05)
  const b = c.createBuffer(1, len, sr),
    d = b.getChannelData(0)
  for (let i = 0; i < len; i++) {
    const x = i / len
    d[i] = (Math.random() * 2 - 1) * Math.pow(1 - x, 8)
  }
  const s = c.createBufferSource()
  s.buffer = b
  const hp = c.createBiquadFilter()
  hp.type = 'highpass'
  hp.frequency.value = 560
  const bp = c.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.value = 1500 + Math.random() * 1100
  bp.Q.value = 6
  const g = c.createGain()
  g.gain.value = 0.1 + Math.random() * 0.06
  s.connect(hp)
  hp.connect(bp)
  bp.connect(g)
  g.connect(c.destination)
  s.start(t)
  const o = c.createOscillator(),
    og = c.createGain()
  o.type = 'triangle'
  o.frequency.value = 150 + Math.random() * 45
  og.gain.setValueAtTime(0.0001, t)
  og.gain.exponentialRampToValueAtTime(0.045, t + 0.002)
  og.gain.exponentialRampToValueAtTime(0.0001, t + 0.05)
  o.connect(og).connect(c.destination)
  o.start(t)
  o.stop(t + 0.06)
}

let wh: { s: AudioBufferSourceNode; g: GainNode } | null = null
export function whoosh(ms: number) {
  const c = ac()
  if (!c || reduce) return
  const sr = c.sampleRate,
    len = Math.ceil(sr * 1.2)
  const b = c.createBuffer(1, len, sr),
    d = b.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
  const s = c.createBufferSource()
  s.buffer = b
  s.loop = true
  const bp = c.createBiquadFilter()
  bp.type = 'bandpass'
  bp.Q.value = 0.7
  const g = c.createGain()
  const t = c.currentTime,
    e = t + ms / 1000
  bp.frequency.setValueAtTime(280, t)
  bp.frequency.exponentialRampToValueAtTime(1500, e)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(0.012, t + 0.3)
  g.gain.linearRampToValueAtTime(0.04, e)
  s.connect(bp).connect(g).connect(c.destination)
  s.start()
  wh = { s, g }
}
export function stopWhoosh() {
  if (!wh || !actx) return
  const c = actx,
    n = wh
  wh = null
  try {
    const t = c.currentTime
    n.g.gain.cancelScheduledValues(t)
    n.g.gain.setValueAtTime(Math.max(0.0001, n.g.gain.value), t)
    n.g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18)
    n.s.stop(t + 0.22)
  } catch {
    // ignorieren
  }
}

export const ding = () => {
  tone(880, 0, 0.18, 0.16)
  tone(1320, 0.07, 0.24, 0.12)
}
export const chime = () => {
  tone(784, 0, 0.12, 0.16)
  tone(1175, 0.09, 0.32, 0.15)
  tone(1568, 0.2, 0.45, 0.1)
}
export const fanfare = () =>
  [
    [523, 0, 0.18],
    [659, 0.1, 0.18],
    [784, 0.2, 0.2],
    [1047, 0.32, 0.5],
  ].forEach((a) => tone(a[0], a[1], a[2], 0.18))
export function revealSound() {
  const c = ac()
  if (!c) return
  tone(587, 0, 0.16, 0.13)
  tone(880, 0.07, 0.3, 0.15)
  tone(1175, 0.15, 0.4, 0.1)
}
export function winSound() {
  ;[
    [523, 0, 0.16],
    [659, 0.09, 0.16],
    [784, 0.18, 0.18],
    [1047, 0.28, 0.3],
    [1319, 0.4, 0.45],
  ].forEach((a) => tone(a[0], a[1], a[2], 0.17, 'triangle'))
  tone(2093, 0.5, 0.6, 0.07, 'sine')
  tone(1568, 0.55, 0.5, 0.06, 'sine')
}
export function voteSound() {
  tone(659, 0, 0.14, 0.15)
  tone(988, 0.1, 0.16, 0.15)
  tone(1319, 0.22, 0.4, 0.13, 'triangle')
}
export const vib = (p: number | number[]) => {
  try {
    if (navigator.vibrate) navigator.vibrate(p)
  } catch {
    // nicht unterstützt
  }
}

export const SOUNDS = { ding, chime, fanfare, revealSound, winSound, voteSound }

/* ------------------------------------------------------------------
 * Neue Klänge (Tims Wunsch, Dezember 2026): sauberer, mit etwas Raum.
 * Alles synthetisch per Web Audio – keine Dateien, nichts zu laden, kostenlos.
 * ------------------------------------------------------------------ */

let bus: { c: AudioContext; dry: GainNode; wet: GainNode } | null = null
/** Gemeinsamer Ausgang mit leichtem Hall und Kompressor, damit alles wie aus einem Guss klingt. */
function out(): { c: AudioContext; dry: GainNode; wet: GainNode } | null {
  const c = ac()
  if (!c) return null
  if (bus && bus.c === c) return bus
  const comp = c.createDynamicsCompressor()
  comp.threshold.value = -16
  comp.ratio.value = 3
  comp.connect(c.destination)
  const dry = c.createGain()
  dry.connect(comp)
  // kurzer, heller Raum (Impulsantwort aus abklingendem Rauschen)
  const len = Math.ceil(c.sampleRate * 1.1)
  const ir = c.createBuffer(2, len, c.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch)
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2)
  }
  const conv = c.createConvolver()
  conv.buffer = ir
  const wet = c.createGain()
  wet.gain.value = 0.22
  wet.connect(conv).connect(comp)
  bus = { c, dry, wet }
  return bus
}
function send(node: AudioNode, wet = 1) {
  const b = out()
  if (!b) return
  node.connect(b.dry)
  if (wet > 0) {
    const g = b.c.createGain()
    g.gain.value = wet
    node.connect(g).connect(b.wet)
  }
}
function noiseBuf(c: AudioContext, sec: number) {
  const len = Math.ceil(c.sampleRate * sec)
  const b = c.createBuffer(1, len, c.sampleRate)
  const d = b.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
  return b
}
/** Glocke (FM): klarer Anschlag, weiches Ausklingen. */
function bell(f: number, st: number, d: number, v = 0.12) {
  const b = out()
  if (!b) return
  const c = b.c,
    t = c.currentTime + st
  const car = c.createOscillator(),
    mod = c.createOscillator(),
    mg = c.createGain(),
    g = c.createGain()
  car.frequency.value = f
  mod.frequency.value = f * 2.76
  mg.gain.setValueAtTime(f * 1.6, t)
  mg.gain.exponentialRampToValueAtTime(1, t + d)
  mod.connect(mg).connect(car.frequency)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(v, t + 0.006)
  g.gain.exponentialRampToValueAtTime(0.0001, t + d)
  car.connect(g)
  send(g, 0.9)
  car.start(t)
  mod.start(t)
  car.stop(t + d + 0.05)
  mod.stop(t + d + 0.05)
}

let lastPeg = 0
/** Rad: Holz-Klack am Zapfen – fester Ton, leiser und tiefer, je langsamer das Rad. speed 0…1 */
export function pegTick(speed = 0.5) {
  const now = performance.now()
  if (now - lastPeg < 24) return
  lastPeg = now
  const b = out()
  if (!b) return
  const c = b.c,
    t = c.currentTime
  const s = Math.max(0.15, Math.min(1, speed || 0))
  // Anschlag: kurzes, gefiltertes Rauschen
  const n = c.createBufferSource()
  n.buffer = noiseBuf(c, 0.03)
  const bp = c.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.value = 2600
  bp.Q.value = 2.5
  const ng = c.createGain()
  ng.gain.setValueAtTime(0.09 * (0.5 + s / 2), t)
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.025)
  n.connect(bp).connect(ng)
  send(ng, 0.15)
  n.start(t)
  // Holzkörper: kurzer Ton mit schnellem Abfall
  const o = c.createOscillator(),
    og = c.createGain()
  o.type = 'sine'
  o.frequency.setValueAtTime(1150 + 250 * s, t)
  o.frequency.exponentialRampToValueAtTime(520, t + 0.04)
  og.gain.setValueAtTime(0.0001, t)
  og.gain.exponentialRampToValueAtTime(0.07 * (0.55 + s / 2), t + 0.002)
  og.gain.exponentialRampToValueAtTime(0.0001, t + 0.05)
  o.connect(og)
  send(og, 0.2)
  o.start(t)
  o.stop(t + 0.07)
}

/** Rad landet: Glocke mit Funkeln. */
export function landSound() {
  bell(880, 0, 1.4, 0.11)
  bell(1320, 0.05, 1.1, 0.06)
  ;[1760, 2217, 2637].forEach((f, i) => bell(f, 0.12 + i * 0.06, 0.5, 0.03))
}

/** Wusch für große Übergänge (gefiltertes Rauschen, Filter fährt hoch und runter). */
export function swoosh(dur = 0.6, v = 0.18) {
  const b = out()
  if (!b || reduce) return
  const c = b.c,
    t = c.currentTime
  const n = c.createBufferSource()
  n.buffer = noiseBuf(c, dur + 0.1)
  const bp = c.createBiquadFilter()
  bp.type = 'bandpass'
  bp.Q.value = 1.4
  bp.frequency.setValueAtTime(300, t)
  bp.frequency.exponentialRampToValueAtTime(3200, t + dur * 0.55)
  bp.frequency.exponentialRampToValueAtTime(700, t + dur)
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(v, t + dur * 0.45)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  n.connect(bp).connect(g)
  send(g, 0.35)
  n.start(t)
  n.stop(t + dur + 0.1)
}

/** Dumpfer Schlag (Pauke/Tom), z. B. für „Schere – Stein – Papier“. */
export function thump(st = 0, f = 120, v = 0.3) {
  const b = out()
  if (!b) return
  const c = b.c,
    t = c.currentTime + st
  const o = c.createOscillator(),
    g = c.createGain()
  o.type = 'sine'
  o.frequency.setValueAtTime(f * 1.8, t)
  o.frequency.exponentialRampToValueAtTime(f, t + 0.08)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(v, t + 0.004)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35)
  o.connect(g)
  send(g, 0.25)
  o.start(t)
  o.stop(t + 0.4)
}

/** Kurzer Plopp (Aufdecken, Karte, Zeichen erscheint). */
export function pop(st = 0, f = 660) {
  const b = out()
  if (!b) return
  const c = b.c,
    t = c.currentTime + st
  const o = c.createOscillator(),
    g = c.createGain()
  o.type = 'triangle'
  o.frequency.setValueAtTime(f * 0.6, t)
  o.frequency.exponentialRampToValueAtTime(f * 1.5, t + 0.06)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(0.16, t + 0.008)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16)
  o.connect(g)
  send(g, 0.3)
  o.start(t)
  o.stop(t + 0.2)
}

/** Trommelwirbel, der schneller wird (vor Platz 1). */
export function drumroll(sec = 1.6, v = 0.11) {
  const b = out()
  if (!b || reduce) return
  const c = b.c,
    t0 = c.currentTime
  let t = 0,
    gap = 0.09
  while (t < sec) {
    const n = c.createBufferSource()
    n.buffer = noiseBuf(c, 0.08)
    const bp = c.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 1800
    bp.Q.value = 0.8
    const g = c.createGain()
    const at = t0 + t,
      lv = v * (0.45 + 0.55 * (t / sec))
    g.gain.setValueAtTime(lv, at)
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.07)
    n.connect(bp).connect(g)
    send(g, 0.2)
    n.start(at)
    t += gap
    gap = Math.max(0.035, gap * 0.94)
  }
}

/** Tusch für Platz 1: Beckenschlag plus heller Dur-Akkord mit Glocken. */
export function tada(st = 0) {
  const b = out()
  if (!b) return
  const c = b.c,
    t = c.currentTime + st
  const n = c.createBufferSource()
  n.buffer = noiseBuf(c, 1.6)
  const hp = c.createBiquadFilter()
  hp.type = 'highpass'
  hp.frequency.value = 5000
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(0.12, t + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5)
  n.connect(hp).connect(g)
  send(g, 0.5)
  n.start(t)
  thump(st, 90, 0.35)
  ;[523, 659, 784, 1047].forEach((f, i) => bell(f, st + 0.02 + i * 0.03, 1.6, 0.07))
}

/** Intro-Akzent beim Öffnen (Schlag + aufsteigende Glocken). */
export function introSting() {
  thump(0.05, 70, 0.32)
  swoosh(0.7, 0.12)
  ;[392, 523, 659, 784].forEach((f, i) => bell(f, 0.35 + i * 0.07, 0.9, 0.05))
}
