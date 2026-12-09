import { useEffect, useRef, useState } from 'react'
import { omarSays } from './livingPortrait'
import { Signature, type SignatureLines } from './Signature'
import { Guide } from './guide/Guide'
import './signature.css'
import type { ApiError, Check, Level, Report } from './types'

const EXAMPLES = ['spectra-ayg.com', 'ayg-eg.com', 'masar-website-puce.vercel.app/en', 'github.com']
const HISTORY_KEY = 'surface:history'
const GROUPS: Check['group'][] = ['Search', 'Social preview', 'Structure', 'Performance', 'Security headers']
const LEVEL_TEXT: Record<Level, string> = { pass: 'Good', warn: 'Could be better', fail: 'Needs fixing', info: 'Note' }

type State =
  | { kind: 'idle' }
  | { kind: 'loading'; url: string }
  | { kind: 'error'; message: string; url: string }
  | { kind: 'done'; report: Report }

/** What Omar says in the corner. He wears the field inspector's look here: an olive field jacket. */
const OMAR: SignatureLines = {
  greet: 'Hi, I’m Omar. I built Surface. Paste any address and I’ll show you what a crawler sees.',
  idle: [
    'Tip: share a link like ?url=example.com and the check runs as soon as it opens.',
    'If the preview card comes up blank here, it will on WhatsApp and LinkedIn too.',
    'Try your own site. Most people find at least one missing tag.',
  ],
  about: [
    'Surface fetches the raw HTML the way a crawler does, before any JavaScript runs.',
    'It checks search tags, link previews, structure, speed and security headers.',
    'Nothing is stored. It reads the public page and forgets it.',
  ],
}

function readHistory(): string[] {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]')
  } catch {
    return []
  }
}

const host = (u: string) => {
  try {
    return new URL(u).host
  } catch {
    return u
  }
}

export default function App() {
  const [input, setInput] = useState('')
  const [state, setState] = useState<State>({ kind: 'idle' })
  const [history, setHistory] = useState<string[]>(readHistory)
  const controller = useRef<AbortController | null>(null)
  const resultsRef = useRef<HTMLDivElement>(null)

  async function run(raw: string) {
    const url = raw.trim()
    if (!url) {
      setState({ kind: 'error', message: 'Enter a website address to check.', url: '' })
      return
    }
    controller.current?.abort()
    const ctrl = new AbortController()
    controller.current = ctrl
    setInput(url)
    setState({ kind: 'loading', url })
    omarSays(`Fetching ${url}, the way a crawler would…`)
    const params = new URLSearchParams({ url })
    window.history.replaceState(null, '', `?${params}`)
    try {
      const res = await fetch(`/api/inspect?${params}`, { signal: ctrl.signal })
      const body = (await res.json().catch(() => null)) as Report | ApiError | null
      if (!res.ok || !body || 'error' in body) {
        setState({ kind: 'error', url, message: body && 'error' in body ? body.error : `The checker returned ${res.status}.` })
        omarSays('That one didn’t answer. Check the address and try again.')
        return
      }
      setState({ kind: 'done', report: body })
      omarSays(
        body.score >= 85
          ? `${host(body.finalUrl)} scores ${body.score}. Nicely done.`
          : body.score >= 60
            ? `${host(body.finalUrl)} scores ${body.score}. A few quick fixes below.`
            : `${host(body.finalUrl)} scores ${body.score}. Start with the red ones.`,
      )
      const next = [url, ...readHistory().filter((h) => h !== url)].slice(0, 6)
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next))
      setHistory(next)
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
      setState({ kind: 'error', url, message: 'Couldn’t reach the checker. Check your connection and try again.' })
      omarSays('I couldn’t reach the checker. Is the connection up?')
    }
  }

  // Support shareable links: /?url=example.com
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('url')
    if (q) run(q)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (state.kind === 'done') resultsRef.current?.focus()
  }, [state.kind])

  return (
    <div className="page">
      <header className="top">
        <a href="/" className="brand">
          <span className="brand-mark" aria-hidden="true" />
          Surface
        </a>
        <a className="top-link" href="https://github.com/odxdx/surface" target="_blank" rel="noreferrer">
          Source on GitHub
        </a>
      </header>

      <section className="intro">
        <h1>See what search engines and link previews see.</h1>
        <p>
          Paste any public address. Surface fetches the raw HTML the way a crawler does and checks titles, previews,
          structure, speed and security headers.
        </p>
        <form
          className="search"
          onSubmit={(e) => {
            e.preventDefault()
            run(input)
          }}
        >
          <label htmlFor="url" className="sr-only">
            Website address
          </label>
          <input
            id="url"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="example.com"
            inputMode="url"
            autoComplete="url"
            spellCheck={false}
            autoCapitalize="off"
          />
          <button type="submit" disabled={state.kind === 'loading'}>
            {state.kind === 'loading' ? 'Checking…' : 'Check site'}
          </button>
        </form>
        <div className="suggest">
          <span>{history.length ? 'Recent:' : 'Try:'}</span>
          {(history.length ? history : EXAMPLES).map((e) => (
            <button key={e} className="pill" onClick={() => run(e)}>
              {e}
            </button>
          ))}
          {history.length > 0 && (
            <button
              className="pill pill-quiet"
              onClick={() => {
                localStorage.removeItem(HISTORY_KEY)
                setHistory([])
              }}
            >
              Clear
            </button>
          )}
        </div>
      </section>

      <main aria-live="polite" aria-busy={state.kind === 'loading'}>
        {state.kind === 'idle' && <Empty />}
        {state.kind === 'loading' && <Loading url={state.url} />}
        {state.kind === 'error' && (
          <div className="error" role="alert">
            <h2>Couldn’t check {state.url ? host(state.url.includes('://') ? state.url : `https://${state.url}`) : 'that'}</h2>
            <p>{state.message}</p>
            {state.url && (
              <button className="ghost" onClick={() => run(state.url)}>
                Try again
              </button>
            )}
          </div>
        )}
        {state.kind === 'done' && (
          <div ref={resultsRef} tabIndex={-1} className="results-wrap">
            <Results report={state.report} />
          </div>
        )}
      </main>

      <footer className="foot">
        Built by{' '}
        <a href="https://github.com/odxdx" target="_blank" rel="noreferrer">
          Omar Waleed
        </a>
        . Surface only reads public pages and never stores what it fetches.
      </footer>
      <Signature lines={OMAR} profile="https://github.com/odxdx" />
      <Guide />
    </div>
  )
}

function Empty() {
  return (
    <div className="empty">
      <div>
        <h2>What gets checked</h2>
        <ul>
          <li><b>Search</b> title, description, canonical, indexing, favicon</li>
          <li><b>Social preview</b> Open Graph tags, preview image, X card</li>
          <li><b>Structure</b> headings, language, mobile viewport, image alt text</li>
          <li><b>Performance</b> response time, redirects, HTML weight</li>
          <li><b>Security headers</b> HTTPS, HSTS, CSP, framing and more</li>
        </ul>
      </div>
      <p className="muted">
        Surface reads the HTML your server sends, before any JavaScript runs. That is what most link previews and many
        crawlers see, so a site that looks perfect in your browser can still come up blank here.
      </p>
    </div>
  )
}

function Loading({ url }: { url: string }) {
  return (
    <div className="loading">
      <p>
        Fetching <span className="mono">{url}</span>…
      </p>
      <div className="skeleton-grid" aria-hidden="true">
        <div className="sk sk-tall" />
        <div className="sk-col">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="sk sk-row" />
          ))}
        </div>
      </div>
    </div>
  )
}

function scoreWord(score: number) {
  if (score >= 85) return 'In good shape'
  if (score >= 60) return 'A few things to fix'
  return 'Needs attention'
}

function Results({ report }: { report: Report }) {
  const counts = report.checks.reduce(
    (acc, c) => ({ ...acc, [c.level]: (acc[c.level] ?? 0) + 1 }),
    {} as Partial<Record<Level, number>>,
  )
  const { meta } = report
  const title = meta.ogTitle ?? meta.title ?? host(report.finalUrl)
  const desc = meta.ogDescription ?? meta.description

  return (
    <div className="results">
      <aside className="summary">
        <div className="score" style={{ ['--p' as string]: report.score }}>
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="52" className="ring-bg" />
            <circle cx="60" cy="60" r="52" className="ring" pathLength={100} />
          </svg>
          <div>
            <strong>{report.score}</strong>
            <span>/100</span>
          </div>
        </div>
        <h2>{scoreWord(report.score)}</h2>
        <p className="mono final">{report.finalUrl}</p>
        <ul className="counts">
          <li className="lv-pass">{counts.pass ?? 0} good</li>
          <li className="lv-warn">{counts.warn ?? 0} could be better</li>
          <li className="lv-fail">{counts.fail ?? 0} need fixing</li>
        </ul>
        <dl className="vitals">
          <dt>Status</dt>
          <dd>{report.status}</dd>
          <dt>Response</dt>
          <dd>{report.timeMs} ms</dd>
          <dt>HTML</dt>
          <dd>{(report.bytes / 1024).toFixed(0)} KB</dd>
          <dt>Links</dt>
          <dd>
            {report.links.internal} internal, {report.links.external} external
          </dd>
        </dl>

        <h3 className="mini">Shared link preview</h3>
        <div className="preview-card">
          {meta.ogImage ? (
            <img src={meta.ogImage} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.display = 'none')} />
          ) : (
            <div className="no-image">No preview image</div>
          )}
          <div className="preview-text">
            <span className="preview-host">{meta.ogSiteName ?? host(report.finalUrl)}</span>
            <strong>{title}</strong>
            {desc && <span>{desc}</span>}
          </div>
        </div>

        <h3 className="mini">Search result</h3>
        <div className="serp">
          <span className="serp-url">{report.finalUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')}</span>
          <strong>{meta.title ?? host(report.finalUrl)}</strong>
          <span>{meta.description ?? 'No description, so the search engine picks text from the page.'}</span>
        </div>
      </aside>

      <section className="checks" aria-label="Checks">
        {GROUPS.map((g) => {
          const items = report.checks.filter((c) => c.group === g)
          if (!items.length) return null
          return (
            <div key={g} className="group">
              <h3>{g}</h3>
              <ul>
                {items.map((c) => (
                  <li key={c.id} className={`check lv-${c.level}`}>
                    <span className="badge" aria-label={LEVEL_TEXT[c.level]} title={LEVEL_TEXT[c.level]} />
                    <div>
                      <strong>{c.label}</strong>
                      <p>{c.detail}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )
        })}

        {report.redirects.length > 0 && (
          <div className="group">
            <h3>Redirects</h3>
            <ol className="redirects">
              {report.redirects.map((r) => (
                <li key={r.url} className="mono">
                  {r.status} {r.url}
                </li>
              ))}
              <li className="mono">
                {report.status} {report.finalUrl}
              </li>
            </ol>
          </div>
        )}

        <div className="group">
          <h3>Heading outline</h3>
          {report.headings.length ? (
            <ul className="outline">
              {report.headings.map((h, i) => (
                <li key={i} style={{ paddingLeft: `${(h.level - 1) * 1.1}rem` }}>
                  <span className="mono tag">h{h.level}</span> {h.text}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No h1–h3 headings in the raw HTML.</p>
          )}
        </div>

        <div className="group">
          <h3>Response headers</h3>
          <table className="headers">
            <tbody>
              {Object.entries(report.headers).map(([k, v]) => (
                <tr key={k}>
                  <th scope="row" className="mono">
                    {k}
                  </th>
                  <td className="mono">{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small">Checked {new Date(report.checkedAt).toLocaleString()}</p>
      </section>
    </div>
  )
}
