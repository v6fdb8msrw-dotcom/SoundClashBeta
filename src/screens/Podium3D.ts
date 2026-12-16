import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

/**
 * Siegerehrung in 3D (Tims Wunsch, Dezember 2026; Technik wie beim 3D-Rad: three.js).
 * Echte Podest-Blöcke in den Spielerfarben steigen aus dem Boden, darauf landen die Profilbilder,
 * Scheinwerfer gehen nacheinander an (Lichtpfützen und Schatten; die sichtbaren Kegel malt CSS dahinter), Platz 1 bekommt den hellsten.
 * Namen, Punkte und Krone bleiben HTML (scharf, gleiche Schrift) und werden hier auf die 3D-Position
 * über dem Profilbild gesetzt. Abläufe und Zeiten kommen aus Podium.tsx.
 */
export interface PodiumItem {
  place: number
  color: string
  avatar: string
  /** Sekunden bis der Block aufsteigt (Profilbild folgt 0,35 s später) */
  at: number
  first: boolean
  label: HTMLElement | null
}

export interface Podium3D {
  dispose(): void
}

const HEIGHT: Record<number, number> = { 1: 1.75, 2: 1.25, 3: 0.85 }
const BW = 1.5,
  BD = 1.3

const easeOutBack = (x: number) => {
  const c1 = 1.5,
    c3 = c1 + 1
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2)
}
const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
/** gedämpftes Aufspringen (Profilbild landet) */
const bounce = (x: number) => (x >= 1 ? 1 : 1 - Math.cos(x * Math.PI * 3.2) * Math.exp(-x * 5.5) * (1 - x * 0.2))

function numberTexture(n: number) {
  const cv = document.createElement('canvas')
  cv.width = cv.height = 256
  const c = cv.getContext('2d')!
  c.font = '900 190px "Bebas Neue","Anton",Impact,sans-serif'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillStyle = 'rgba(0,0,0,.28)'
  c.fillText(String(n), 132, 146)
  c.fillStyle = '#ffffff'
  c.fillText(String(n), 128, 138)
  const t = new THREE.CanvasTexture(cv)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Profilbild rund ausgeschnitten mit Ring in der Spielerfarbe */
function avatarTexture(url: string, color: string, onReady: () => void) {
  const cv = document.createElement('canvas')
  cv.width = cv.height = 256
  const c = cv.getContext('2d')!
  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace
  const paint = (img?: HTMLImageElement) => {
    c.clearRect(0, 0, 256, 256)
    c.save()
    c.beginPath()
    c.arc(128, 128, 116, 0, Math.PI * 2)
    c.fillStyle = '#241433'
    c.fill()
    c.clip()
    if (img) {
      const s = Math.max(232 / img.naturalWidth, 232 / img.naturalHeight)
      const w = img.naturalWidth * s,
        h = img.naturalHeight * s
      c.drawImage(img, 128 - w / 2, 128 - h / 2, w, h)
    }
    c.restore()
    c.beginPath()
    c.arc(128, 128, 118, 0, Math.PI * 2)
    c.lineWidth = 14
    c.strokeStyle = color
    c.stroke()
    tex.needsUpdate = true
    onReady()
  }
  paint()
  if (url) {
    const img = new Image()
    if (!url.startsWith('data:')) img.crossOrigin = 'anonymous'
    img.onload = () => paint(img)
    img.src = url
  }
  return tex
}

export function createPodium3D(host: HTMLElement, items: PodiumItem[]): Podium3D | null {
  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
  } catch {
    return null
  }
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.domElement.className = 'pod3d'
  host.prepend(renderer.domElement)

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environment = env
  scene.environmentIntensity = 0.25

  const camera = new THREE.PerspectiveCamera(34, 2, 0.1, 60)
  const look = new THREE.Vector3(0, 1.75, 0)

  // Bühnenboden: dunkel glänzend, fängt Licht und Schatten
  // Rand läuft weich ins Bild aus (keine harte Kante)
  const fade = document.createElement('canvas')
  fade.width = fade.height = 256
  const fc = fade.getContext('2d')!
  const fg = fc.createRadialGradient(128, 128, 20, 128, 128, 128)
  fg.addColorStop(0, '#fff')
  fg.addColorStop(0.35, '#999')
  fg.addColorStop(0.62, '#000')
  fc.fillStyle = fg
  fc.fillRect(0, 0, 256, 256)
  const fadeTex = new THREE.CanvasTexture(fade)
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x241634, roughness: 0.4, metalness: 0.25, alphaMap: fadeTex, transparent: true, depthWrite: false })
  const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 96), floorMat)
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  scene.add(floor)

  scene.add(new THREE.HemisphereLight(0x8a7cff, 0x120818, 0.35))

  const n = items.length
  const xs = n === 1 ? [0] : n === 2 ? [-0.85, 0.85] : [-1.62, 0, 1.62]
  const disposables: { dispose(): void }[] = [env, pmrem, fadeTex, floorMat, floor.geometry]

  interface Rig {
    it: PodiumItem
    block: THREE.Group
    av: THREE.Mesh
    spot: THREE.SpotLight
    h: number
    x: number
    power: number
  }
  const rigs: Rig[] = items.map((it, k) => {
    const x = xs[k],
      h = HEIGHT[Math.min(3, it.place)] || 0.85
    const col = new THREE.Color(it.color)
    const block = new THREE.Group()
    block.position.x = x
    const geo = new RoundedBoxGeometry(BW, h, BD, 5, 0.09)
    geo.translate(0, h / 2, 0)
    const mat = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.32, metalness: 0.05, clearcoat: 0.8, clearcoatRoughness: 0.2, sheen: 0.4 })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.castShadow = mesh.receiveShadow = true
    block.add(mesh)
    // Platzzahl vorne
    const numTex = numberTexture(it.place)
    const num = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ map: numTex, transparent: true, toneMapped: false }))
    num.position.set(0, Math.min(h - 0.5, h * 0.55), BD / 2 + 0.004)
    block.add(num)
    // Goldkante oben
    const edge = new THREE.Mesh(new THREE.BoxGeometry(BW * 0.96, 0.03, BD * 0.96), new THREE.MeshStandardMaterial({ color: 0xffe2a0, metalness: 1, roughness: 0.25, envMapIntensity: 2 }))
    edge.position.y = h + 0.005
    block.add(edge)
    block.scale.y = 0.001
    scene.add(block)
    disposables.push(geo, mat, numTex, num.geometry, num.material as THREE.Material, edge.geometry, edge.material as THREE.Material)

    // Profilbild als Medaille auf dem Block
    const avTex = avatarTexture(it.avatar, it.color, () => 0)
    const r = it.first ? 0.56 : 0.48
    const avGeo = new THREE.CylinderGeometry(r, r, 0.07, 64)
    avGeo.rotateX(Math.PI / 2)
    const side = new THREE.MeshStandardMaterial({ color: col, metalness: 0.6, roughness: 0.3 })
    const face = new THREE.MeshBasicMaterial({ map: avTex, toneMapped: false })
    const av = new THREE.Mesh(avGeo, [side, face, side])
    av.castShadow = true
    av.visible = false
    scene.add(av)
    disposables.push(avTex, avGeo, side, face)

    // Scheinwerfer von oben mit sichtbarem Kegel
    const spot = new THREE.SpotLight(it.first ? col.clone().lerp(new THREE.Color(0xffffff), 0.55) : 0xffffff, 0, 14, it.first ? 0.32 : 0.26, 0.55, 1.2)
    spot.position.set(x * 1.25, 7.5, 2.2)
    spot.target.position.set(x, h, 0)
    spot.castShadow = true
    spot.shadow.mapSize.set(512, 512)
    scene.add(spot, spot.target)
    return { it, block, av, spot, h, x, power: it.first ? 220 : 120 }
  })

  // Zwei Show-Scheinwerfer, die vor dem Auftritt über die Bühne wischen
  const sweeps = [-1, 1].map((sgn) => {
    const s = new THREE.SpotLight(0xb8a8ff, 30, 16, 0.22, 0.6, 1.2)
    s.position.set(sgn * 5, 7, 3)
    scene.add(s, s.target)
    return { s, sgn }
  })

  const size = () => {
    const w = host.clientWidth || 600,
      h = host.clientHeight || 340
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  size()
  const ro = new ResizeObserver(size)
  ro.observe(host)

  const t0 = performance.now()
  const tmp = new THREE.Vector3()
  let raf = 0
  const frame = (now: number) => {
    const t = (now - t0) / 1000
    // Kamera: langsame Fahrt heran und leichtes Schwenken
    const dolly = clamp01(t / 7)
    const z = 9.6 - 1.4 * (1 - Math.pow(1 - dolly, 3))
    camera.position.set(Math.sin(t * 0.25) * 0.55, 2.6 + 0.15 * Math.sin(t * 0.33), z)
    camera.lookAt(look)
    const lastAt = Math.max(...items.map((i) => i.at))
    sweeps.forEach(({ s, sgn }) => {
      const k = Math.sin(t * 1.3 + (sgn > 0 ? 1.4 : 0))
      s.target.position.set(k * 2.6, 0, 0)
      s.intensity = 30 * (1 - clamp01((t - lastAt - 0.2) / 0.8))
    })
    for (const r of rigs) {
      const q = clamp01((t - r.it.at) / 0.7)
      r.block.scale.y = Math.max(0.001, easeOutBack(q))
      const qa = clamp01((t - r.it.at - 0.35) / 1.1)
      r.av.visible = qa > 0
      const top = r.h + (r.it.first ? 0.56 : 0.48) + 0.04
      r.av.position.set(r.x, top + (1 - bounce(qa)) * 3.2, 0.1)
      r.av.rotation.y = (1 - clamp01(qa * 1.6)) * Math.PI * 2 + Math.sin(t * 1.1 + r.x) * 0.12
      const ql = clamp01((t - r.it.at) / 0.45)
      const flick = ql < 1 ? (Math.random() < 0.3 ? 0.4 : 1) : 1
      r.spot.intensity = r.power * ql * flick
      // HTML-Beschriftung über dem Profilbild
      if (r.it.label) {
        tmp.set(r.x, top + (r.it.first ? 0.62 : 0.54), 0.1).project(camera)
        const W = host.clientWidth,
          H = host.clientHeight
        r.it.label.style.transform = `translate(${((tmp.x + 1) / 2) * W}px, ${((1 - tmp.y) / 2) * H}px) translate(-50%, -100%)`
      }
    }
    renderer.render(scene, camera)
    raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)

  return {
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      disposables.forEach((d) => d.dispose())
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
