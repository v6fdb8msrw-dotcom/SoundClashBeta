import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

/**
 * Glücksrad in 3D (Tims Wunsch, Dezember 2026; Technik wie in „Die Quote“: three.js).
 * Die Radfläche (Farben, Künstlerbilder, Namen) kommt unverändert aus der 2D-Zeichnung als Textur.
 * Echt in 3D: leicht nach hinten geneigtes Rad mit Glanzlack, Metallrand, 30 Zapfen, die mitdrehen,
 * und oben eine Zunge, die an jedem Zapfen hängenbleibt und zurückfedert. Licht kommt aus einer
 * Raum-Umgebung (Spiegelungen auf Rand und Zapfen). Gleiche Größe wie das 2D-Rad.
 */
export interface Wheel3D {
  /** Radfläche neu übernehmen und mit der Drehung `rot` (wie im 2D-Rad) zeichnen */
  render(rot: number): void
  /** Ein Zapfen läuft an der Zunge vorbei */
  flick(strength: number): void
  /** Akzentfarbe (Theme) für den Rand */
  setAccent(css: string): void
  resize(): void
  dispose(): void
}

const PEGS = 30

export function createWheel3D(host: HTMLElement, face: HTMLCanvasElement): Wheel3D | null {
  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    })
  } catch {
    return null
  }
  renderer.setPixelRatio(Math.min(2.5, window.devicePixelRatio || 1))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.domElement.className = 'wheel3d'
  host.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environment = env

  // Kamera frontal; das Rad selbst ist leicht nach hinten gekippt → echte Tiefe, kaum mehr Platz
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 50)
  camera.position.set(0, 0, 5.15)

  const R = 1
  const wheel = new THREE.Group()
  wheel.rotation.x = -0.2
  scene.add(wheel)

  // Radfläche: Textur aus der 2D-Zeichnung, glänzend lackiert
  const tex = new THREE.CanvasTexture(face)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy()
  // Farben 1:1 wie gezeichnet (der Glanz ist schon in der Zeichnung; echte Spiegelung der
  // Raum-Lichter auf der Fläche wäre ein großer weißer Fleck)
  const faceMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })
  const faceMesh = new THREE.Mesh(new THREE.CircleGeometry(R, 160), faceMat)
  faceMesh.position.z = 0.061
  wheel.add(faceMesh)

  // Radkörper (Kante) und Rückseite
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(R * 1.005, R * 1.005, 0.12, 160, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0x1a1a20,
      metalness: 0.6,
      roughness: 0.35,
    }),
  )
  body.rotation.x = Math.PI / 2
  wheel.add(body)

  // Metallrand in der Album-Farbe
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    metalness: 0.92,
    roughness: 0.22,
    envMapIntensity: 1.2,
  })
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R * 1.035, 0.055, 32, 200), rimMat)
  rim.position.z = 0.03
  wheel.add(rim)

  // Zapfen: drehen mit dem Rad
  const pegs = new THREE.Group()
  pegs.position.z = 0.07
  const pegMat = new THREE.MeshStandardMaterial({
    color: 0xf6e7c0,
    metalness: 1,
    roughness: 0.18,
    envMapIntensity: 1.4,
  })
  const pegGeo = new THREE.CylinderGeometry(0.022, 0.026, 0.12, 20)
  const capGeo = new THREE.SphereGeometry(0.03, 20, 14)
  for (let k = 0; k < PEGS; k++) {
    const a = (k / PEGS) * Math.PI * 2
    const g = new THREE.Group()
    g.position.set(Math.cos(a) * R * 0.965, Math.sin(a) * R * 0.965, 0)
    const p = new THREE.Mesh(pegGeo, pegMat)
    p.rotation.x = Math.PI / 2
    p.position.z = 0.04
    const c = new THREE.Mesh(capGeo, pegMat)
    c.position.z = 0.1
    g.add(p, c)
    pegs.add(g)
  }
  wheel.add(pegs)

  // Nabe (der SPIN-Knopf liegt als HTML darüber) – nur ein Metallring als Fassung
  const hubRing = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.03, 20, 100), rimMat)
  hubRing.position.z = 0.075
  wheel.add(hubRing)

  // Zunge oben: hängt an einem Gelenk, federt zurück
  const tongue = new THREE.Group()
  tongue.position.set(0, R * 1.13, 0.16)
  const shape = new THREE.Shape()
  shape.moveTo(-0.075, 0)
  shape.lineTo(0.075, 0)
  shape.lineTo(0, -0.26)
  shape.closePath()
  const tongueMesh = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, {
      depth: 0.04,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 3,
    }),
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.2,
      roughness: 0.25,
      clearcoat: 1,
      envMapIntensity: 1,
    }),
  )
  tongueMesh.position.z = -0.02
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.1, 24), rimMat)
  pin.rotation.x = Math.PI / 2
  tongue.add(tongueMesh, pin)
  wheel.add(tongue)

  // Licht: Raum-Umgebung + Führungslicht oben links für Glanzkanten
  scene.add(new THREE.AmbientLight(0xffffff, 0.35))
  const key = new THREE.DirectionalLight(0xffffff, 1.6)
  key.position.set(-2.5, 3, 4)
  scene.add(key)

  // Zunge: gedämpfte Feder
  let angle = 0,
    vel = 0,
    raf = 0,
    last = 0
  const step = (t: number) => {
    const dt = Math.min(0.05, (t - (last || t)) / 1000)
    last = t
    vel += (-angle * 260 - vel * 14) * dt
    angle += vel * dt
    tongue.rotation.z = angle
    renderer.render(scene, camera)
    if (Math.abs(angle) > 0.002 || Math.abs(vel) > 0.01) raf = requestAnimationFrame(step)
    else {
      angle = vel = 0
      tongue.rotation.z = 0
      raf = 0
      last = 0
    }
  }

  // Ändert sich die Größe der Leinwand, muss die Textur neu angelegt werden (sonst bleibt sie weiß)
  let texW = face.width,
    texH = face.height
  const api: Wheel3D = {
    render(rot) {
      // 2D-Leinwand: y nach unten, Winkel im Uhrzeigersinn → in 3D gespiegelt
      pegs.rotation.z = -rot
      if (face.width !== texW || face.height !== texH) {
        texW = face.width
        texH = face.height
        tex.dispose()
      }
      tex.needsUpdate = true
      if (!raf) renderer.render(scene, camera)
    },
    flick(strength) {
      vel -= 6 + 10 * strength
      if (!raf) raf = requestAnimationFrame(step)
    },
    setAccent(css) {
      try {
        rimMat.color.set(new THREE.Color(css).lerp(new THREE.Color(0xffffff), 0.35))
      } catch {
        // Farbe nicht lesbar: Rand bleibt hell
      }
    },
    resize() {
      const w = host.clientWidth || 400
      renderer.setSize(w, w, false)
      camera.aspect = 1
      camera.updateProjectionMatrix()
      renderer.render(scene, camera)
    },
    dispose() {
      cancelAnimationFrame(raf)
      tex.dispose()
      env.dispose()
      pmrem.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
  api.resize()
  return api
}
