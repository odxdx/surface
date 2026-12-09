import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { mouthFor, OMAR_SAY_EVENT, startPortrait } from './livingPortrait'

/**
 * Omar's signature: a small living portrait in the corner that says who built the tool, greets you,
 * gives a tip when you pause, explains the tool on hover, and reacts to what you do (omarSays in livingPortrait.ts).
 * The same component lives in Skillshelf and Surface, each with its own lines and its own frame sheet
 * in public/me3d (rendered by ../hero-motion, a different outfit per site).
 */
export type SignatureLines = {
  /** said once per visit, a moment after the page opens */
  greet: string
  /** tips, one after a long pause */
  idle: string[]
  /** what the tool does, on hover or tap */
  about: string[]
}

const MUTE_KEY = 'omar-signature-muted'
const GREETED_KEY = 'omar-signature-greeted'
const IDLE_MS = 14000

export function Signature({ lines, profile }: { lines: SignatureLines; profile: string }) {
  const me = useRef<HTMLButtonElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const mouthTarget = useRef(0)
  const [line, setLine] = useState<{
    text: string
    kind: 'note' | 'about'
  } | null>(null)
  const [count, setCount] = useState(0)
  const [muted, setMuted] = useState(() => localStorage.getItem(MUTE_KEY) === '1')
  const mutedRef = useRef(muted)
  const hide = useRef(0)
  const turns = useRef({ idle: 0, about: 0 })

  const say = (text: string, kind: 'note' | 'about' = 'note', force = false) => {
    if (mutedRef.current && !force) return
    setCount(window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 999 : 0)
    setLine({ text, kind })
    clearTimeout(hide.current)
    hide.current = window.setTimeout(() => setLine(null), 3200 + text.length * 45)
  }
  const sayRef = useRef(say)
  useLayoutEffect(() => {
    sayRef.current = say
  })

  /* the living portrait, turning toward the pointer */
  useEffect(() => {
    const cv = canvas.current
    const el = me.current
    if (!cv || !el) return
    return startPortrait({ canvas: cv, anchor: el, base: '/me3d/', mouth: () => mouthTarget.current })
  }, [])

  /* typewriter, and the mouth follows the letter being typed */
  useEffect(() => {
    if (!line) return
    const id = setInterval(() => setCount((c) => (c >= line.text.length ? (clearInterval(id), c) : c + 1)), 26)
    return () => clearInterval(id)
  }, [line])
  const typed = line ? line.text.slice(0, count) : ''
  const talking = !!line && typed.length < line.text.length
  useEffect(() => {
    mouthTarget.current = talking ? mouthFor(line!.text[count - 1] ?? ' ') : 0
  }, [talking, line, count])

  /* hello once per visit; a tip after a long pause; whatever the app asks him to say */
  useEffect(() => {
    const greet = window.setTimeout(() => {
      if (sessionStorage.getItem(GREETED_KEY)) return
      sessionStorage.setItem(GREETED_KEY, '1')
      sayRef.current(lines.greet)
    }, 2200)
    let idle = 0
    const reset = () => {
      clearTimeout(idle)
      idle = window.setTimeout(() => {
        const n = turns.current.idle++
        sayRef.current(lines.idle[n % lines.idle.length])
      }, IDLE_MS)
    }
    reset()
    const evs = ['pointermove', 'keydown', 'scroll', 'touchstart'] as const
    evs.forEach((e) => window.addEventListener(e, reset, { passive: true }))
    const onSay = (e: Event) => sayRef.current((e as CustomEvent<string>).detail)
    window.addEventListener(OMAR_SAY_EVENT, onSay)
    return () => {
      clearTimeout(greet)
      clearTimeout(idle)
      evs.forEach((e) => window.removeEventListener(e, reset))
      window.removeEventListener(OMAR_SAY_EVENT, onSay)
    }
  }, [lines])

  const about = () => {
    const n = turns.current.about++
    say(lines.about[n % lines.about.length], 'about', true)
  }
  const mute = () => {
    localStorage.setItem(MUTE_KEY, '1')
    mutedRef.current = true
    setMuted(true)
    setLine(null)
  }
  const unmute = () => {
    localStorage.removeItem(MUTE_KEY)
    mutedRef.current = false
    setMuted(false)
  }

  return (
    <aside className={`sig${talking ? ' talking' : ''}`} aria-label="Omar Waleed, who built this tool">
      {line && (
        <div className={`sig-bubble sig-${line.kind}`} role="status">
          <p>
            {typed}
            {talking && <span className="sig-caret" aria-hidden="true" />}
          </p>
          <button className="sig-x" onClick={mute} aria-label="Stop the notes" title="Stop the notes">
            ×
          </button>
        </div>
      )}
      <div className="sig-body">
        <button
          ref={me}
          className="sig-me"
          onPointerEnter={(e) => e.pointerType === 'mouse' && !line && about()}
          onClick={() => {
            if (muted) unmute()
            about()
          }}
          aria-label={muted ? 'Omar. Notes are off; click to turn them back on' : 'Omar. Click for a note about this tool'}
        >
          <span className="sig-card" aria-hidden="true" />
          <canvas ref={canvas} className="sig-canvas" aria-hidden="true" />
        </button>
        <a className="sig-name" href={profile} target="_blank" rel="noreferrer">
          Built by Omar
        </a>
      </div>
    </aside>
  )
}
