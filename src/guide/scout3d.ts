/**
 * Scout, Surface's guide: a small crawler robot with one big magnifying-glass eye, a radar antenna
 * and tank treads, built in code from three.js primitives. No model files, nothing to license.
 *
 * Loaded lazily by Guide.tsx. It looks toward the pointer, idles on its treads and blinks its antenna;
 * poke() makes it zoom its lens in, spin the radar and flash. With reduced motion it holds still
 * and only redraws when something changes.
 */
import {
  AmbientLight,
  BoxGeometry,
  CapsuleGeometry,
  CircleGeometry,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  TorusGeometry,
  WebGLRenderer,
} from 'three'

type Options = {
  canvas: HTMLCanvasElement
  /** element the gaze is measured from */
  anchor: HTMLElement
  reducedMotion: boolean
  /** 0..1, how much Scout is "talking" right now (read each frame) */
  mouth: () => number
}

export type Scout = { poke: () => void; dispose: () => void }

const mat = (color: string, roughness = 0.6, metalness = 0, emissive = '#000000') =>
  new MeshStandardMaterial({ color, roughness, metalness, emissive })
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

export function startScout({ canvas, anchor, reducedMotion, mouth }: Options): Scout {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' })
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
  const scene = new Scene()
  const camera = new PerspectiveCamera(30, 1, 0.1, 50)
  camera.position.set(0, 0.4, 6.4)
  camera.lookAt(0, 0.2, 0)

  scene.add(new HemisphereLight('#eefcff', '#30343a', 1.5))
  scene.add(new AmbientLight('#ffffff', 0.3))
  const key = new DirectionalLight('#ffffff', 2.2)
  key.position.set(2.5, 3.5, 4)
  scene.add(key)

  const shell = mat('#eef1ee', 0.35)
  const teal = mat('#0e6e66', 0.45)
  const dark = mat('#1d2226', 0.7)
  const brass = mat('#d8a845', 0.3, 1)
  const glass = new MeshStandardMaterial({ color: '#bfe9e4', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.35 })
  const iris = mat('#0e6e66', 0.3, 0, '#0b4f49')
  const pupilMat = mat('#0b0d10', 0.4)
  const lamp = mat('#ff5a4a', 0.3, 0, '#ff2d1a')
  const mats = [shell, teal, dark, brass, glass, iris, pupilMat, lamp]

  const scout = new Group()
  scene.add(scout)

  /* ---- treads ---- */
  const treads: Group[] = []
  for (const s of [-1, 1]) {
    const tread = new Group()
    tread.position.set(s * 0.62, -0.95, 0)
    const band = new Mesh(new CapsuleGeometry(0.22, 0.55, 6, 16), dark)
    band.rotation.x = Math.PI / 2
    tread.add(band)
    for (const z of [-0.28, 0, 0.28]) {
      const wheel = new Mesh(new CylinderGeometry(0.15, 0.15, 0.26, 16), mat('#6b7378', 0.5, 0.4))
      wheel.rotation.z = Math.PI / 2
      wheel.position.z = z
      tread.add(wheel)
    }
    scout.add(tread)
    treads.push(tread)
  }

  /* ---- body: a rounded capsule with a teal band ---- */
  const body = new Group()
  scout.add(body)
  const hull = new Mesh(new SphereGeometry(0.85, 32, 24), shell)
  hull.scale.set(1, 0.85, 0.9)
  body.add(hull)
  const band = new Mesh(new TorusGeometry(0.86, 0.06, 10, 48), teal)
  band.rotation.x = Math.PI / 2
  band.scale.set(1, 0.9, 1)
  band.position.y = -0.15
  body.add(band)

  /* ---- the eye: a magnifying glass set into the face ---- */
  const eye = new Group()
  eye.position.set(0, 0.08, 0.72)
  body.add(eye)
  const rim = new Mesh(new TorusGeometry(0.36, 0.07, 14, 48), brass)
  const irisDisc = new Mesh(new CircleGeometry(0.22, 32), iris)
  irisDisc.position.z = -0.02
  const pupil = new Mesh(new CircleGeometry(0.1, 24), pupilMat)
  pupil.position.z = -0.01
  const shine = new Mesh(new CircleGeometry(0.04, 12), mat('#ffffff', 0.2, 0, '#ffffff'))
  shine.position.set(0.07, 0.08, 0)
  const lens = new Mesh(new SphereGeometry(0.33, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), glass)
  lens.rotation.x = Math.PI / 2
  lens.scale.y = 0.35
  // the handle sticks out at an angle, like a real magnifying glass
  const handle = new Mesh(new CylinderGeometry(0.05, 0.06, 0.42, 12), dark)
  handle.position.set(0.38, -0.38, -0.05)
  handle.rotation.z = Math.PI / 4
  eye.add(rim, irisDisc, pupil, shine, lens, handle)
  // the eyelid: a shell-coloured disc that drops over the lens to blink
  const lid = new Mesh(new CircleGeometry(0.31, 32), shell)
  lid.position.z = 0.06
  lid.scale.y = 0.001
  eye.add(lid)

  // a speaker grille for a mouth, lit while talking
  const grille: Mesh[] = []
  for (let i = 0; i < 3; i++) {
    const slot = new Mesh(new BoxGeometry(0.2, 0.025, 0.03), dark)
    slot.position.set(0, -0.42 - i * 0.055, 0.66 - i * 0.03)
    body.add(slot)
    grille.push(slot)
  }

  /* ---- antenna with a radar dish and a blinking lamp ---- */
  const antenna = new Group()
  antenna.position.set(-0.3, 0.62, 0)
  body.add(antenna)
  const mast = new Mesh(new CylinderGeometry(0.03, 0.03, 0.5, 8), dark)
  mast.position.y = 0.25
  const dish = new Mesh(new SphereGeometry(0.18, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2.4), teal)
  dish.position.y = 0.52
  dish.rotation.x = Math.PI / 2.2
  const bulb = new Mesh(new SphereGeometry(0.06, 12, 10), lamp)
  bulb.position.y = 0.66
  antenna.add(mast, dish, bulb)

  // a little arm on the right that taps the lens when poked
  const arm = new Group()
  arm.position.set(0.82, -0.05, 0.1)
  const limb = new Mesh(new CylinderGeometry(0.045, 0.045, 0.45, 10), teal)
  limb.position.y = -0.22
  const hand = new Mesh(new SphereGeometry(0.075, 12, 10), dark)
  hand.position.y = -0.46
  arm.add(limb, hand)
  arm.rotation.z = 0.35
  body.add(arm)

  scout.position.y = 0.1

  /* ---- pointer gaze ---- */
  let gx = 0
  let gy = 0
  let tx = 0
  let ty = 0
  const onPointer = (e: PointerEvent) => {
    const r = anchor.getBoundingClientRect()
    tx = clamp((e.clientX - (r.left + r.width / 2)) / 500, -1, 1)
    ty = clamp((e.clientY - (r.top + r.height / 2)) / 400, -1, 1)
    if (reducedMotion) draw(performance.now())
  }
  window.addEventListener('pointermove', onPointer, { passive: true })

  /* ---- size ---- */
  const resize = () => {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(() => {
    resize()
    draw(performance.now())
  })
  ro.observe(canvas)
  resize()

  /* ---- animation ---- */
  let pokeAt = -1e9
  let nextBlink = 1800
  const POKE_MS = 1300

  function draw(now: number) {
    const k = reducedMotion ? 1 : 0.12
    gx += (tx - gx) * k
    gy += (ty - gy) * k
    body.rotation.y = gx * 0.5
    body.rotation.x = gy * 0.18
    pupil.position.set(gx * 0.07, -gy * 0.06, -0.01)

    const t = now / 1000
    const p = reducedMotion ? 0 : clamp((now - pokeAt) / POKE_MS, 0, 1)
    const active = p > 0 && p < 1
    const pulse = active ? Math.sin(p * Math.PI) : 0

    // idle: a gentle rock on the treads; poke: a little hop forward
    scout.position.y = 0.1 + (reducedMotion ? 0 : Math.sin(t * 2.2) * 0.025) + pulse * 0.18
    scout.rotation.z = reducedMotion ? 0 : Math.sin(t * 1.1) * 0.025
    for (const tr of treads) tr.children.slice(1).forEach((w) => (w.rotation.x = reducedMotion ? 0 : t * 3))

    // the lens zooms in when poked
    eye.scale.setScalar(1 + pulse * 0.28)
    irisDisc.scale.setScalar(1 - pulse * 0.25)

    // blink: the lid drops for 120 ms every few seconds
    let shut = 0.001
    if (!reducedMotion) {
      if (now > nextBlink + 120) nextBlink = now + 2800 + Math.random() * 3000
      if (now > nextBlink) shut = 1
    }
    lid.scale.y = shut

    // radar spins slowly, fast when poked; the lamp blinks
    antenna.rotation.y = reducedMotion ? 0 : t * 0.8 + p * Math.PI * 4
    const on = reducedMotion || active || Math.sin(t * 4) > 0.6
    lamp.emissiveIntensity = on ? 1.4 : 0.15

    // the arm taps the lens when poked
    arm.rotation.z = 0.35 + (active ? Math.sin(p * Math.PI * 3) * 0.9 + 0.6 : 0)

    // talking: the grille slots light up and open
    const m = mouth()
    for (const [i, s] of grille.entries()) s.scale.set(1 + m * 0.4 * (i % 2 ? -0.5 : 1), 1 + m * 2.5, 1)
    teal.emissive.set(m > 0 ? '#0b4f49' : '#000000')

    renderer.render(scene, camera)
  }

  let raf = 0
  let visible = true
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop)
    if (visible) draw(now)
  }
  const onVis = () => (visible = document.visibilityState === 'visible')
  document.addEventListener('visibilitychange', onVis)
  if (reducedMotion) draw(performance.now())
  else raf = requestAnimationFrame(loop)

  // while talking under reduced motion, redraw a few times a second
  let talkTimer = 0
  if (reducedMotion) talkTimer = window.setInterval(() => mouth() > 0 && draw(performance.now()), 120)

  return {
    poke() {
      pokeAt = performance.now()
      if (reducedMotion) draw(pokeAt)
    },
    dispose() {
      cancelAnimationFrame(raf)
      clearInterval(talkTimer)
      ro.disconnect()
      window.removeEventListener('pointermove', onPointer)
      document.removeEventListener('visibilitychange', onVis)
      scene.traverse((o) => {
        if (o instanceof Mesh) {
          o.geometry.dispose()
          if (!mats.includes(o.material as MeshStandardMaterial)) (o.material as MeshStandardMaterial).dispose()
        }
      })
      for (const m of mats) m.dispose()
      renderer.dispose()
    },
  }
}
