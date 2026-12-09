/**
 * The living portrait of Omar: plays a frame sheet rendered by the Remotion project in
 * ../hero-motion (a face-morph of three portrait views) on a canvas.
 *
 * Sheet layout (f00.webp .. f74.webp):
 *   f00-f32  head turn, from looking at his left to his right (f16 faces you)
 *   f33-f40  facing you, mouth closed to open
 *   f41-f74  blinks at every second head angle: 41 + 2a is half shut, +1 shut, for turn frame 2a
 *
 * The same file is copied into Skillshelf and Surface; keep the copies in step.
 */
const TURN_N = 33
const FRONT = 16
const TALK0 = 33
const TALK_N = 8
const BLINK0 = 41
const FRAME_COUNT = 75
/** width / height of every frame */
export const PORTRAIT_RATIO = 544 / 770

/** Event the signature listens for: makes Omar say something about what just happened. */
export const OMAR_SAY_EVENT = 'omar:say'
/** Make Omar say something, from anywhere in the app. */
export function omarSays(text: string) {
  window.dispatchEvent(new CustomEvent(OMAR_SAY_EVENT, { detail: text }))
}

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const turnFrame = (t: number) => Math.round(((clamp(t, -1, 1) + 1) / 2) * (TURN_N - 1))

/** How open the mouth is for a letter, 0..1. A rough viseme map, enough to read as speech. */
export function mouthFor(ch: string) {
  const c = ch.toLowerCase()
  if ('ao'.includes(c)) return 1
  if ('ei'.includes(c)) return 0.75
  if ('uy'.includes(c)) return 0.5
  if ('mbp'.includes(c)) return 0.05
  if (/[a-z0-9’']/.test(c)) return 0.3
  // Egyptian Arabic: long vowels open wide, the rest a little
  if ('اآأإىو'.includes(c)) return 0.9
  if ('ي'.includes(c)) return 0.6
  if ('مبف'.includes(c)) return 0.05
  if (/[؀-ۿ]/.test(c)) return 0.35
  return 0
}

type Options = {
  canvas: HTMLCanvasElement
  /** element whose centre the head turns around, and which gets --px / --py for parallax */
  anchor: HTMLElement
  /** folder holding f00.webp .. f74.webp, with a trailing slash */
  base: string
  /** current mouth target 0..1, read every frame (0 = not talking) */
  mouth: () => number
  /** empty room above the frame, as a share of its height, for hats. Default 0. */
  headroom?: number
  /** draws frame `f` (in place of a plain drawImage): clothes, accessories. See wardrobe.ts. */
  render?: (ctx: CanvasRenderingContext2D, img: HTMLImageElement, f: number, now: number) => void
  /** changes whenever the drawing would change (a new look): forces a redraw */
  look?: () => string
  /** redraw every frame, for animated looks */
  live?: () => boolean
}

/** Starts the portrait. Returns a function that stops it. */
export function startPortrait({ canvas: cv, anchor: el, base, mouth: mouthTarget, headroom = 0, render, look, live }: Options) {
  const ctx = cv.getContext('2d')!
  const touch = window.matchMedia('(hover: none)').matches
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  let drawn = -1
  let drawnLook = ''
  cv.style.aspectRatio = `${PORTRAIT_RATIO} / ${1 + headroom}`
  let target = 0
  let turn = 0
  let mouth = 0
  let raf = 0
  let blinkAt = performance.now() + 2500
  let blinkFrom = -1
  let last = performance.now()
  const start = last

  /* the facing-you frame first; the rest once the page has loaded, nearest angles first */
  const frames: HTMLImageElement[] = []
  const get = (i: number) => {
    const im = new Image()
    im.decoding = 'async'
    im.onload = () => (drawn = -1)
    im.src = `${base}f${String(i).padStart(2, '0')}.webp`
    frames[i] = im
  }
  get(FRONT)
  const rest = () => {
    const order = Array.from({ length: FRAME_COUNT }, (_, i) => i).filter((i) => i !== FRONT)
    const rank = (i: number) => (i < TURN_N ? Math.abs(i - FRONT) : 100 + i)
    order.sort((a, b) => rank(a) - rank(b)).forEach(get)
  }
  if (document.readyState === 'complete') rest()
  else window.addEventListener('load', rest, { once: true })

  // The backing store only grows. Resizing it while the element shrinks (on scroll, say) would
  // clear and re-upload the canvas every frame.
  let sized = 0
  const size = () => {
    const w = Math.round(cv.getBoundingClientRect().width * Math.min(2, window.devicePixelRatio || 1))
    if (w > 0 && w > sized + 2) {
      sized = w
      cv.width = w
      cv.height = Math.round((w / PORTRAIT_RATIO) * (1 + headroom))
      drawn = -1
    }
  }
  const ready = (i: number) => !!frames[i]?.complete && frames[i].naturalWidth > 0
  // a frame that has not arrived yet falls back to the nearest head angle that has, never a jump to front
  const nearestTurn = (i: number) => {
    for (let d = 0; d < TURN_N; d++) {
      if (ready(i - d)) return i - d
      if (ready(i + d)) return i + d
    }
    return -1
  }

  const tick = (now: number) => {
    raf = requestAnimationFrame(tick)
    const dt = Math.min(64, now - last)
    last = now
    // frame-rate independent easing: k is the share of the way covered per 60 fps frame
    const ease = (k: number) => 1 - Math.pow(1 - k, dt / 16.7)
    size()
    if (still) target = 0
    // no pointer to follow on a phone: look around slowly on his own
    else if (touch) target = Math.sin((now - start) / 2300) * 0.7 * Math.sin((now - start) / 5100 + 1)
    const m = mouthTarget()
    const speaking = m > 0 || mouth > 0.05
    // turn to face the visitor while talking; the talking frames face front
    turn += ((speaking ? 0 : target) - turn) * ease(speaking ? 0.2 : 0.085)
    mouth += (m - mouth) * ease(0.45)

    const head = turnFrame(turn)
    let f = head
    if (speaking && head === FRONT) {
      f = TALK0 + Math.round(clamp(mouth) * (TALK_N - 1))
    } else if (!still && !speaking) {
      // blink wherever he is looking: half shut, shut, half shut, about 170 ms
      if (blinkFrom < 0 && now > blinkAt) blinkFrom = now
      if (blinkFrom >= 0) {
        const t = now - blinkFrom
        const a = Math.round(head / 2)
        if (t < 45) f = BLINK0 + a * 2
        else if (t < 115) f = BLINK0 + a * 2 + 1
        else if (t < 170) f = BLINK0 + a * 2
        else {
          blinkFrom = -1
          // now and then a quick double blink
          blinkAt = now + (Math.random() < 0.2 ? 220 : 2600 + Math.random() * 3400)
        }
      }
    }
    if (!ready(f)) f = nearestTurn(head)
    if (f < 0) return
    const key = look?.() ?? ''
    if (f === drawn && key === drawnLook && !live?.()) return
    drawn = f
    drawnLook = key
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, cv.width, cv.height)
    if (render) render(ctx, frames[f], f, now)
    else ctx.drawImage(frames[f], 0, cv.height - cv.width / PORTRAIT_RATIO, cv.width, cv.width / PORTRAIT_RATIO)
  }
  raf = requestAnimationFrame(tick)

  const move = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    const r = el.getBoundingClientRect()
    const dx = (e.clientX - (r.left + r.width / 2)) / Math.max(180, window.innerWidth / 2.6)
    const dy = (e.clientY - (r.top + r.height * 0.3)) / Math.max(160, window.innerHeight / 2)
    target = clamp(dx, -1, 1)
    el.style.setProperty('--px', clamp(dx, -1, 1).toFixed(3))
    el.style.setProperty('--py', clamp(dy, -1, 1).toFixed(3))
  }
  const leave = () => {
    target = 0
    el.style.setProperty('--px', '0')
    el.style.setProperty('--py', '0')
  }
  window.addEventListener('pointermove', move, { passive: true })
  document.documentElement.addEventListener('pointerleave', leave)
  return () => {
    cancelAnimationFrame(raf)
    window.removeEventListener('pointermove', move)
    document.documentElement.removeEventListener('pointerleave', leave)
  }
}
