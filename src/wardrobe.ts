/**
 * Omar's wardrobe: dresses the living portrait at draw time.
 *  - Clothes are recolours of the frame's own navy blazer and white t-shirt, so every fold and
 *    highlight stays. A fabric is a colour or a pattern.
 *  - Accessories (hats, glasses, neckwear, face bits, the Surface robot plate) are drawn over the
 *    frame, pinned to the same face points the Remotion morph uses, so they turn with the head.
 *
 * Coordinates are those of the 1088 x 1539 source views (see hero-motion/src/landmarks.ts).
 * The same file is copied into Skillshelf and Surface; keep the copies in step.
 */
import { PORTRAIT_RATIO } from './livingPortrait'

type Pt = [number, number]
type RGB = [number, number, number]
const IMG_W = 1088
const IMG_H = 1539

/* ------------------------------------------------------------------ face points */

/** [front, turned left, turned right], copied from hero-motion/src/landmarks.ts */
const FACE: Record<string, [Pt, Pt, Pt]> = {
  hairTop: [[510, 55], [500, 55], [510, 55]],
  hairTL: [[340, 100], [340, 100], [350, 100]],
  hairTR: [[680, 100], [650, 100], [690, 100]],
  hairL200: [[275, 200], [270, 200], [280, 200]],
  hairR200: [[745, 200], [770, 200], [745, 200]],
  hairL300: [[255, 300], [255, 300], [250, 300]],
  hairR300: [[770, 300], [795, 300], [770, 300]],
  hairlineC: [[515, 215], [450, 220], [630, 215]],
  templeL: [[310, 300], [280, 290], [330, 300]],
  templeR: [[730, 290], [660, 300], [760, 300]],
  browLo: [[305, 440], [265, 395], [410, 415]],
  browLtop: [[390, 395], [320, 368], [490, 375]],
  browLi: [[465, 425], [390, 390], [580, 395]],
  browRi: [[555, 420], [445, 385], [670, 385]],
  browRtop: [[630, 393], [550, 375], [730, 365]],
  browRo: [[735, 440], [640, 405], [795, 380]],
  eyeLo: [[347, 492], [275, 455], [450, 470]],
  eyeLt: [[405, 462], [320, 432], [510, 440]],
  eyeLi: [[457, 487], [375, 460], [570, 465]],
  eyeLb: [[405, 505], [325, 470], [515, 485]],
  eyeRi: [[585, 487], [485, 460], [680, 460]],
  eyeRt: [[645, 460], [550, 430], [730, 440]],
  eyeRo: [[707, 482], [605, 465], [780, 465]],
  eyeRb: [[645, 502], [550, 478], [735, 480]],
  noseBridge: [[512, 500], [430, 480], [630, 480]],
  noseTip: [[515, 610], [345, 570], [705, 570]],
  nostrilL: [[460, 630], [360, 595], [595, 580]],
  nostrilR: [[580, 625], [465, 595], [710, 590]],
  noseBase: [[515, 645], [410, 600], [650, 600]],
  lipTop: [[530, 667], [400, 648], [650, 648]],
  mCornerL: [[427, 702], [325, 680], [550, 680]],
  mCornerR: [[632, 697], [495, 670], [730, 660]],
  lipBot: [[530, 740], [410, 718], [660, 715]],
  chin: [[515, 870], [420, 850], [680, 840]],
  jawL: [[335, 760], [310, 780], [450, 780]],
  jawR: [[705, 760], [650, 740], [760, 760]],
  cheekL: [[280, 600], [260, 600], [345, 600]],
  cheekR: [[770, 600], [710, 580], [810, 600]],
  earLt: [[255, 520], [262, 500], [275, 495]],
  earLo: [[250, 590], [258, 590], [255, 580]],
  earLb: [[290, 680], [270, 650], [330, 680]],
  earRt: [[800, 470], [790, 465], [812, 470]],
  earRo: [[835, 560], [825, 540], [815, 560]],
  earRb: [[800, 665], [750, 655], [810, 650]],
  neckL: [[350, 900], [300, 880], [380, 860]],
  neckR: [[690, 900], [690, 860], [780, 850]],
}

/** Head turn (-1..1) and mouth (0..1) of frame f, as laid out by the Remotion sheet. */
export function poseOf(f: number) {
  if (f < 33) return { turn: -1 + (2 * f) / 32, mouth: 0 }
  if (f < 41) return { turn: 0, mouth: (f - 33) / 7 }
  const a = Math.floor((f - 41) / 2)
  return { turn: -1 + (4 * a) / 32, mouth: 0 }
}

type Face = Record<string, Pt>
const faceCache = new Map<number, Face>()
/** Every face point for frame f, in source-view pixels. */
export function faceAt(f: number): Face {
  const hit = faceCache.get(f)
  if (hit) return hit
  const { turn, mouth: o } = poseOf(f)
  const side = turn < 0 ? 1 : 2
  const k = Math.abs(turn)
  const face: Face = {}
  for (const [n, v] of Object.entries(FACE)) face[n] = [v[0][0] + (v[side][0] - v[0][0]) * k, v[0][1] + (v[side][1] - v[0][1]) * k]
  // the jaw drops with the mouth, exactly as morph.ts moves it
  const move = (n: string, dx: number, dy: number) => (face[n] = [face[n][0] + dx * o, face[n][1] + dy * o])
  move('lipBot', 0, 27)
  move('chin', 0, 24)
  move('jawL', 2, 12)
  move('jawR', -2, 12)
  move('mCornerL', 5, 4)
  move('mCornerR', -5, 4)
  faceCache.set(f, face)
  return face
}

const mid = (a: Pt, b: Pt, t = 0.5): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])

/* ------------------------------------------------------------------ fabrics */

export type Fabric = {
  id: string
  /** how Omar says it: "a tiger jacket", "a red cap" */
  name: string
  /** colour at the reference brightness of the cloth */
  color?: RGB
  /** or a pattern, in source-view pixels */
  pattern?: (x: number, y: number) => RGB
}

const fract = (v: number) => v - Math.floor(v)
const hash = (x: number, y: number) => fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453)
const vnoise = (x: number, y: number) => {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const xf = x - xi
  const yf = y - yi
  const u = xf * xf * (3 - 2 * xf)
  const v = yf * yf * (3 - 2 * yf)
  const a = hash(xi, yi)
  const b = hash(xi + 1, yi)
  const c = hash(xi, yi + 1)
  const d = hash(xi + 1, yi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
const fbm = (x: number, y: number) => vnoise(x, y) * 0.6 + vnoise(x * 2.1, y * 2.1) * 0.3 + vnoise(x * 4.3, y * 4.3) * 0.1

export const FABRICS: Fabric[] = [
  { id: 'navy', name: 'navy', color: [26, 36, 78] },
  { id: 'white', name: 'white', color: [238, 238, 234] },
  { id: 'black', name: 'black', color: [30, 30, 34] },
  { id: 'red', name: 'red', color: [196, 32, 44] },
  { id: 'pink', name: 'hot pink', color: [244, 96, 170] },
  { id: 'mustard', name: 'mustard', color: [222, 168, 44] },
  { id: 'mint', name: 'mint', color: [124, 214, 184] },
  { id: 'purple', name: 'purple', color: [118, 62, 182] },
  { id: 'sky', name: 'baby blue', color: [160, 200, 240] },
  {
    id: 'tiger',
    name: 'tiger',
    pattern: (x, y) => {
      const s = Math.sin(y * 0.034 + 2.4 * Math.sin(x * 0.011) + 1.3 * fbm(x * 0.01, y * 0.01))
      const w = 0.62 + 0.25 * vnoise(x * 0.02, y * 0.004)
      return s > w ? [24, 16, 10] : [232, 124, 30]
    },
  },
  {
    id: 'leopard',
    name: 'leopard',
    pattern: (x, y) => {
      const g = 64
      const cx = Math.floor(x / g)
      const cy = Math.floor(y / g)
      let best = 9
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const px = (cx + i + 0.2 + hash(cx + i, cy + j) * 0.6) * g
          const py = (cy + j + 0.2 + hash(cy + j, cx + i) * 0.6) * g
          best = Math.min(best, Math.hypot(x - px, (y - py) * 1.2) / (g * (0.3 + 0.15 * hash(cx + i + 9, cy + j))))
        }
      if (best < 0.62) return [176, 108, 44]
      if (best < 1) return [38, 24, 14]
      return [218, 172, 96]
    },
  },
  {
    id: 'zebra',
    name: 'zebra',
    pattern: (x, y) => (Math.sin(x * 0.055 + 3.2 * Math.sin(y * 0.009) + 1.5 * fbm(x * 0.008, y * 0.02)) > 0.15 ? [26, 26, 28] : [240, 240, 236]),
  },
  {
    id: 'camo',
    name: 'camo',
    pattern: (x, y) => {
      const n = fbm(x * 0.009, y * 0.009)
      const m = fbm(x * 0.012 + 40, y * 0.012 + 17)
      if (n > 0.62) return [52, 58, 38]
      if (m > 0.58) return [148, 136, 96]
      if (n > 0.45) return [92, 102, 58]
      return [122, 112, 72]
    },
  },
  {
    id: 'plaid',
    name: 'tartan',
    pattern: (x, y) => {
      const band = (v: number) => {
        const t = ((v % 120) + 120) % 120
        return t < 26 ? 2 : t < 34 ? 1 : t > 70 && t < 76 ? 3 : 0
      }
      const a = band(x)
      const b = band(y)
      const twill = (Math.floor(x / 3) + Math.floor(y / 3)) % 2
      if (a === 3 || b === 3) return twill ? [236, 206, 80] : [190, 30, 40]
      if (a === 2 && b === 2) return [20, 40, 30]
      if (a === 2 || b === 2) return twill ? [30, 60, 44] : [150, 24, 34]
      if (a === 1 || b === 1) return [20, 22, 26]
      return [184, 30, 40]
    },
  },
  {
    id: 'polka',
    name: 'polka-dot',
    pattern: (x, y) => {
      const g = 56
      const row = Math.floor(y / g)
      const ox = row % 2 ? g / 2 : 0
      const dx = (((x + ox) % g) + g) % g - g / 2
      const dy = (((y % g) + g) % g) - g / 2
      return Math.hypot(dx, dy) < 13 ? [250, 246, 240] : [232, 58, 108]
    },
  },
  {
    id: 'tweed',
    name: 'tweed',
    pattern: (x, y) => {
      const h = (Math.floor((x + y) / 7) + Math.floor(x / 22)) % 2
      const n = (hash(Math.floor(x / 2), Math.floor(y / 2)) - 0.5) * 34 + (fbm(x * 0.03, y * 0.03) - 0.5) * 30
      const base: RGB = h ? [132, 96, 62] : [112, 80, 52]
      return [base[0] + n, base[1] + n * 0.8, base[2] + n * 0.6]
    },
  },
  {
    id: 'denim',
    name: 'denim',
    pattern: (x, y) => {
      const t = ((x + y * 0.6) % 6) < 3 ? 10 : -6
      const n = (hash(Math.floor(x), Math.floor(y / 3)) - 0.5) * 26
      return [58 + t + n, 92 + t + n, 146 + t + n]
    },
  },
  {
    id: 'stripes',
    name: 'striped',
    pattern: (_x, y) => ((((y - 1000) % 44) + 44) % 44 < 18 ? [24, 36, 84] : [240, 238, 230]),
  },
  {
    id: 'gunmetal',
    name: 'gunmetal',
    pattern: (x, y) => {
      const n = (fbm(x * 0.02, y * 0.005) - 0.5) * 28
      return [72 + n, 80 + n, 90 + n]
    },
  },
  {
    id: 'oxford',
    name: 'oxford-shirt',
    pattern: (x, y) => ((Math.floor(x / 4) + Math.floor(y / 4)) % 2 ? [196, 216, 238] : [214, 228, 244]),
  },
  {
    id: 'tiedye',
    name: 'tie-dye',
    pattern: (x, y) => {
      const a = Math.atan2(y - 1300, x - 560) * 2 + Math.hypot(x - 560, y - 1300) * 0.025 + fbm(x * 0.01, y * 0.01) * 3
      return [150 + 100 * Math.sin(a), 150 + 100 * Math.sin(a + 2.1), 150 + 100 * Math.sin(a + 4.2)]
    },
  },
]
export const fabric = (id: string) => FABRICS.find((f) => f.id === id) ?? FABRICS[0]

/* ------------------------------------------------------------------ accessories */

export type Slot = 'hat' | 'eyes' | 'neck' | 'face'
export type Accessory = { id: string; slot: Slot; name: string; draw: (c: CanvasRenderingContext2D, face: Face, now: number) => void }

const shade = (c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, stops: string[]) => {
  const g = c.createLinearGradient(x0, y0, x1, y1)
  stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s))
  return g
}
const ink = 'rgba(20,14,10,0.85)'

const head = (face: Face) => {
  const c = mid(face.hairL200, face.hairR200)
  const w = dist(face.hairL200, face.hairR200)
  // where the face points, relative to the skull: shifts details like a cap's brim
  const look = (face.noseTip[0] - c[0]) / w
  return { cx: c[0], w, look }
}

const cap = (color: string, dark: string) => (c: CanvasRenderingContext2D, face: Face) => {
  const { cx, look } = head(face)
  const o = look * 260
  c.fillStyle = shade(c, cx - 260, 0, cx + 260, 0, [dark, color, color, dark])
  c.strokeStyle = ink
  c.lineWidth = 6
  c.beginPath()
  c.moveTo(cx - 262, 236)
  c.bezierCurveTo(cx - 270, 40, cx - 120, -2, cx, -2)
  c.bezierCurveTo(cx + 120, -2, cx + 270, 40, cx + 262, 236)
  c.quadraticCurveTo(cx, 206, cx - 262, 236)
  c.fill()
  c.stroke()
  c.strokeStyle = 'rgba(0,0,0,0.25)'
  c.lineWidth = 4
  for (const t of [-0.45, 0, 0.45]) {
    c.beginPath()
    c.moveTo(cx + t * 40 + o * 0.15, 6)
    c.quadraticCurveTo(cx + t * 200 + o * 0.3, 80, cx + t * 250 + o * 0.2, 222)
    c.stroke()
  }
  c.fillStyle = dark
  c.beginPath()
  c.arc(cx + o * 0.12, 6, 16, 0, Math.PI * 2)
  c.fill()
  // a little "OW" badge on the front
  c.fillStyle = '#fff'
  c.beginPath()
  c.ellipse(cx + o * 0.55, 128, 46 * (1 - Math.abs(look) * 0.8), 40, 0, 0, Math.PI * 2)
  c.fill()
  c.fillStyle = color
  c.font = 'bold 44px system-ui, sans-serif'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.save()
  c.translate(cx + o * 0.55, 130)
  c.scale(1 - Math.abs(look) * 0.8, 1)
  c.fillText('OW', 0, 0)
  c.restore()
  // the brim, seen from the front
  c.fillStyle = shade(c, 0, 210, 0, 300, [color, dark])
  c.strokeStyle = ink
  c.lineWidth = 6
  c.beginPath()
  c.moveTo(cx - 236 + o, 226)
  c.bezierCurveTo(cx - 200 + o, 312, cx + 200 + o, 312, cx + 236 + o, 226)
  c.quadraticCurveTo(cx + o, 250, cx - 236 + o, 226)
  c.fill()
  c.stroke()
}

const beanie = (c: CanvasRenderingContext2D, face: Face) => {
  const { cx } = head(face)
  c.strokeStyle = ink
  c.lineWidth = 6
  c.fillStyle = shade(c, cx - 270, 0, cx + 270, 0, ['#a87a12', '#e8b83a', '#f2c64c', '#a87a12'])
  c.beginPath()
  c.moveTo(cx - 268, 220)
  c.bezierCurveTo(cx - 280, 10, cx - 120, -40, cx, -40)
  c.bezierCurveTo(cx + 120, -40, cx + 280, 10, cx + 268, 220)
  c.closePath()
  c.fill()
  c.stroke()
  c.strokeStyle = 'rgba(90,60,0,0.35)'
  c.lineWidth = 5
  for (let i = -5; i <= 5; i++) {
    c.beginPath()
    c.moveTo(cx + i * 46, 200)
    c.quadraticCurveTo(cx + i * 40, 60, cx + i * 14, -30)
    c.stroke()
  }
  // the folded cuff
  c.fillStyle = shade(c, 0, 190, 0, 290, ['#f4cc58', '#b98712'])
  c.strokeStyle = ink
  c.lineWidth = 6
  c.beginPath()
  c.moveTo(cx - 280, 196)
  c.quadraticCurveTo(cx, 170, cx + 280, 196)
  c.lineTo(cx + 276, 274)
  c.quadraticCurveTo(cx, 246, cx - 276, 274)
  c.closePath()
  c.fill()
  c.stroke()
  c.strokeStyle = 'rgba(90,60,0,0.4)'
  c.lineWidth = 4
  for (let i = -13; i <= 13; i++) {
    c.beginPath()
    c.moveTo(cx + i * 20, 186 + Math.abs(i) * 0.6)
    c.lineTo(cx + i * 20, 262 + Math.abs(i) * 0.6)
    c.stroke()
  }
  // pompom
  c.fillStyle = '#fff4d6'
  c.strokeStyle = 'rgba(120,90,30,0.6)'
  c.beginPath()
  for (let a = 0; a < 24; a++) {
    const r = 62 + (a % 2 ? 10 : 0)
    const t = (a / 24) * Math.PI * 2
    c.lineTo(cx + Math.cos(t) * r, -86 + Math.sin(t) * r)
  }
  c.closePath()
  c.fill()
  c.stroke()
}

const topHat = (c: CanvasRenderingContext2D, face: Face) => {
  const { cx } = head(face)
  c.save()
  c.translate(cx, 150)
  c.rotate(-0.07)
  c.strokeStyle = '#000'
  c.lineWidth = 6
  c.fillStyle = '#16161a'
  c.beginPath()
  c.ellipse(0, 0, 300, 46, 0, 0, Math.PI * 2)
  c.fill()
  c.stroke()
  c.fillStyle = shade(c, -170, 0, 170, 0, ['#0c0c0f', '#3a3a44', '#18181c', '#0c0c0f'])
  c.beginPath()
  c.moveTo(-165, 0)
  c.lineTo(-180, -390)
  c.ellipse(0, -390, 180, 34, 0, Math.PI, 0)
  c.lineTo(165, 0)
  c.ellipse(0, 0, 165, 30, 0, 0, Math.PI)
  c.closePath()
  c.fill()
  c.stroke()
  c.fillStyle = '#26262c'
  c.beginPath()
  c.ellipse(0, -390, 180, 34, 0, 0, Math.PI * 2)
  c.fill()
  c.stroke()
  c.fillStyle = '#b3122a'
  c.beginPath()
  c.moveTo(-167, -30)
  c.lineTo(-170, -95)
  c.ellipse(0, -95, 170, 30, 0, Math.PI, 0, true)
  c.lineTo(167, -30)
  c.ellipse(0, -30, 167, 30, 0, 0, Math.PI)
  c.closePath()
  c.fill()
  c.restore()
}

const cowboy = (c: CanvasRenderingContext2D, face: Face) => {
  const { cx } = head(face)
  c.strokeStyle = '#2a1608'
  c.lineWidth = 7
  // crown
  c.fillStyle = shade(c, cx - 170, 0, cx + 170, 0, ['#5e3517', '#a0632c', '#8a5224', '#5e3517'])
  c.beginPath()
  c.moveTo(cx - 165, 150)
  c.bezierCurveTo(cx - 190, -40, cx - 150, -150, cx - 60, -120)
  c.quadraticCurveTo(cx, -80, cx + 60, -120)
  c.bezierCurveTo(cx + 150, -150, cx + 190, -40, cx + 165, 150)
  c.closePath()
  c.fill()
  c.stroke()
  c.fillStyle = '#2e1a0c'
  c.fillRect(cx - 172, 96, 344, 44)
  // the brim, curled up at the sides
  c.fillStyle = shade(c, 0, 110, 0, 240, ['#9a5d28', '#6a3d18'])
  c.beginPath()
  c.moveTo(cx - 400, 60)
  c.bezierCurveTo(cx - 380, 170, cx - 220, 230, cx, 232)
  c.bezierCurveTo(cx + 220, 230, cx + 380, 170, cx + 400, 60)
  c.bezierCurveTo(cx + 340, 140, cx + 200, 150, cx, 150)
  c.bezierCurveTo(cx - 200, 150, cx - 340, 140, cx - 400, 60)
  c.closePath()
  c.fill()
  c.stroke()
}

const crown = (c: CanvasRenderingContext2D, face: Face) => {
  const { cx } = head(face)
  c.save()
  c.translate(cx + 30, 120)
  c.rotate(0.13)
  c.fillStyle = shade(c, -220, 0, 220, 0, ['#a87a10', '#ffe27a', '#e3b52a', '#fff0a8', '#a87a10'])
  c.strokeStyle = '#6b4a00'
  c.lineWidth = 6
  c.beginPath()
  c.moveTo(-210, 80)
  c.lineTo(-220, -60)
  c.lineTo(-130, 0)
  c.lineTo(-70, -150)
  c.lineTo(0, -10)
  c.lineTo(70, -150)
  c.lineTo(130, 0)
  c.lineTo(220, -60)
  c.lineTo(210, 80)
  c.closePath()
  c.fill()
  c.stroke()
  for (const [x, y] of [[-220, -60], [-70, -150], [70, -150], [220, -60]] as Pt[]) {
    c.fillStyle = '#fff3b8'
    c.beginPath()
    c.arc(x, y, 18, 0, Math.PI * 2)
    c.fill()
    c.stroke()
  }
  const gems = ['#d81b3a', '#1f6fe0', '#1eaa5a', '#1f6fe0', '#d81b3a']
  gems.forEach((g, i) => {
    c.fillStyle = g
    c.beginPath()
    c.ellipse(-160 + i * 80, 42, 20, 24, 0, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = 'rgba(255,255,255,0.7)'
    c.beginPath()
    c.arc(-166 + i * 80, 34, 6, 0, Math.PI * 2)
    c.fill()
  })
  c.restore()
}

const partyHat = (c: CanvasRenderingContext2D, face: Face) => {
  const { cx } = head(face)
  c.save()
  c.translate(cx + 70, 110)
  c.rotate(0.28)
  c.beginPath()
  c.moveTo(-150, 0)
  c.lineTo(0, -380)
  c.lineTo(150, 0)
  c.ellipse(0, 0, 150, 34, 0, 0, Math.PI)
  c.closePath()
  c.save()
  c.clip()
  const cols = ['#2bb3ff', '#ff4fa3', '#ffd23f', '#38d39f']
  for (let i = -10; i < 12; i++) {
    c.fillStyle = cols[((i % 4) + 4) % 4]
    c.beginPath()
    c.moveTo(-300 + i * 60, 60)
    c.lineTo(-240 + i * 60, 60)
    c.lineTo(-20 + i * 60, -420)
    c.lineTo(-80 + i * 60, -420)
    c.closePath()
    c.fill()
  }
  c.restore()
  c.strokeStyle = ink
  c.lineWidth = 6
  c.stroke()
  c.fillStyle = '#fff'
  c.beginPath()
  for (let a = 0; a < 20; a++) {
    const r = 42 + (a % 2 ? 9 : 0)
    const t = (a / 20) * Math.PI * 2
    c.lineTo(Math.cos(t) * r, -390 + Math.sin(t) * r)
  }
  c.closePath()
  c.fill()
  c.stroke()
  c.restore()
}

/* eyewear sits on the eye points: the far lens narrows as he turns, as it would */
const eyes = (face: Face) => {
  const L: Pt = [(face.eyeLo[0] + face.eyeLi[0]) / 2, (face.eyeLt[1] + face.eyeLb[1]) / 2 + 2]
  const R: Pt = [(face.eyeRo[0] + face.eyeRi[0]) / 2, (face.eyeRt[1] + face.eyeRb[1]) / 2 + 2]
  return { L, R, wl: dist(face.eyeLo, face.eyeLi), wr: dist(face.eyeRo, face.eyeRi) }
}

const glassesWith =
  (frame: string | ((c: CanvasRenderingContext2D) => CanvasGradient), lensTint: string, withChain = false) =>
  (c: CanvasRenderingContext2D, face: Face) => {
    const { L, R, wl, wr } = eyes(face)
    const rl = Math.max(26, wl * 0.66)
    const rr = Math.max(26, wr * 0.66)
    const ry = 66
    const stroke = typeof frame === 'string' ? frame : frame(c)
    // temples, to the ears
    c.strokeStyle = stroke
    c.lineWidth = 11
    c.lineCap = 'round'
    c.beginPath()
    c.moveTo(L[0] - rl, L[1] - 18)
    c.lineTo(face.earLt[0] + 14, face.earLt[1] + 12)
    c.moveTo(R[0] + rr, R[1] - 18)
    c.lineTo(face.earRt[0] - 14, face.earRt[1] + 12)
    c.stroke()
    for (const [p, rx] of [
      [L, rl],
      [R, rr],
    ] as [Pt, number][]) {
      c.fillStyle = lensTint
      c.beginPath()
      c.ellipse(p[0], p[1], rx, ry, 0, 0, Math.PI * 2)
      c.fill()
      c.lineWidth = 12
      c.stroke()
      c.strokeStyle = 'rgba(255,255,255,0.55)'
      c.lineWidth = 6
      c.beginPath()
      c.ellipse(p[0], p[1], rx * 0.72, ry * 0.72, 0, Math.PI * 1.1, Math.PI * 1.45)
      c.stroke()
      c.strokeStyle = stroke
    }
    c.lineWidth = 11
    c.beginPath()
    c.moveTo(L[0] + rl, L[1] - 6)
    c.quadraticCurveTo((L[0] + R[0]) / 2, L[1] - 40, R[0] - rr, R[1] - 6)
    c.stroke()
    if (withChain) {
      // a librarian's bead chain, hanging from both temples down behind the neck
      c.fillStyle = '#e8c46a'
      c.strokeStyle = '#7a5a14'
      c.lineWidth = 3
      for (const [a, b, ctrl] of [
        [face.earLt, face.neckL, [face.earLt[0] - 40, 900]],
        [face.earRt, face.neckR, [face.earRt[0] + 40, 900]],
      ] as [Pt, Pt, Pt][]) {
        for (let t = 0; t <= 1; t += 0.03) {
          const x = (1 - t) * (1 - t) * a[0] + 2 * (1 - t) * t * ctrl[0] + t * t * (b[0] + (b === face.neckL ? 30 : -30))
          const y = (1 - t) * (1 - t) * (a[1] + 14) + 2 * (1 - t) * t * ctrl[1] + t * t * (b[1] + 40)
          c.beginPath()
          c.arc(x, y, 10, 0, Math.PI * 2)
          c.fill()
          c.stroke()
        }
      }
    }
  }

const tortoise = (c: CanvasRenderingContext2D) => {
  const g = c.createLinearGradient(250, 420, 800, 560)
  ;['#3a1d0b', '#8a4a1c', '#2a1407', '#a35d25', '#3a1d0b'].forEach((s, i) => g.addColorStop(i / 4, s))
  return g
}

const sunglasses = (c: CanvasRenderingContext2D, face: Face) => {
  const { L, R, wl, wr } = eyes(face)
  const gold = '#c9a14a'
  c.strokeStyle = gold
  c.lineCap = 'round'
  c.lineWidth = 8
  c.beginPath()
  c.moveTo(L[0] - wl * 0.7, L[1] - 30)
  c.lineTo(face.earLt[0] + 14, face.earLt[1] + 10)
  c.moveTo(R[0] + wr * 0.7, R[1] - 30)
  c.lineTo(face.earRt[0] - 14, face.earRt[1] + 10)
  c.stroke()
  for (const [p, w, s] of [
    [L, wl, -1],
    [R, wr, 1],
  ] as [Pt, number, number][]) {
    const rx = Math.max(28, w * 0.78)
    c.fillStyle = shade(c, 0, p[1] - 50, 0, p[1] + 70, ['#0e1420', '#2c3a58', '#0b0f18'])
    c.beginPath()
    c.moveTo(p[0] - rx, p[1] - 44)
    c.quadraticCurveTo(p[0], p[1] - 58, p[0] + rx, p[1] - 44)
    c.bezierCurveTo(p[0] + rx * 1.05, p[1] + 30, p[0] + s * rx * 0.3, p[1] + 86, p[0] - s * rx * 0.1, p[1] + 72)
    c.bezierCurveTo(p[0] - rx * 0.9, p[1] + 60, p[0] - rx * 1.1, p[1] + 10, p[0] - rx, p[1] - 44)
    c.closePath()
    c.fill()
    c.stroke()
    c.strokeStyle = 'rgba(255,255,255,0.5)'
    c.lineWidth = 7
    c.beginPath()
    c.moveTo(p[0] - rx * 0.6, p[1] - 20)
    c.lineTo(p[0] - rx * 0.1, p[1] + 30)
    c.stroke()
    c.strokeStyle = gold
    c.lineWidth = 8
  }
  c.beginPath()
  c.moveTo(L[0] + wl * 0.75, L[1] - 40)
  c.lineTo(R[0] - wr * 0.75, R[1] - 40)
  c.moveTo(L[0] + wl * 0.7, L[1] - 18)
  c.quadraticCurveTo((L[0] + R[0]) / 2, L[1] - 30, R[0] - wr * 0.7, R[1] - 18)
  c.stroke()
}

const heartGlasses = (c: CanvasRenderingContext2D, face: Face) => {
  const { L, R, wl, wr } = eyes(face)
  c.strokeStyle = '#d0105a'
  c.lineWidth = 10
  c.lineCap = 'round'
  c.beginPath()
  c.moveTo(L[0] - wl * 0.75, L[1] - 20)
  c.lineTo(face.earLt[0] + 14, face.earLt[1] + 10)
  c.moveTo(R[0] + wr * 0.75, R[1] - 20)
  c.lineTo(face.earRt[0] - 14, face.earRt[1] + 10)
  c.moveTo(L[0] + wl * 0.6, L[1] - 26)
  c.quadraticCurveTo((L[0] + R[0]) / 2, L[1] - 50, R[0] - wr * 0.6, R[1] - 26)
  c.stroke()
  for (const [p, w] of [
    [L, wl],
    [R, wr],
  ] as [Pt, number][]) {
    const sx = Math.max(0.3, w / 110) * 0.95
    c.save()
    c.translate(p[0], p[1] + 6)
    c.scale(sx, 1)
    c.beginPath()
    c.moveTo(0, -26)
    c.bezierCurveTo(-20, -72, -96, -60, -84, 0)
    c.bezierCurveTo(-74, 40, -20, 62, 0, 82)
    c.bezierCurveTo(20, 62, 74, 40, 84, 0)
    c.bezierCurveTo(96, -60, 20, -72, 0, -26)
    c.closePath()
    c.restore()
    c.fillStyle = 'rgba(255,70,150,0.78)'
    c.fill()
    c.stroke()
  }
}

const monocle = (c: CanvasRenderingContext2D, face: Face) => {
  const { R, wr } = eyes(face)
  const r = Math.max(30, wr * 0.68)
  c.strokeStyle = '#d8b25a'
  c.lineWidth = 5
  c.beginPath()
  c.moveTo(R[0] + r * 0.6, R[1] + 56)
  c.bezierCurveTo(R[0] + 160, 760, R[0] + 40, 900, face.neckR[0] - 60, 1060)
  c.setLineDash([10, 7])
  c.stroke()
  c.setLineDash([])
  c.fillStyle = 'rgba(220,235,255,0.18)'
  c.lineWidth = 12
  c.beginPath()
  c.ellipse(R[0], R[1], r, 68, 0, 0, Math.PI * 2)
  c.fill()
  c.stroke()
  c.strokeStyle = 'rgba(255,255,255,0.6)'
  c.lineWidth = 6
  c.beginPath()
  c.ellipse(R[0], R[1], r * 0.7, 48, 0, Math.PI * 1.1, Math.PI * 1.5)
  c.stroke()
}

/* neckwear sits on the collar, which hardly moves: the body comes from the front view */
const bowTie = (main: string, dark: string) => (c: CanvasRenderingContext2D) => {
  const x = 556
  const y = 1080
  c.strokeStyle = ink
  c.lineWidth = 6
  c.fillStyle = shade(c, x - 110, 0, x + 110, 0, [dark, main, dark, main, dark])
  c.beginPath()
  c.moveTo(x, y)
  c.bezierCurveTo(x - 50, y - 60, x - 110, y - 64, x - 112, y - 10)
  c.bezierCurveTo(x - 114, y + 44, x - 50, y + 56, x, y)
  c.bezierCurveTo(x + 50, y - 60, x + 110, y - 64, x + 112, y - 10)
  c.bezierCurveTo(x + 114, y + 44, x + 50, y + 56, x, y)
  c.fill()
  c.stroke()
  c.fillStyle = dark
  c.beginPath()
  c.roundRect(x - 24, y - 30, 48, 58, 14)
  c.fill()
  c.stroke()
}

const goldChain = (c: CanvasRenderingContext2D) => {
  c.strokeStyle = '#8a6410'
  c.lineWidth = 16
  c.beginPath()
  c.moveTo(420, 1030)
  c.bezierCurveTo(440, 1200, 670, 1200, 696, 1030)
  c.stroke()
  c.strokeStyle = '#f4cf5c'
  c.lineWidth = 10
  c.setLineDash([14, 6])
  c.stroke()
  c.setLineDash([])
  c.fillStyle = shade(c, 500, 1150, 610, 1260, ['#fff0a0', '#d9a520', '#8a6410'])
  c.strokeStyle = '#6b4a00'
  c.lineWidth = 6
  c.beginPath()
  c.arc(556, 1210, 52, 0, Math.PI * 2)
  c.fill()
  c.stroke()
  c.fillStyle = '#6b4a00'
  c.font = 'bold 46px system-ui, sans-serif'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText('OW', 556, 1212)
}

const flower = (c: CanvasRenderingContext2D) => {
  const x = 300
  const y = 1240
  c.fillStyle = '#2f8a3a'
  c.beginPath()
  c.ellipse(x - 30, y + 40, 34, 14, -0.6, 0, Math.PI * 2)
  c.ellipse(x + 34, y + 36, 34, 14, 0.6, 0, Math.PI * 2)
  c.fill()
  for (let i = 0; i < 6; i++) {
    const t = (i / 6) * Math.PI * 2
    c.fillStyle = i % 2 ? '#e23a5a' : '#f0567a'
    c.beginPath()
    c.ellipse(x + Math.cos(t) * 26, y + Math.sin(t) * 26, 30, 22, t, 0, Math.PI * 2)
    c.fill()
  }
  c.fillStyle = '#ffd24a'
  c.beginPath()
  c.arc(x, y, 16, 0, Math.PI * 2)
  c.fill()
}

const mustache = (c: CanvasRenderingContext2D, face: Face) => {
  const m = mid(face.noseBase, face.lipTop, 0.55)
  const w = dist(face.mCornerL, face.mCornerR) * 0.75
  const a = Math.atan2(face.mCornerR[1] - face.mCornerL[1], face.mCornerR[0] - face.mCornerL[0])
  c.save()
  c.translate(m[0], m[1])
  c.rotate(a)
  c.scale(w / 110, 1)
  c.fillStyle = shade(c, 0, -20, 0, 30, ['#3a2416', '#1a0f08'])
  c.beginPath()
  c.moveTo(0, -12)
  c.bezierCurveTo(-40, -34, -100, -24, -120, 10)
  c.bezierCurveTo(-140, 40, -170, 20, -160, -6)
  c.bezierCurveTo(-176, 36, -120, 56, -90, 26)
  c.bezierCurveTo(-60, 30, -20, 26, 0, 12)
  c.bezierCurveTo(20, 26, 60, 30, 90, 26)
  c.bezierCurveTo(120, 56, 176, 36, 160, -6)
  c.bezierCurveTo(170, 20, 140, 40, 120, 10)
  c.bezierCurveTo(100, -24, 40, -34, 0, -12)
  c.fill()
  c.restore()
}

const clownNose = (c: CanvasRenderingContext2D, face: Face) => {
  const p = mid(face.noseTip, face.noseBase, 0.3)
  const g = c.createRadialGradient(p[0] - 14, p[1] - 16, 6, p[0], p[1], 52)
  g.addColorStop(0, '#ff8a8a')
  g.addColorStop(0.35, '#e8131f')
  g.addColorStop(1, '#8a0008')
  c.fillStyle = g
  c.beginPath()
  c.arc(p[0], p[1], 50, 0, Math.PI * 2)
  c.fill()
  c.fillStyle = 'rgba(255,255,255,0.8)'
  c.beginPath()
  c.ellipse(p[0] - 16, p[1] - 20, 12, 8, -0.6, 0, Math.PI * 2)
  c.fill()
}

/** Surface: half his face is a machine, and it is always looking for something. */
let scanning = false
/** Speeds the robot's scan up while Surface is fetching a page. */
export function setScanning(on: boolean) {
  scanning = on
}
/** whether Surface is fetching right now (the 3D robot reads this too) */
export const isScanning = () => scanning
const robot = (c: CanvasRenderingContext2D, face: Face, now: number) => {
  const P = (n: string, dx = 0, dy = 0): Pt => [face[n][0] + dx, face[n][1] + dy]
  const brow = mid(face.browLi, face.browRi)
  const seam: Pt[] = [P('hairTop', 30, -6), P('hairlineC', 10, 0), [brow[0] + 8, brow[1] - 30], P('noseBridge', 22, 0), P('nostrilR', 18, -30), P('noseBase', 70, 16), P('mCornerR', 10, -34)]
  const outer: Pt[] = [P('jawR', -10, 0), P('earRb', -6, 0), P('earRo', -12, 0), P('earRt', -8, 0), P('templeR', 6, 0), P('hairR300', -6, 0), P('hairR200', -6, 0), P('hairTR', -4, 6)]
  const plate = [...seam, ...outer]
  const path = () => {
    c.beginPath()
    plate.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
    c.closePath()
  }
  const x0 = brow[0]
  const x1 = face.earRo[0]
  path()
  c.fillStyle = shade(c, x0, 0, x1, 0, ['#e6edf2', '#9aa7b2', '#5d6975', '#aab6c0', '#3f4952'])
  c.fill()
  c.save()
  path()
  c.clip()
  // panel lines and a top-light sheen
  c.fillStyle = shade(c, 0, 40, 0, 900, ['rgba(255,255,255,0.35)', 'rgba(255,255,255,0)', 'rgba(0,0,0,0.25)'])
  c.fillRect(x0 - 50, 0, x1 - x0 + 100, 900)
  c.strokeStyle = 'rgba(20,28,36,0.55)'
  c.lineWidth = 5
  c.beginPath()
  c.moveTo(x0, 330)
  c.lineTo(x1, 320)
  c.moveTo(face.cheekR[0] - 60, 540)
  c.lineTo(face.cheekR[0] - 30, 760)
  c.moveTo(x0 + 20, 600)
  c.lineTo(x1, 610)
  c.stroke()
  // rivets
  c.fillStyle = '#2b333b'
  for (const [x, y] of [
    [x0 + 40, 300],
    [x1 - 50, 300],
    [x0 + 60, 640],
    [x1 - 40, 640],
    [face.cheekR[0] - 50, 720],
  ] as Pt[]) {
    c.beginPath()
    c.arc(x, y, 9, 0, Math.PI * 2)
    c.fill()
  }
  c.restore()
  c.strokeStyle = '#1a2026'
  c.lineWidth = 7
  path()
  c.stroke()
  // the glowing seam where skin meets metal
  const speed = scanning ? 3 : 1
  const pulse = 0.6 + 0.4 * Math.sin((now / 300) * speed)
  c.strokeStyle = `rgba(45,226,201,${0.55 + 0.4 * pulse})`
  c.lineWidth = 5
  c.beginPath()
  seam.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
  c.stroke()
  // the machine eye
  const { R, wr } = eyes(face)
  const rx = Math.max(30, wr * 0.8)
  c.fillStyle = '#0a0f14'
  c.strokeStyle = '#2b343c'
  c.lineWidth = 10
  c.beginPath()
  c.ellipse(R[0], R[1], rx, 58, 0, 0, Math.PI * 2)
  c.fill()
  c.stroke()
  const eyeCol = scanning ? '255,176,40' : '45,226,201'
  const g = c.createRadialGradient(R[0], R[1], 2, R[0], R[1], 54)
  g.addColorStop(0, `rgba(255,255,255,${0.9 * pulse})`)
  g.addColorStop(0.25, `rgba(${eyeCol},${0.95})`)
  g.addColorStop(1, `rgba(${eyeCol},0)`)
  c.fillStyle = g
  c.beginPath()
  c.ellipse(R[0], R[1], rx * 0.85, 50, 0, 0, Math.PI * 2)
  c.fill()
  // a ring segment that spins, faster while searching
  c.strokeStyle = `rgba(${eyeCol},0.9)`
  c.lineWidth = 5
  const a0 = (now / 500) * speed
  c.beginPath()
  c.ellipse(R[0], R[1], rx * 1.25, 74, 0, a0, a0 + 1.3)
  c.stroke()
  c.beginPath()
  c.ellipse(R[0], R[1], rx * 1.25, 74, 0, a0 + Math.PI, a0 + Math.PI + 0.7)
  c.stroke()
  // the scan beam sweeping his head
  const period = scanning ? 1100 : 3200
  const t = (now % period) / period
  const y = 40 + t * 880
  const outline: Pt[] = ['hairTop', 'hairTR', 'hairR200', 'hairR300', 'templeR', 'earRt', 'earRo', 'earRb', 'jawR', 'chin', 'jawL', 'earLb', 'earLo', 'earLt', 'templeL', 'hairL300', 'hairL200', 'hairTL'].map((n) => face[n])
  c.save()
  c.beginPath()
  outline.forEach(([x, yy], i) => (i ? c.lineTo(x, yy) : c.moveTo(x, yy)))
  c.closePath()
  c.clip()
  const b = c.createLinearGradient(0, y - 60, 0, y + 8)
  b.addColorStop(0, `rgba(${eyeCol},0)`)
  b.addColorStop(0.85, `rgba(${eyeCol},0.28)`)
  b.addColorStop(1, `rgba(${eyeCol},0.9)`)
  c.fillStyle = b
  c.fillRect(0, y - 60, IMG_W, 68)
  c.restore()
}

export const ACCESSORIES: Accessory[] = [
  { id: 'cap', slot: 'hat', name: 'red cap', draw: cap('#d8232f', '#7e0d16') },
  { id: 'beanie', slot: 'hat', name: 'mustard beanie', draw: beanie },
  { id: 'tophat', slot: 'hat', name: 'top hat', draw: topHat },
  { id: 'cowboy', slot: 'hat', name: 'cowboy hat', draw: cowboy },
  { id: 'crown', slot: 'hat', name: 'crown', draw: crown },
  { id: 'party', slot: 'hat', name: 'party hat', draw: partyHat },
  { id: 'round', slot: 'eyes', name: 'round glasses', draw: glassesWith('#c9a14a', 'rgba(210,230,255,0.12)') },
  { id: 'librarian', slot: 'eyes', name: 'librarian glasses', draw: glassesWith(tortoise, 'rgba(210,230,255,0.12)', true) },
  { id: 'shades', slot: 'eyes', name: 'aviators', draw: sunglasses },
  { id: 'hearts', slot: 'eyes', name: 'heart glasses', draw: heartGlasses },
  { id: 'monocle', slot: 'eyes', name: 'monocle', draw: monocle },
  { id: 'bowtie', slot: 'neck', name: 'red bow tie', draw: bowTie('#d8232f', '#7e0d16') },
  { id: 'bowtie-wine', slot: 'neck', name: 'burgundy bow tie', draw: bowTie('#8c1d32', '#4a0c18') },
  { id: 'chain', slot: 'neck', name: 'gold chain', draw: goldChain },
  { id: 'flower', slot: 'neck', name: 'flower', draw: flower },
  { id: 'mustache', slot: 'face', name: 'mustache', draw: mustache },
  { id: 'clown', slot: 'face', name: 'clown nose', draw: clownNose },
  { id: 'robot', slot: 'face', name: 'robot half', draw: robot },
]
export const accessory = (id: string | null) => (id ? ACCESSORIES.find((a) => a.id === id) ?? null : null)

/* ------------------------------------------------------------------ looks */

export type Look = { jacket: string; tee: string; hat: string | null; eyes: string | null; neck: string | null; face: string | null }
export const DEFAULT_LOOK: Look = { jacket: 'navy', tee: 'white', hat: null, eyes: null, neck: null, face: null }
export const lookKey = (l: Look) => [l.jacket, l.tee, l.hat, l.eyes, l.neck, l.face].join('|')
/** room above the frame for the tallest hat, as a share of its height */
export const HEADROOM = 0.24
/** the look picked in the closet, worn everywhere on the portfolio */
export const LOOK_KEY = 'omar-look'
export const LOOK_EVENT = 'omar:look'
export function readLook(): Look {
  try {
    return { ...DEFAULT_LOOK, ...JSON.parse(localStorage.getItem(LOOK_KEY) ?? '{}') }
  } catch {
    return DEFAULT_LOOK
  }
}
/** true when something on him moves by itself, so the portrait must redraw every frame */
export const isLive = (l: Look) => l.face === 'robot'

/* ------------------------------------------------------------------ drawing */

const CLOTHES_FROM = 790 / IMG_H
const BLAZER_LUM = 38
const TEE_LUM = 222
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))

const textures = new Map<string, Uint8ClampedArray>()
/** A fabric's colours over the clothes rows of a w x h frame, cached. */
function texture(fab: Fabric, w: number, h: number, top: number) {
  const key = `${fab.id}:${w}x${h}`
  let t = textures.get(key)
  if (t) return t
  t = new Uint8ClampedArray(w * (h - top) * 3)
  const sx = IMG_W / w
  const sy = IMG_H / h
  for (let y = top; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = fab.pattern ? fab.pattern(x * sx, y * sy) : fab.color!
      const i = ((y - top) * w + x) * 3
      t[i] = c[0]
      t[i + 1] = c[1]
      t[i + 2] = c[2]
    }
  textures.set(key, t)
  return t
}

/** A small swatch of a fabric, for the closet's buttons. */
export function swatch(id: string, size = 64) {
  const fab = fabric(id)
  const c = document.createElement('canvas')
  c.width = c.height = size
  const x = c.getContext('2d')!
  const d = x.createImageData(size, size)
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const col = fab.pattern ? fab.pattern(300 + i * 3, 1100 + j * 3) : fab.color!
      const k = (j * size + i) * 4
      d.data[k] = col[0]
      d.data[k + 1] = col[1]
      d.data[k + 2] = col[2]
      d.data[k + 3] = 255
    }
  x.putImageData(d, 0, 0)
  return c.toDataURL()
}

/**
 * A render function for startPortrait that dresses each frame in the current look.
 * Frames are recoloured at the size they are shown, and only when the frame or the look changes.
 */
export function wardrobeRenderer(getLook: () => Look) {
  const off = document.createElement('canvas')
  const octx = off.getContext('2d', { willReadFrequently: true })!
  let lastKey = ''
  return (ctx: CanvasRenderingContext2D, img: HTMLImageElement, f: number, now: number) => {
    const look = getLook()
    const W = ctx.canvas.width
    const H = Math.round(W / PORTRAIT_RATIO)
    const top = ctx.canvas.height - H
    const key = `${f}|${W}|${lookKey(look)}`
    if (key !== lastKey) {
      lastKey = key
      if (off.width !== W || off.height !== H) {
        off.width = W
        off.height = H
      }
      octx.clearRect(0, 0, W, H)
      octx.drawImage(img, 0, 0, W, H)
      const data = octx.getImageData(0, 0, W, H)
      const p = data.data
      const from = Math.round(H * CLOTHES_FROM)
      // the cut-out left a cyan fringe on the hair and shoulder: drop it (navy is never that green)
      for (let i = 0; i < p.length; i += 4) {
        const r = p[i]
        if (p[i + 3] && p[i + 2] > r + 25 && p[i + 1] > r + 25) p[i + 3] = 0
      }
      const jacket = look.jacket === 'navy' ? null : texture(fabric(look.jacket), W, H, from)
      const tee = look.tee === 'white' ? null : texture(fabric(look.tee), W, H, from)
      const teeX0 = W * 0.3
      const teeX1 = W * 0.74
      for (let y = from; y < H; y++)
        for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4
          if (!p[i + 3]) continue
          const r = p[i]
          const g = p[i + 1]
          const b = p[i + 2]
          const lum = 0.299 * r + 0.587 * g + 0.114 * b
          const spread = Math.max(r, g, b) - Math.min(r, g, b)
          const teeW = clamp((lum - 150) / 40) * clamp((55 - spread) / 25)
          // white outside the t-shirt is a sliver of the old background: drop it
          if (teeW > 0 && (x < teeX0 || x > teeX1)) {
            p[i + 3] *= 1 - teeW
            continue
          }
          const jacketW = clamp((b - r - 6) / 22) * clamp((150 - lum) / 40)
          const t = ((y - from) * W + x) * 3
          if (jacket && jacketW > 0) {
            const k = Math.pow(lum / BLAZER_LUM, 0.85)
            p[i] = r + (clamp(jacket[t] * k, 0, 255) - r) * jacketW
            p[i + 1] = g + (clamp(jacket[t + 1] * k, 0, 255) - g) * jacketW
            p[i + 2] = b + (clamp(jacket[t + 2] * k, 0, 255) - b) * jacketW
          } else if (tee && teeW > 0) {
            const k = lum / TEE_LUM
            p[i] = r + (clamp(tee[t] * k, 0, 255) - r) * teeW
            p[i + 1] = g + (clamp(tee[t + 1] * k, 0, 255) - g) * teeW
            p[i + 2] = b + (clamp(tee[t + 2] * k, 0, 255) - b) * teeW
          }
        }
      octx.putImageData(data, 0, 0)
    }
    ctx.drawImage(off, 0, top)
    const items = [look.neck, look.face, look.eyes, look.hat].map(accessory).filter((a): a is Accessory => !!a)
    if (!items.length) return
    const face = faceAt(f)
    const s = W / IMG_W
    ctx.save()
    ctx.setTransform(s, 0, 0, s, 0, top)
    ctx.lineJoin = 'round'
    for (const a of items) {
      ctx.save()
      a.draw(ctx, face, now)
      ctx.restore()
    }
    ctx.restore()
  }
}
