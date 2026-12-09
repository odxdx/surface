/**
 * 3D Omar, a game-style character built from code with three.js. It runs in the visitor's browser,
 * so it needs no server-side rendering and no pre-rendered frames.
 *
 * He looks at the pointer (head and eyes), breathes, blinks, talks (mouth from mouthFor), waves,
 * hops when he changes clothes, and wears any Look from wardrobe.ts as real 3D clothes and props.
 */
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { fabric, isScanning, type Look } from './wardrobe'

type V3 = [number, number, number]
const TAU = Math.PI * 2
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))

/* ------------------------------------------------------------------ materials */

const SKIN = '#a96a4a'
const HAIR = '#1c130e'

const skinMat = () => new THREE.MeshPhysicalMaterial({ color: SKIN, roughness: 0.55, sheen: 0.4, sheenColor: new THREE.Color('#ff9f80'), sheenRoughness: 0.7 })
const flat = (color: string, roughness = 0.6, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness })
const metal = (color: string, roughness = 0.25) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 1 })
const glow = (color: string) => new THREE.MeshBasicMaterial({ color })

let weaveNormal: THREE.CanvasTexture | null = null
/** A fine cloth-weave normal map, shared by every fabric. */
function weave() {
  if (weaveNormal) return weaveNormal
  const s = 128
  const c = document.createElement('canvas')
  c.width = c.height = s
  const x = c.getContext('2d')!
  const d = x.createImageData(s, s)
  for (let j = 0; j < s; j++)
    for (let i = 0; i < s; i++) {
      // a twill: diagonal ridges, plus fibre noise
      const r = Math.sin((i + j) * 0.8) * 0.5 + (Math.random() - 0.5) * 0.35
      const k = (j * s + i) * 4
      d.data[k] = 128 + r * 60
      d.data[k + 1] = 128 + Math.cos((i - j) * 0.8) * 30
      d.data[k + 2] = 255
      d.data[k + 3] = 255
    }
  x.putImageData(d, 0, 0)
  weaveNormal = new THREE.CanvasTexture(c)
  weaveNormal.wrapS = weaveNormal.wrapT = THREE.RepeatWrapping
  weaveNormal.repeat.set(8, 8)
  return weaveNormal
}

const fabricMaps = new Map<string, THREE.CanvasTexture>()
/** A fabric from wardrobe.ts as a cloth material: the same patterns as the closet's swatches. */
function cloth(id: string, repeat: [number, number] = [2, 2]) {
  const fab = fabric(id)
  const mat = new THREE.MeshPhysicalMaterial({
    roughness: 0.88,
    sheen: 0.6,
    sheenRoughness: 0.8,
    sheenColor: new THREE.Color('#ffffff').multiplyScalar(0.12),
    normalMap: weave(),
    normalScale: new THREE.Vector2(0.35, 0.35),
    side: THREE.DoubleSide,
  })
  if (fab.pattern) {
    let map = fabricMaps.get(id)
    if (!map) {
      const s = 256
      const c = document.createElement('canvas')
      c.width = c.height = s
      const x = c.getContext('2d')!
      const d = x.createImageData(s, s)
      for (let j = 0; j < s; j++)
        for (let i = 0; i < s; i++) {
          const col = fab.pattern(200 + i * 2.6, 900 + j * 2.6)
          const k = (j * s + i) * 4
          d.data[k] = col[0]
          d.data[k + 1] = col[1]
          d.data[k + 2] = col[2]
          d.data[k + 3] = 255
        }
      x.putImageData(d, 0, 0)
      map = new THREE.CanvasTexture(c)
      map.colorSpace = THREE.SRGBColorSpace
      map.wrapS = map.wrapT = THREE.MirroredRepeatWrapping
      map.anisotropy = 4
      fabricMaps.set(id, map)
    }
    const m = map.clone()
    m.repeat.set(repeat[0], repeat[1])
    m.needsUpdate = true
    mat.map = m
  } else {
    mat.color = new THREE.Color(`rgb(${fab.color!.join(',')})`)
    mat.sheenColor = mat.color.clone().lerp(new THREE.Color('#ffffff'), 0.25).multiplyScalar(0.5)
  }
  return mat
}

/* ------------------------------------------------------------------ shapes */

const mesh = (g: THREE.BufferGeometry, m: THREE.Material, p: V3 = [0, 0, 0], s: V3 = [1, 1, 1], r: V3 = [0, 0, 0]) => {
  const o = new THREE.Mesh(g, m)
  o.position.set(...p)
  o.scale.set(...s)
  o.rotation.set(...r)
  return o
}
const sphere = (r: number, w = 32, h = 24) => new THREE.SphereGeometry(r, w, h)

/** The head's shape: a sphere, a little tall, with the jaw tapering to the chin. */
const HEAD_R = 0.6
function shapeHead(g: THREE.BufferGeometry, grow = 1) {
  const p = g.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i)
    let y = p.getY(i)
    let z = p.getZ(i)
    y *= 1.07
    if (y < 0) {
      const t = clamp(-y / (HEAD_R * grow))
      x *= 1 - 0.24 * Math.pow(t, 1.4)
      z *= 1 - 0.1 * t
      if (z > 0) z += 0.05 * t * grow
    }
    // a slightly flatter face and fuller back of the head
    if (z > 0) z *= 0.94
    else z *= 1.04
    p.setXYZ(i, x, y, z)
  }
  g.computeVertexNormals()
  return g
}

/**
 * A garment made by sweeping a cross-section up the body: radius rx (side) and rz (front) at each
 * height, with an optional opening at the front (an open jacket).
 */
function torsoGeometry(
  y0: number,
  y1: number,
  rx: (v: number) => number,
  rz: (v: number) => number,
  gap: (v: number) => number = () => 0,
  rows = 40,
  cols = 64,
) {
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  for (let j = 0; j <= rows; j++) {
    const v = j / rows
    const g = gap(v)
    for (let i = 0; i <= cols; i++) {
      const a = g + (i / cols) * (TAU - 2 * g)
      pos.push(Math.sin(a) * rx(v), y0 + (y1 - y0) * v, Math.cos(a) * rz(v))
      uv.push(i / cols, v)
    }
  }
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i
      const b = a + cols + 1
      idx.push(a, b, a + 1, b, b + 1, a + 1)
    }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}

/* the body's cross-section, shared by the t-shirt and the jacket */
const BODY_Y0 = 0.82
const BODY_Y1 = 1.66
const chestX = (v: number) => {
  // hips, chest, then the shoulders rolling in to the neck
  const base = 0.4 + 0.08 * Math.sin(Math.min(v, 0.85) * Math.PI * 0.6)
  if (v < 0.86) return base
  const t = (v - 0.86) / 0.14
  return base * Math.sqrt(Math.max(0, 1 - t * t)) * 0.75 + 0.17 * t
}
const chestZ = (v: number) => {
  const base = 0.27 + 0.03 * Math.sin(v * Math.PI)
  if (v < 0.86) return base
  const t = (v - 0.86) / 0.14
  return base * Math.sqrt(Math.max(0, 1 - t * t)) * 0.8 + 0.15 * t
}

/** Extrudes a 2D outline into a thin solid, centred. */
const extrude = (shape: THREE.Shape, depth: number, bevel = 0.01) => {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 24 })
  g.center()
  return g
}

/** Keeps only the triangles of a sphere whose directions pass `keep`: a hairline, say. */
function cropSphere(g: THREE.BufferGeometry, keep: (d: THREE.Vector3) => boolean) {
  const src = g.toNonIndexed()
  const p = src.attributes.position as THREE.BufferAttribute
  const out: number[] = []
  const d = new THREE.Vector3()
  for (let i = 0; i < p.count; i += 3) {
    let ok = true
    for (let k = 0; k < 3 && ok; k++) ok = keep(d.set(p.getX(i + k), p.getY(i + k), p.getZ(i + k)).normalize())
    if (ok) for (let k = 0; k < 3; k++) out.push(p.getX(i + k), p.getY(i + k), p.getZ(i + k))
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(out, 3))
  return geo
}
/** Inside his hairline: high at the forehead, down by the ears, low at the back. */
const inHair = (d: THREE.Vector3, drop = 0) => d.y > 0.52 * Math.max(0, d.z) + 0.3 * Math.min(0, d.z) + 0.05 - drop

/* ------------------------------------------------------------------ the character */

type Parts = {
  root: THREE.Group
  body: THREE.Group
  head: THREE.Group
  eyes: THREE.Group[]
  irises: THREE.Group[]
  lids: THREE.Mesh[]
  brows: THREE.Mesh[]
  mouthHole: THREE.Mesh
  lipTop: THREE.Mesh
  lipBot: THREE.Mesh
  teeth: THREE.Mesh
  nose: THREE.Mesh
  armR: THREE.Group
  foreR: THREE.Group
  armL: THREE.Group
  tee: THREE.Mesh
  jacket: THREE.Group
  sleeves: THREE.Mesh[]
  props: THREE.Group
  headProps: THREE.Group
  scan: { ring: THREE.Mesh; eye: THREE.Mesh; spin: THREE.Mesh } | null
}

function buildCharacter(): Parts {
  const root = new THREE.Group()
  const body = new THREE.Group()
  root.add(body)
  const skin = skinMat()

  /* legs and shoes */
  const pants = flat('#23262d', 0.85)
  const shoe = flat('#f2f2ee', 0.5)
  const sole = flat('#c9c5bd', 0.7)
  for (const s of [-1, 1]) {
    body.add(mesh(new THREE.CapsuleGeometry(0.16, 0.62, 8, 20), pants, [s * 0.18, 0.5, 0]))
    body.add(mesh(sphere(0.2), shoe, [s * 0.19, 0.1, 0.07], [0.85, 0.5, 1.35]))
    body.add(mesh(new THREE.CylinderGeometry(0.17, 0.18, 0.05, 24), sole, [s * 0.19, 0.03, 0.07], [1, 1, 1.55]))
  }

  /* t-shirt */
  const tee = mesh(torsoGeometry(BODY_Y0, BODY_Y1, chestX, chestZ), cloth('white'))
  body.add(tee)
  // the tee's collar
  body.add(mesh(new THREE.TorusGeometry(0.17, 0.022, 10, 40), cloth('white'), [0, BODY_Y1 - 0.01, 0.0], [1, 0.85, 1], [Math.PI / 2 - 0.25, 0, 0]))

  /* the jacket: open at the front, with lapels and a collar */
  const jacket = new THREE.Group()
  body.add(jacket)
  const sleeves: THREE.Mesh[] = []

  /* neck and head */
  body.add(mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.38, 24), skin, [0, BODY_Y1 + 0.1, 0.01]))
  const head = new THREE.Group()
  head.position.set(0, 2.2, 0.02)
  body.add(head)
  head.add(mesh(shapeHead(sphere(HEAD_R, 64, 48)), skin))
  // ears
  for (const s of [-1, 1]) {
    head.add(mesh(sphere(0.1), skin, [s * 0.56, -0.02, -0.04], [0.55, 1.35, 0.9]))
    head.add(mesh(sphere(0.06), flat('#a86b4c', 0.7), [s * 0.6, -0.02, -0.02], [0.35, 1.1, 0.7]))
  }
  // nose
  const nose = mesh(sphere(0.075), skin, [0, -0.11, 0.585], [1, 1.05, 1.1])
  head.add(nose)
  head.add(mesh(sphere(0.05), skin, [0, -0.02, 0.57], [0.6, 1.6, 0.8]))

  /* eyes: white, brown iris, pupil, a highlight, and an upper lid that blinks */
  const eyes: THREE.Group[] = []
  const irises: THREE.Group[] = []
  const lids: THREE.Mesh[] = []
  const brows: THREE.Mesh[] = []
  for (const s of [-1, 1]) {
    const eye = new THREE.Group()
    eye.position.set(s * 0.215, 0.03, 0.49)
    eye.scale.set(1, 1, 0.6)
    head.add(eye)
    eye.add(mesh(sphere(0.115), flat('#f7f3ee', 0.3)))
    const iris = new THREE.Group()
    eye.add(iris)
    iris.add(mesh(sphere(0.072), flat('#4a2812', 0.3), [0, 0, 0.088], [1, 1, 0.45]))
    iris.add(mesh(sphere(0.038), flat('#0d0704', 0.2), [0, 0, 0.112], [1, 1, 0.4]))
    iris.add(mesh(sphere(0.018), glow('#ffffff'), [0.026, 0.03, 0.128]))
    irises.push(iris)
    const lid = mesh(new THREE.SphereGeometry(0.124, 32, 16, 0, TAU, 0, Math.PI / 2), skin)
    eye.add(lid)
    lids.push(lid)
    // the lower lid line
    eye.add(mesh(new THREE.TorusGeometry(0.115, 0.009, 8, 32, Math.PI * 0.8), flat('#a8705a', 0.7), [0, -0.005, 0.02], [1, 1, 1], [0.15, 0, Math.PI * 1.1]))
    eyes.push(eye)
    // thick straight brows
    const brow = mesh(new THREE.CapsuleGeometry(0.036, 0.2, 6, 12), flat('#150d08', 0.8), [s * 0.215, 0.205, 0.53], [1, 1, 0.6], [0, s * 0.18, Math.PI / 2 - s * 0.09])
    head.add(brow)
    brows.push(brow)
  }

  /* mouth: lips, and a dark inside with teeth that shows as it opens */
  const mouthHole = mesh(sphere(0.1), flat('#3a1512', 0.9), [0, -0.3, 0.5], [1, 0.06, 0.4])
  head.add(mouthHole)
  const teeth = mesh(sphere(0.08), flat('#efe9df', 0.3), [0, -0.27, 0.51], [1, 0.25, 0.35])
  teeth.visible = false
  head.add(teeth)
  const lipMat = flat('#a0574a', 0.45)
  const lipTop = mesh(new THREE.CapsuleGeometry(0.02, 0.13, 6, 12), lipMat, [0, -0.287, 0.535], [1, 1, 0.7], [0, 0, Math.PI / 2])
  const lipBot = mesh(new THREE.CapsuleGeometry(0.026, 0.1, 6, 12), lipMat, [0, -0.315, 0.528], [1, 1, 0.75], [0, 0, Math.PI / 2])
  head.add(lipTop, lipBot)

  /* hair: a dark cap with a fade at the sides, and curls on top */
  const hairMat = flat(HAIR, 0.75)
  const cap = shapeHead(cropSphere(new THREE.SphereGeometry(HEAD_R * 1.03, 160, 120), (d) => inHair(d)), 1.03)
  head.add(mesh(cap, hairMat))
  // the fade: short hair a little further down the sides and back
  const fade = shapeHead(cropSphere(new THREE.SphereGeometry(HEAD_R * 1.012, 160, 120), (d) => inHair(d, 0.28) && d.z < 0.55), 1.012)
  head.add(mesh(fade, new THREE.MeshStandardMaterial({ color: '#2a1d16', roughness: 0.95, transparent: true, opacity: 0.7 })))
  const curls = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.058, 1), hairMat, 1100)
  const m4 = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const col = new THREE.Color()
  let n = 0
  const rnd = (() => {
    let s = 7
    return () => ((s = (s * 16807) % 2147483647) / 2147483647)
  })()
  for (let i = 0; i < 3200 && n < 1100; i++) {
    // points on the upper head, denser and fuller on top
    const yy = 1 - (i / 3200) * 1.5
    const r = Math.sqrt(Math.max(0, 1 - yy * yy))
    const a = i * 2.39996
    const p = new THREE.Vector3(Math.cos(a) * r, yy, Math.sin(a) * r)
    // hairline: high at the front, lower at the back
    if (!inHair(p, -0.06)) continue
    // fuller on top, shorter toward the sides
    const len = 1.02 + 0.035 * rnd() + 0.035 * clamp((p.y - 0.4) / 0.5)
    p.multiplyScalar(HEAD_R * len)
    p.y = p.y * 1.07 + 0.03
    p.z = p.z > 0 ? p.z * 0.94 : p.z * 1.04
    const sc = 0.75 + rnd() * 0.6
    q.setFromEuler(new THREE.Euler(rnd() * 3, rnd() * 3, rnd() * 3))
    m4.compose(p, q, new THREE.Vector3(sc, sc * 0.85, sc))
    curls.setMatrixAt(n, m4)
    curls.setColorAt(n, col.set(HAIR).offsetHSL(0, 0, (rnd() - 0.5) * 0.06))
    n++
  }
  curls.count = n
  curls.name = 'curls'
  head.add(curls)

  /* arms: shoulder, elbow and hand, so he can wave */
  const arm = (s: number) => {
    const shoulder = new THREE.Group()
    shoulder.position.set(s * 0.47, 1.52, 0)
    shoulder.rotation.z = s * 0.14
    body.add(shoulder)
    const up = mesh(new THREE.CapsuleGeometry(0.135, 0.36, 8, 20), skin, [0, -0.25, 0])
    shoulder.add(up)
    sleeves.push(up)
    const fore = new THREE.Group()
    fore.position.set(0, -0.48, 0)
    fore.rotation.x = 0.12
    shoulder.add(fore)
    const low = mesh(new THREE.CapsuleGeometry(0.12, 0.3, 8, 20), skin, [0, -0.2, 0])
    fore.add(low)
    sleeves.push(low)
    fore.add(mesh(sphere(0.11), skin, [0, -0.45, 0.01], [0.85, 1.05, 0.7]))
    return { shoulder, fore }
  }
  const L = arm(-1)
  const R = arm(1)

  const props = new THREE.Group()
  body.add(props)
  const headProps = new THREE.Group()
  head.add(headProps)

  return {
    root,
    body,
    head,
    eyes,
    irises,
    lids,
    brows,
    mouthHole,
    lipTop,
    lipBot,
    teeth,
    nose,
    armR: R.shoulder,
    foreR: R.fore,
    armL: L.shoulder,
    tee,
    jacket,
    sleeves,
    props,
    headProps,
    scan: null,
  }
}

/** The jacket in a fabric: open front, lapels, a collar, and sleeves in the same cloth. */
function dressJacket(p: Parts, id: string, teeId: string) {
  p.jacket.clear()
  const mat = cloth(id, [3, 2])
  const lining = flat('#1a1a1f', 0.8)
  // the jacket opens wider toward the collar, a V showing the t-shirt
  const gap = (v: number) => 0.32 + 0.5 * Math.pow(clamp((v - 0.2) / 0.75), 1.6)
  const jx = (v: number) => chestX(v) * 1.06 + 0.012
  const jz = (v: number) => chestZ(v) * 1.1 + 0.012
  const shell = mesh(torsoGeometry(0.66, BODY_Y1 - 0.02, (v) => jx(Math.max(0, v * 1.18 - 0.18)), (v) => jz(Math.max(0, v * 1.18 - 0.18)), (v) => gap(Math.max(0, v * 1.18 - 0.18))), mat)
  p.jacket.add(shell)
  const inside = shell.clone()
  inside.material = lining
  inside.scale.set(0.985, 1, 0.98)
  p.jacket.add(inside)
  // lapels: flaps folded back along the opening
  for (const s of [-1, 1]) {
    const shape = new THREE.Shape()
    shape.moveTo(0, 0)
    shape.lineTo(0.03, 0.55)
    shape.lineTo(0.17, 0.48)
    shape.lineTo(0.12, 0.42)
    shape.lineTo(0.13, 0.36)
    shape.closePath()
    const lap = mesh(extrude(shape, 0.012, 0.006), mat)
    lap.position.set(s * 0.17, 1.27, 0.315)
    lap.rotation.set(-0.32, s * 0.5, s * -0.1)
    lap.scale.set(-s, 1, 1)
    p.jacket.add(lap)
  }
  // collar behind the neck
  p.jacket.add(mesh(new THREE.TorusGeometry(0.2, 0.045, 10, 30, Math.PI * 1.25), mat, [0, BODY_Y1 - 0.02, -0.02], [1.05, 1, 0.9], [Math.PI / 2 + 0.3, 0, Math.PI * 0.125 + Math.PI]))
  // buttons
  for (const y of [0.95, 1.1]) p.jacket.add(mesh(sphere(0.025), flat('#111', 0.3), [0.215, y, 0.31]))
  for (const sl of p.sleeves) sl.material = mat
  p.tee.material = cloth(teeId, [2, 2])
}

/* ------------------------------------------------------------------ props */

function gold() {
  return metal('#d8ac3c', 0.22)
}

function buildHat(id: string): THREE.Object3D | null {
  const g = new THREE.Group()
  if (id === 'cap') {
    const red = flat('#c8202c', 0.7)
    const dome = new THREE.SphereGeometry(0.665, 48, 24, 0, TAU, 0, 1.3)
    g.add(mesh(dome, red, [0, 0.08, -0.02], [1, 1.05, 1], [-0.22, 0, 0]))
    const brim = new THREE.Shape()
    brim.absellipse(0, 0, 0.42, 0.34, Math.PI, TAU, false, 0)
    g.add(mesh(extrude(brim, 0.025, 0.01), red, [0, 0.33, 0.56], [1, 1, 1], [-Math.PI / 2 + 0.5, 0, 0]))
    g.add(mesh(sphere(0.04), red, [0, 0.74, -0.06]))
    const badge = document.createElement('canvas')
    badge.width = badge.height = 128
    const c = badge.getContext('2d')!
    c.fillStyle = '#fff'
    c.beginPath()
    c.arc(64, 64, 60, 0, TAU)
    c.fill()
    c.fillStyle = '#c8202c'
    c.font = 'bold 62px system-ui, sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText('OW', 64, 68)
    const tex = new THREE.CanvasTexture(badge)
    tex.colorSpace = THREE.SRGBColorSpace
    g.add(mesh(new THREE.CircleGeometry(0.11, 32), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.6 }), [0, 0.52, 0.53], [1, 1, 1], [-0.55, 0, 0]))
  } else if (id === 'beanie') {
    const knit = new THREE.MeshStandardMaterial({ color: '#e0a92c', roughness: 0.95, normalMap: weave(), normalScale: new THREE.Vector2(1.2, 1.2) })
    g.add(mesh(new THREE.SphereGeometry(0.675, 48, 24, 0, TAU, 0, 1.3), knit, [0, 0.1, -0.03], [1, 1.12, 1], [-0.25, 0, 0]))
    g.add(mesh(new THREE.CylinderGeometry(0.67, 0.665, 0.17, 48, 1, true), knit, [0, 0.26, 0.06], [1, 1, 1], [-0.25, 0, 0]))
    g.add(mesh(new THREE.IcosahedronGeometry(0.15, 2), flat('#fff1cf', 1), [0, 0.86, -0.15]))
  } else if (id === 'tophat') {
    const black = flat('#15151a', 0.45)
    g.position.set(0.04, 0.5, -0.02)
    g.rotation.set(-0.15, 0, -0.1)
    g.add(mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.035, 48), black))
    g.add(mesh(new THREE.CylinderGeometry(0.43, 0.41, 0.72, 48), black, [0, 0.37, 0]))
    g.add(mesh(new THREE.CylinderGeometry(0.418, 0.414, 0.12, 48), flat('#a8142a', 0.5), [0, 0.09, 0]))
    return g
  } else if (id === 'cowboy') {
    const leather = flat('#8a5426', 0.75)
    g.position.set(0, 0.42, -0.02)
    g.rotation.set(-0.18, 0, 0)
    const pts = [new THREE.Vector2(0.001, 0), new THREE.Vector2(0.62, 0), new THREE.Vector2(0.82, 0.03), new THREE.Vector2(0.95, 0.12), new THREE.Vector2(0.97, 0.15)]
    const brim = mesh(new THREE.LatheGeometry(pts, 48), leather, [0, 0, 0], [1, 1, 0.85])
    ;(brim.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide
    g.add(brim)
    const crown = new THREE.SphereGeometry(0.48, 40, 24)
    const pp = crown.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < pp.count; i++) {
      const y = pp.getY(i)
      // a tall crown with a pinched dent on top
      const dent = y > 0.3 ? (y - 0.3) * 0.9 * (1 - Math.abs(pp.getX(i)) * 1.4) : 0
      pp.setY(i, Math.max(0, y) * 1.1 - dent)
    }
    crown.computeVertexNormals()
    g.add(mesh(crown, leather, [0, 0.02, 0]))
    g.add(mesh(new THREE.CylinderGeometry(0.47, 0.475, 0.08, 40, 1, true), flat('#3a2210', 0.6), [0, 0.07, 0]))
    return g
  } else if (id === 'crown') {
    const au = gold()
    g.position.set(0.05, 0.58, -0.04)
    g.rotation.set(-0.12, 0, -0.14)
    const band = new THREE.CylinderGeometry(0.46, 0.44, 0.2, 48, 1, true)
    g.add(mesh(band, au))
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU
      const x = Math.sin(a) * 0.45
      const z = Math.cos(a) * 0.45
      g.add(mesh(new THREE.ConeGeometry(0.11, 0.3, 4), au, [x, 0.24, z]))
      g.add(mesh(sphere(0.045), au, [x, 0.41, z]))
      g.add(mesh(sphere(0.045), flat(['#d81b3a', '#1f6fe0', '#1eaa5a'][i % 3], 0.15), [Math.sin(a + 0.52) * 0.465, 0, Math.cos(a + 0.52) * 0.465]))
    }
    ;(g.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>).material.side = THREE.DoubleSide
    return g
  } else if (id === 'party') {
    const c = document.createElement('canvas')
    c.width = 64
    c.height = 256
    const x = c.getContext('2d')!
    const cols = ['#2bb3ff', '#ff4fa3', '#ffd23f', '#38d39f']
    for (let i = 0; i < 12; i++) {
      x.fillStyle = cols[i % 4]
      x.fillRect(0, i * 22, 64, 22)
    }
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    g.position.set(0.18, 0.75, -0.02)
    g.rotation.set(0, 0, -0.35)
    g.add(mesh(new THREE.ConeGeometry(0.3, 0.8, 40), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 })))
    g.add(mesh(new THREE.IcosahedronGeometry(0.09, 2), flat('#ffffff', 1), [0, 0.43, 0]))
    return g
  } else return null
  return g
}

function buildEyewear(id: string): THREE.Object3D | null {
  const g = new THREE.Group()
  g.position.set(0, 0.03, 0.6)
  const lens = new THREE.MeshPhysicalMaterial({ color: '#dfeaff', roughness: 0.05, transmission: 0.9, thickness: 0.02, transparent: true, opacity: 0.35 })
  const temples = (m: THREE.Material, r = 0.012) => {
    for (const s of [-1, 1]) {
      const t = mesh(new THREE.CylinderGeometry(r, r, 0.5, 8), m, [s * 0.4, 0.03, -0.27], [1, 1, 1], [Math.PI / 2, s * 0.32, 0])
      g.add(t)
    }
  }
  if (id === 'round' || id === 'librarian') {
    const frame =
      id === 'round'
        ? gold()
        : (() => {
            const c = document.createElement('canvas')
            c.width = c.height = 64
            const x = c.getContext('2d')!
            for (let i = 0; i < 90; i++) {
              x.fillStyle = ['#3a1d0b', '#8a4a1c', '#2a1407', '#a35d25'][i % 4]
              x.beginPath()
              x.arc(Math.random() * 64, Math.random() * 64, 3 + Math.random() * 7, 0, TAU)
              x.fill()
            }
            const t = new THREE.CanvasTexture(c)
            t.colorSpace = THREE.SRGBColorSpace
            return new THREE.MeshStandardMaterial({ map: t, roughness: 0.25 })
          })()
    const tube = id === 'round' ? 0.014 : 0.024
    for (const s of [-1, 1]) {
      g.add(mesh(new THREE.TorusGeometry(0.15, tube, 12, 48), frame, [s * 0.215, 0, 0]))
      g.add(mesh(new THREE.CircleGeometry(0.15, 32), lens, [s * 0.215, 0, -0.005]))
    }
    g.add(mesh(new THREE.TorusGeometry(0.05, tube * 0.8, 8, 20, Math.PI), frame, [0, 0.02, 0.005]))
    temples(frame, tube * 0.8)
    if (id === 'librarian') {
      // a bead chain from both temples, hanging down behind the neck
      const beads = new THREE.InstancedMesh(sphere(0.016, 8, 6), gold(), 120)
      let k = 0
      for (const s of [-1, 1]) {
        const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(s * 0.52, 0.02, -0.4), new THREE.Vector3(s * 0.56, -0.4, -0.5), new THREE.Vector3(s * 0.4, -0.85, -0.55), new THREE.Vector3(0, -1.0, -0.62)])
        for (let i = 0; i <= 55; i++) {
          beads.setMatrixAt(k++, new THREE.Matrix4().makeTranslation(curve.getPoint(i / 55)))
        }
      }
      beads.count = k
      g.add(beads)
    }
  } else if (id === 'shades') {
    const au = gold()
    const dark = new THREE.MeshPhysicalMaterial({ color: '#0d1422', roughness: 0.05, metalness: 0.6, clearcoat: 1 })
    for (const s of [-1, 1]) {
      const sh = new THREE.Shape()
      sh.moveTo(-0.17, 0.08)
      sh.quadraticCurveTo(0, 0.11, 0.17, 0.08)
      sh.bezierCurveTo(0.19, -0.06, s * 0.06, -0.19, -0.02 * s, -0.17)
      sh.bezierCurveTo(-0.15, -0.14, -0.2, -0.02, -0.17, 0.08)
      const l = mesh(extrude(sh, 0.012, 0.012), dark, [s * 0.22, -0.01, 0], [s, 1, 1])
      g.add(l)
    }
    g.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 8), au, [0, 0.08, 0.01], [1, 1, 1], [0, 0, Math.PI / 2]))
    temples(au)
  } else if (id === 'hearts') {
    const pink = new THREE.MeshPhysicalMaterial({ color: '#ff3d8f', roughness: 0.1, transmission: 0.4, transparent: true, opacity: 0.85 })
    for (const s of [-1, 1]) {
      const h = new THREE.Shape()
      h.moveTo(0, -0.12)
      h.bezierCurveTo(-0.04, -0.08, -0.2, -0.02, -0.17, 0.07)
      h.bezierCurveTo(-0.14, 0.15, -0.04, 0.15, 0, 0.07)
      h.bezierCurveTo(0.04, 0.15, 0.14, 0.15, 0.17, 0.07)
      h.bezierCurveTo(0.2, -0.02, 0.04, -0.08, 0, -0.12)
      g.add(mesh(extrude(h, 0.02, 0.012), pink, [s * 0.225, 0, 0]))
    }
    temples(flat('#d0105a', 0.4))
  } else if (id === 'monocle') {
    const au = gold()
    g.add(mesh(new THREE.TorusGeometry(0.15, 0.02, 12, 48), au, [0.215, 0, 0]))
    g.add(mesh(new THREE.CircleGeometry(0.15, 32), lens, [0.215, 0, -0.005]))
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0.32, -0.1, 0), new THREE.Vector3(0.4, -0.5, -0.05), new THREE.Vector3(0.3, -0.9, 0.0), new THREE.Vector3(0.2, -1.1, -0.1)])
    g.add(mesh(new THREE.TubeGeometry(curve, 40, 0.006, 6), au))
  } else return null
  return g
}

/** Neckwear sits on the body, at the collar. */
function buildNeck(id: string): THREE.Object3D | null {
  const g = new THREE.Group()
  if (id === 'bowtie' || id === 'bowtie-wine') {
    const m = new THREE.MeshPhysicalMaterial({ color: id === 'bowtie' ? '#c8202c' : '#7d1a2e', roughness: 0.4, sheen: 0.8, sheenColor: new THREE.Color('#ff9aa8') })
    g.position.set(0, BODY_Y1 - 0.08, 0.2)
    for (const s of [-1, 1]) g.add(mesh(new THREE.ConeGeometry(0.075, 0.16, 24), m, [s * 0.08, 0, 0], [1, 1, 0.5], [0, 0, (s * Math.PI) / 2]))
    g.add(mesh(sphere(0.04), m, [0, 0, 0.01], [1, 1.1, 0.7]))
  } else if (id === 'chain') {
    const au = gold()
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.17, BODY_Y1 - 0.01, 0.04), new THREE.Vector3(-0.13, BODY_Y1 - 0.2, 0.25), new THREE.Vector3(0, BODY_Y1 - 0.32, 0.3), new THREE.Vector3(0.13, BODY_Y1 - 0.2, 0.25), new THREE.Vector3(0.17, BODY_Y1 - 0.01, 0.04)])
    g.add(mesh(new THREE.TubeGeometry(curve, 60, 0.016, 8), au))
    g.add(mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.02, 32), au, [0, BODY_Y1 - 0.4, 0.31], [1, 1, 1], [Math.PI / 2 - 0.1, 0, 0]))
  } else if (id === 'flower') {
    g.position.set(-0.26, 1.42, 0.31)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU
      g.add(mesh(sphere(0.045), flat(i % 2 ? '#e23a5a' : '#f0567a', 0.5), [Math.cos(a) * 0.045, Math.sin(a) * 0.045, 0], [1, 1, 0.5]))
    }
    g.add(mesh(sphere(0.03), flat('#ffd24a', 0.5), [0, 0, 0.02]))
  } else return null
  return g
}

/* ------------------------------------------------------------------ the scene */

export type Framing = 'bust' | 'full'
type Options = {
  canvas: HTMLCanvasElement
  /** current mouth target 0..1, read every frame */
  mouth: () => number
  /** the look to wear, read every frame (cheap: rebuilt only when it changes) */
  look: () => Look
  framing?: Framing
  /** drag to spin him around (the closet) */
  spin?: boolean
}

export type Avatar = { stop: () => void; wave: () => void; hop: () => void }

export function startAvatar({ canvas, mouth: mouthTarget, look: getLook, framing = 'bust', spin = false }: Options): Avatar {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = 0.55
  scene.add(new THREE.HemisphereLight('#fff6ea', '#7d6a5a', 0.9))
  const key = new THREE.DirectionalLight('#fff1e0', 2.4)
  key.position.set(-2, 4, 5)
  scene.add(key)
  const rim = new THREE.DirectionalLight('#9fc2ff', 2.2)
  rim.position.set(3, 3, -4)
  scene.add(rim)
  const fill = new THREE.DirectionalLight('#ffd9c4', 0.6)
  fill.position.set(3, 1, 3)
  scene.add(fill)

  const camera = new THREE.PerspectiveCamera(framing === 'bust' ? 24 : 26, 1, 0.1, 50)
  const p = buildCharacter()
  scene.add(p.root)

  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const touch = window.matchMedia('(hover: none)').matches

  /* ---- clothes and props, rebuilt when the look changes ---- */
  let worn = ''
  let robotEye: THREE.Mesh | null = null
  const wear = (look: Look) => {
    dressJacket(p, look.jacket, look.tee)
    p.props.clear()
    p.headProps.clear()
    p.scan = null
    robotEye = null
    p.eyes[1].visible = true
    p.nose.visible = true
    const hat = look.hat ? buildHat(look.hat) : null
    if (hat) p.headProps.add(hat)
    // hat hair: the curls flatten under anything but a party hat
    p.head.getObjectByName('curls')!.visible = !hat || look.hat === 'party'
    const eyes = look.eyes ? buildEyewear(look.eyes) : null
    if (eyes) p.headProps.add(eyes)
    const neck = look.neck ? buildNeck(look.neck) : null
    if (neck) p.props.add(neck)
    if (look.face === 'mustache') {
      const sh = new THREE.Shape()
      sh.moveTo(0, 0.02)
      sh.bezierCurveTo(-0.05, 0.05, -0.15, 0.04, -0.2, -0.02)
      sh.bezierCurveTo(-0.25, -0.06, -0.29, -0.01, -0.27, 0.03)
      sh.bezierCurveTo(-0.3, -0.05, -0.2, -0.09, -0.14, -0.04)
      sh.bezierCurveTo(-0.08, -0.03, -0.03, -0.02, 0, -0.01)
      sh.bezierCurveTo(0.03, -0.02, 0.08, -0.03, 0.14, -0.04)
      sh.bezierCurveTo(0.2, -0.09, 0.3, -0.05, 0.27, 0.03)
      sh.bezierCurveTo(0.29, -0.01, 0.25, -0.06, 0.2, -0.02)
      sh.bezierCurveTo(0.15, 0.04, 0.05, 0.05, 0, 0.02)
      p.headProps.add(mesh(extrude(sh, 0.03, 0.012), flat('#24160d', 0.8), [0, -0.215, 0.6], [0.85, 1, 1], [-0.25, 0, 0]))
    } else if (look.face === 'clown') {
      p.nose.visible = false
      p.headProps.add(mesh(sphere(0.115), new THREE.MeshPhysicalMaterial({ color: '#e0101c', roughness: 0.15, clearcoat: 1 }), [0, -0.1, 0.62]))
    } else if (look.face === 'robot') {
      // half his face is metal: a shell over his left side, a glowing eye, and a scan ring
      const plateGeo = new THREE.SphereGeometry(HEAD_R * 1.03, 48, 32, Math.PI / 2 + 0.06, Math.PI - 0.06, 0.55, 1.75)
      shapeHead(plateGeo, 1.03)
      const c = document.createElement('canvas')
      c.width = c.height = 256
      const x = c.getContext('2d')!
      const gr = x.createLinearGradient(0, 0, 256, 256)
      gr.addColorStop(0, '#dfe6ec')
      gr.addColorStop(0.5, '#8d99a5')
      gr.addColorStop(1, '#c9d2da')
      x.fillStyle = gr
      x.fillRect(0, 0, 256, 256)
      x.strokeStyle = 'rgba(20,28,36,0.6)'
      x.lineWidth = 3
      for (const yy of [70, 150, 210]) {
        x.beginPath()
        x.moveTo(0, yy)
        x.lineTo(256, yy + 10)
        x.stroke()
      }
      x.beginPath()
      x.moveTo(140, 0)
      x.lineTo(120, 256)
      x.stroke()
      x.fillStyle = '#2b333b'
      for (let i = 0; i < 14; i++) {
        x.beginPath()
        x.arc(20 + ((i * 53) % 230), 30 + ((i * 37) % 210), 4, 0, TAU)
        x.fill()
      }
      const tex = new THREE.CanvasTexture(c)
      tex.colorSpace = THREE.SRGBColorSpace
      const plate = mesh(plateGeo, new THREE.MeshStandardMaterial({ map: tex, metalness: 0.9, roughness: 0.3, side: THREE.DoubleSide }), [0, 0, 0.005])
      p.headProps.add(plate)
      // a glowing teal edge where skin meets metal
      const edge = new THREE.CatmullRomCurve3([new THREE.Vector3(0.03, 0.45, 0.42), new THREE.Vector3(0.04, 0.2, 0.58), new THREE.Vector3(0.09, -0.05, 0.6), new THREE.Vector3(0.12, -0.25, 0.56), new THREE.Vector3(0.1, -0.45, 0.45)])
      p.headProps.add(mesh(new THREE.TubeGeometry(edge, 40, 0.012, 8), glow('#2de2c9')))
      p.eyes[1].visible = false
      const socket = mesh(sphere(0.12), flat('#0a0f14', 0.4), [0.215, 0.03, 0.52], [1, 0.9, 0.5])
      robotEye = mesh(sphere(0.06), glow('#2de2c9'), [0.215, 0.03, 0.57], [1, 1, 0.6])
      const spinRing = mesh(new THREE.TorusGeometry(0.11, 0.01, 8, 40, Math.PI * 1.3), glow('#2de2c9'), [0.215, 0.03, 0.585])
      p.headProps.add(socket, robotEye, spinRing)
      const ring = mesh(new THREE.TorusGeometry(HEAD_R * 1.12, 0.008, 8, 80), new THREE.MeshBasicMaterial({ color: '#2de2c9', transparent: true, opacity: 0.7 }), [0, 0, 0], [1, 1, 0.95], [Math.PI / 2, 0, 0])
      p.headProps.add(ring)
      p.scan = { ring, eye: robotEye, spin: spinRing }
    }
  }

  /* ---- size and framing ---- */
  const frame = () => {
    const w = canvas.clientWidth || 1
    const h = canvas.clientHeight || 1
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    // fit the subject's height, with room for a hat
    const [top, bottom] = framing === 'bust' ? [3.45, 0.72] : [3.45, -0.05]
    const span = top - bottom
    const dist = span / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    const cy = (top + bottom) / 2
    camera.position.set(0, cy + 0.15, dist)
    camera.lookAt(0, cy, 0)
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(frame)
  ro.observe(canvas)
  frame()

  /* ---- pointer: where he looks, and dragging to spin ---- */
  let tx = 0
  let ty = 0
  let yaw = 0
  let dragging = false
  let dragX = 0
  let spinY = 0
  let spinV = 0
  const move = (e: PointerEvent) => {
    if (dragging) {
      spinV = (e.clientX - dragX) * 0.012
      spinY += spinV
      dragX = e.clientX
      return
    }
    if (e.pointerType !== 'mouse') return
    const r = canvas.getBoundingClientRect()
    tx = clamp((e.clientX - (r.left + r.width / 2)) / Math.max(200, window.innerWidth / 2.4), -1, 1)
    ty = clamp((e.clientY - (r.top + r.height * 0.3)) / Math.max(200, window.innerHeight / 2), -1, 1)
  }
  const down = (e: PointerEvent) => {
    if (!spin) return
    dragging = true
    dragX = e.clientX
    canvas.setPointerCapture(e.pointerId)
  }
  const up = () => (dragging = false)
  const leave = () => {
    tx = 0
    ty = 0
  }
  window.addEventListener('pointermove', move, { passive: true })
  canvas.addEventListener('pointerdown', down)
  window.addEventListener('pointerup', up)
  document.documentElement.addEventListener('pointerleave', leave)

  /* ---- actions ---- */
  let waveAt = -1
  let hopAt = -1
  const wave = () => (waveAt = performance.now())
  const hop = () => (hopAt = performance.now())

  /* ---- animation ---- */
  let visible = true
  const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting))
  io.observe(canvas)
  let raf = 0
  let last = performance.now()
  let mouth = 0
  let blinkAt = last + 2000
  let headX = 0
  let headY = 0
  const start = last
  const tick = (now: number) => {
    raf = requestAnimationFrame(tick)
    if (!visible || document.hidden) return
    const dt = Math.min(64, now - last)
    last = now
    const ease = (k: number) => 1 - Math.pow(1 - k, dt / 16.7)
    const t = (now - start) / 1000

    const look = getLook()
    const k = JSON.stringify(look)
    if (k !== worn) {
      if (worn) hop()
      worn = k
      wear(look)
    }

    // where to look: the pointer, or a slow wander on touch screens
    let gx = tx
    let gy = ty
    if (touch && !still) {
      gx = Math.sin(t / 2.3) * 0.6 * Math.sin(t / 5.1 + 1)
      gy = Math.sin(t / 3.1) * 0.2
    }
    if (still) {
      gx = 0
      gy = 0
    }
    const m = mouthTarget()
    const talking = m > 0 || mouth > 0.05
    if (talking) {
      gx *= 0.3
      gy *= 0.3
    }
    headY += (gx * 0.75 - headY) * ease(0.08)
    headX += (gy * 0.3 - headX) * ease(0.08)
    mouth += (m - mouth) * ease(0.45)
    yaw += (gx * 0.18 - yaw) * ease(0.04)

    p.head.rotation.set(headX + (talking ? Math.sin(t * 9) * 0.02 * mouth : 0), headY, Math.sin(t * 0.7) * 0.03)
    p.body.rotation.y = yaw
    for (const iris of p.irises) {
      iris.position.x = clamp(gx - headY / 0.75, -1, 1) * 0.03
      iris.position.y = -gy * 0.02
    }

    // breathing and a little sway
    if (!still) {
      p.body.position.y = Math.sin(t * 1.6) * 0.012
      p.body.rotation.z = Math.sin(t * 0.6) * 0.015
    }

    // blink
    let lid = 0
    if (!still) {
      if (now > blinkAt) {
        const b = (now - blinkAt) / 160
        lid = b < 0.5 ? b * 2 : b < 1 ? 2 - b * 2 : 0
        if (b >= 1) blinkAt = now + (Math.random() < 0.2 ? 200 : 2500 + Math.random() * 3500)
      }
    }
    for (const l of p.lids) l.rotation.x = -0.98 + lid * 1.55

    // mouth: the inside opens, the lower lip drops, teeth show on wide vowels
    const o = clamp(mouth)
    p.mouthHole.scale.set(0.95 + o * 0.15, 0.06 + o * 0.62, 0.4)
    p.mouthHole.position.y = -0.3 - o * 0.03
    p.lipBot.position.y = -0.32 - o * 0.075
    p.lipTop.position.y = -0.285 + o * 0.005
    p.teeth.visible = o > 0.3
    for (const b of p.brows) b.position.y = 0.205 + o * 0.015

    // arms at rest, or the right one waving
    const w = waveAt < 0 ? 1 : (now - waveAt) / 1800
    if (w < 1 && !still) {
      const up = Math.sin(Math.min(1, w * 4) * Math.PI * 0.5) * (w > 0.8 ? (1 - w) * 5 : 1)
      p.armR.rotation.z = 0.14 + up * 2.3
      p.foreR.rotation.z = up * Math.sin(now / 90) * 0.45
      p.foreR.rotation.x = 0.12 - up * 0.3
    } else {
      p.armR.rotation.z = 0.14 + Math.sin(t * 1.6) * 0.015
      p.foreR.rotation.z = 0
      p.foreR.rotation.x = 0.12
    }
    p.armL.rotation.z = -0.14 - Math.sin(t * 1.6) * 0.015

    // a hop when he changes clothes
    const h = hopAt < 0 ? 1 : (now - hopAt) / 520
    if (h < 1 && !still) {
      p.root.position.y = Math.sin(h * Math.PI) * 0.22
      const sq = 1 + Math.sin(h * Math.PI * 2) * 0.04
      p.root.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq))
    } else {
      p.root.position.y = 0
      p.root.scale.set(1, 1, 1)
    }

    // spin from dragging, easing back to face you
    if (!dragging) {
      spinY += spinV
      spinV *= 0.92
      if (Math.abs(spinV) < 0.002) spinY += (Math.round(spinY / TAU) * TAU - spinY) * ease(0.06)
    }
    p.root.rotation.y = spinY

    // the robot's eye pulses and its scan ring sweeps the head, faster while searching
    if (p.scan) {
      const scanning = isScanning()
      const speed = scanning ? 3 : 1
      const col = scanning ? '#ffb028' : '#2de2c9'
      ;(p.scan.eye.material as THREE.MeshBasicMaterial).color.set(col)
      ;(p.scan.spin.material as THREE.MeshBasicMaterial).color.set(col)
      ;(p.scan.ring.material as THREE.MeshBasicMaterial).color.set(col)
      p.scan.eye.scale.setScalar(0.85 + 0.15 * Math.sin(t * 5 * speed))
      p.scan.spin.rotation.z = t * 3 * speed
      const s = ((t * 0.45 * speed) % 1) * 2 - 1
      p.scan.ring.position.y = -s * 0.6
      p.scan.ring.scale.setScalar(Math.sqrt(Math.max(0.05, 1 - s * s)) * 1)
    }

    renderer.render(scene, camera)
  }
  raf = requestAnimationFrame(tick)

  return {
    wave,
    hop,
    stop: () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      window.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerdown', down)
      window.removeEventListener('pointerup', up)
      document.documentElement.removeEventListener('pointerleave', leave)
      renderer.dispose()
      pmrem.dispose()
    },
  }
}
