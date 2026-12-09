import { useEffect, useRef, useState } from 'react'
import { isMuted, ping, setMuted } from './pings'
import { HELLO, LINES, type Line } from './lines'
import type { Scout } from './scout3d'
import './guide.css'

const HELLO_KEY = 'surface-guide-hello'
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Scout, the crawler robot in the bottom-left corner. The 3D (three.js) loads only once the page
 * is idle, so it never slows the first paint. Click him for a line; the speaker button mutes the pings.
 */
export function Guide() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const scout = useRef<Scout | null>(null)
  const talkUntil = useRef(0)
  const turn = useRef(0)
  const hide = useRef(0)
  const [line, setLine] = useState<Line | null>(null)
  const [muted, setMute] = useState(isMuted)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let gone = false
    const start = () =>
      import('./scout3d')
        .then(({ startScout }) => {
          if (gone || !canvas.current || !btn.current) return
          scout.current = startScout({
            canvas: canvas.current,
            anchor: btn.current,
            reducedMotion: reduced(),
            mouth: () => {
              const now = performance.now()
              return now < talkUntil.current ? 0.5 + 0.5 * Math.sin(now / 55) : 0
            },
          })
        })
        .catch(() => setFailed(true))
    const ric = 'requestIdleCallback' in window
    const id = ric ? window.requestIdleCallback(start, { timeout: 2500 }) : window.setTimeout(start, 1200)
    return () => {
      gone = true
      if (ric) window.cancelIdleCallback(id)
      else clearTimeout(id)
      scout.current?.dispose()
      scout.current = null
      clearTimeout(hide.current)
    }
  }, [])

  const say = (l: Line) => {
    setLine(l)
    ping(l.text)
    talkUntil.current = performance.now() + Math.min(2200, 500 + l.text.length * 30)
    clearTimeout(hide.current)
    hide.current = window.setTimeout(() => setLine(null), 3500 + l.text.length * 50)
  }
  const next = () => {
    if (!sessionStorage.getItem(HELLO_KEY)) {
      sessionStorage.setItem(HELLO_KEY, '1')
      return HELLO
    }
    return LINES[turn.current++ % LINES.length]
  }

  return (
    <aside className="guide" aria-label="Scout, the Surface guide">
      {line && (
        <div className="guide-bubble" role="status" lang={line.lang} dir="auto">
          {line.text}
        </div>
      )}
      <div className="guide-row">
        <button
          ref={btn}
          className="guide-me"
          onPointerEnter={(e) => {
            if (e.pointerType === 'mouse' && !sessionStorage.getItem(HELLO_KEY)) say(next())
          }}
          onClick={() => {
            scout.current?.poke()
            say(next())
          }}
          aria-label="Scout the crawler robot. Click for a line."
        >
          {failed ? <span className="guide-fallback" aria-hidden="true">🔍</span> : <canvas ref={canvas} aria-hidden="true" />}
        </button>
        <button
          className="guide-mute"
          onClick={() => {
            setMuted(!muted)
            setMute(!muted)
          }}
          aria-pressed={muted}
          aria-label={muted ? 'Turn Scout’s sounds on' : 'Mute Scout’s sounds'}
          title={muted ? 'Sounds off' : 'Sounds on'}
        >
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
            <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
            {muted ? (
              <path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            ) : (
              <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
            )}
          </svg>
        </button>
      </div>
    </aside>
  )
}
