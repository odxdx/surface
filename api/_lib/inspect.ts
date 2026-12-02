import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { parse } from 'node-html-parser'
import type { Check, Report } from '../../src/types.js'

const TIMEOUT_MS = 8000
const MAX_BYTES = 3_000_000
const MAX_REDIRECTS = 5
const UA = 'SurfaceBot/1.0 (+https://github.com/odxdx/surface)'

export class InspectError extends Error {
  code: string
  status: number
  constructor(code: string, message: string, status = 400) {
    super(message)
    this.code = code
    this.status = status
  }
}

/** Turns "example.com" into "https://example.com/" and rejects anything that is not http(s). */
export function normaliseUrl(input: unknown): URL {
  if (typeof input !== 'string' || !input.trim()) {
    throw new InspectError('missing_url', 'Enter a website address to check.')
  }
  let raw = input.trim()
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = `https://${raw}`
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new InspectError('bad_url', 'That doesn’t look like a web address. Try something like example.com.')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new InspectError('bad_protocol', 'Only http and https addresses can be checked.')
  }
  if (url.username || url.password) {
    throw new InspectError('bad_url', 'Addresses with a username or password can’t be checked.')
  }
  return url
}

function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase()
    if (v === '::1' || v === '::') return true
    if (v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80')) return true
    const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
    return mapped ? isPrivateAddress(mapped[1]) : false
  }
  const [a, b] = ip.split('.').map(Number)
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  )
}

/** Blocks requests to localhost and private networks so the API can't be used to probe internal services. */
async function assertPublicHost(url: URL) {
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal')) {
    throw new InspectError('private_host', 'Local and private addresses can’t be checked.')
  }
  let addresses: { address: string }[]
  try {
    addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true })
  } catch {
    throw new InspectError('dns', `Couldn’t find a server for ${host}. Check the spelling.`, 422)
  }
  if (addresses.some((a) => isPrivateAddress(a.address))) {
    throw new InspectError('private_host', 'Local and private addresses can’t be checked.')
  }
}

async function readCapped(res: Response): Promise<{ text: string; bytes: number }> {
  if (!res.body) return { text: '', bytes: 0 }
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let bytes = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    bytes += value.byteLength
    if (bytes > MAX_BYTES) {
      await reader.cancel()
      break
    }
    chunks.push(value)
  }
  return { text: new TextDecoder().decode(Buffer.concat(chunks)), bytes }
}

async function fetchFollowing(start: URL) {
  const redirects: { url: string; status: number }[] = []
  let current = start
  const began = performance.now()
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicHost(current)
    let res: Response
    try {
      res = await fetch(current, {
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5' },
      })
    } catch (e) {
      const timedOut = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')
      throw new InspectError(
        timedOut ? 'timeout' : 'unreachable',
        timedOut
          ? `${current.hostname} didn’t answer within ${TIMEOUT_MS / 1000} seconds.`
          : `Couldn’t connect to ${current.hostname}. The site may be down or blocking automated requests.`,
        502,
      )
    }
    const location = res.headers.get('location')
    if (res.status >= 300 && res.status < 400 && location) {
      redirects.push({ url: current.href, status: res.status })
      current = new URL(location, current)
      continue
    }
    const { text, bytes } = await readCapped(res)
    return { res, html: text, bytes, finalUrl: current, redirects, timeMs: Math.round(performance.now() - began) }
  }
  throw new InspectError('redirect_loop', `Stopped after ${MAX_REDIRECTS} redirects. The site may be stuck in a loop.`, 502)
}

const clean = (s: string | undefined | null) => (s ? s.replace(/\s+/g, ' ').trim() || null : null)

export async function inspect(input: unknown): Promise<Report> {
  const url = normaliseUrl(input)
  const { res, html, bytes, finalUrl, redirects, timeMs } = await fetchFollowing(url)
  const contentType = res.headers.get('content-type') ?? ''

  if (!contentType.includes('html')) {
    throw new InspectError(
      'not_html',
      `That address returned ${contentType || 'an unknown file type'}, not a web page.`,
      422,
    )
  }

  const doc = parse(html, { blockTextElements: { script: false, style: false, noscript: false } })
  const metaBy = (attr: 'name' | 'property', key: string) =>
    clean(doc.querySelector(`meta[${attr}="${key}"]`)?.getAttribute('content'))
  const abs = (href: string | null | undefined) => {
    if (!href) return null
    try {
      return new URL(href, finalUrl).href
    } catch {
      return null
    }
  }

  const meta: Report['meta'] = {
    title: clean(doc.querySelector('title')?.text),
    description: metaBy('name', 'description'),
    canonical: abs(doc.querySelector('link[rel="canonical"]')?.getAttribute('href')),
    lang: clean(doc.querySelector('html')?.getAttribute('lang')),
    viewport: metaBy('name', 'viewport'),
    robots: metaBy('name', 'robots'),
    favicon: abs(
      doc.querySelector('link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]')?.getAttribute('href'),
    ),
    ogTitle: metaBy('property', 'og:title'),
    ogDescription: metaBy('property', 'og:description'),
    ogImage: abs(metaBy('property', 'og:image')),
    ogSiteName: metaBy('property', 'og:site_name'),
    twitterCard: metaBy('name', 'twitter:card'),
  }

  const headings = doc
    .querySelectorAll('h1, h2, h3')
    .map((h) => ({ level: Number(h.tagName[1]), text: clean(h.text) ?? '' }))
    .filter((h) => h.text)
    .slice(0, 40)

  const imgs = doc.querySelectorAll('img')
  const images = { total: imgs.length, missingAlt: imgs.filter((i) => i.getAttribute('alt') === undefined).length }

  let internal = 0
  let external = 0
  for (const a of doc.querySelectorAll('a[href]')) {
    const href = abs(a.getAttribute('href'))
    if (!href || !href.startsWith('http')) continue
    if (new URL(href).hostname === finalUrl.hostname) internal++
    else external++
  }

  const wanted = [
    'server',
    'content-type',
    'cache-control',
    'strict-transport-security',
    'content-security-policy',
    'x-content-type-options',
    'x-frame-options',
    'referrer-policy',
    'permissions-policy',
    'x-powered-by',
  ]
  const headers: Record<string, string> = {}
  for (const h of wanted) {
    const v = res.headers.get(h)
    if (v) headers[h] = v.length > 300 ? `${v.slice(0, 300)}…` : v
  }

  const h1Count = headings.filter((h) => h.level === 1).length
  const scriptOnly = !meta.title && doc.querySelectorAll('script').length > 0 && (clean(doc.querySelector('body')?.text)?.length ?? 0) < 50

  const checks: Check[] = []
  const add = (c: Check) => checks.push(c)

  add({
    id: 'status',
    group: 'Performance',
    label: 'Page responds',
    level: res.status < 400 ? 'pass' : 'fail',
    detail: `HTTP ${res.status}${redirects.length ? ` after ${redirects.length} redirect${redirects.length > 1 ? 's' : ''}` : ''}.`,
  })
  add({
    id: 'speed',
    group: 'Performance',
    label: 'Server response time',
    level: timeMs < 800 ? 'pass' : timeMs < 2000 ? 'warn' : 'fail',
    detail: `The HTML arrived in ${timeMs} ms${timeMs >= 800 ? '. Under 800 ms feels instant to visitors.' : '.'}`,
  })
  add({
    id: 'weight',
    group: 'Performance',
    label: 'HTML size',
    level: bytes < 300_000 ? 'pass' : 'warn',
    detail: `${(bytes / 1024).toFixed(0)} KB of HTML${bytes >= 300_000 ? '. That is heavy before images and scripts even load.' : '.'}`,
  })
  add({
    id: 'https',
    group: 'Security headers',
    label: 'Served over HTTPS',
    level: finalUrl.protocol === 'https:' ? 'pass' : 'fail',
    detail: finalUrl.protocol === 'https:' ? 'The final address uses HTTPS.' : 'The page ends up on plain HTTP. Browsers mark it “Not secure”.',
  })

  if (scriptOnly) {
    add({
      id: 'spa',
      group: 'Search',
      label: 'Content is in the HTML',
      level: 'warn',
      detail:
        'The HTML is almost empty and builds itself with JavaScript. Link previews and some crawlers will only see what is in the raw HTML.',
    })
  }

  const tl = meta.title?.length ?? 0
  add({
    id: 'title',
    group: 'Search',
    label: 'Page title',
    level: !tl ? 'fail' : tl < 15 || tl > 65 ? 'warn' : 'pass',
    detail: !tl
      ? 'No <title>. Search results and browser tabs will show the bare address.'
      : `${tl} characters${tl < 15 ? ', a little short to describe the page' : tl > 65 ? ', likely cut off in search results (aim for 15–65)' : ''}.`,
  })
  const dl = meta.description?.length ?? 0
  add({
    id: 'description',
    group: 'Search',
    label: 'Meta description',
    level: !dl ? 'fail' : dl < 50 || dl > 165 ? 'warn' : 'pass',
    detail: !dl
      ? 'Missing. Search engines will pick a random snippet from the page instead.'
      : `${dl} characters${dl < 50 ? ', too short to be useful' : dl > 165 ? ', will be truncated (aim for 50–165)' : ''}.`,
  })
  add({
    id: 'h1',
    group: 'Structure',
    label: 'One main heading',
    level: h1Count === 1 ? 'pass' : 'warn',
    detail:
      h1Count === 1 ? 'Exactly one <h1>.' : h1Count === 0 ? 'No <h1> in the HTML.' : `${h1Count} <h1> elements. One clear main heading is easier to scan.`,
  })
  add({
    id: 'lang',
    group: 'Structure',
    label: 'Language declared',
    level: meta.lang ? 'pass' : 'warn',
    detail: meta.lang ? `lang="${meta.lang}"` : 'No lang attribute on <html>. Screen readers may read the page in the wrong voice.',
  })
  add({
    id: 'viewport',
    group: 'Structure',
    label: 'Mobile viewport',
    level: meta.viewport ? 'pass' : 'fail',
    detail: meta.viewport ? meta.viewport : 'No viewport meta tag. Phones will render a zoomed-out desktop page.',
  })
  add({
    id: 'alt',
    group: 'Structure',
    label: 'Images have alt text',
    level: images.total === 0 ? 'info' : images.missingAlt === 0 ? 'pass' : 'warn',
    detail:
      images.total === 0
        ? 'No <img> tags in the raw HTML.'
        : images.missingAlt === 0
          ? `All ${images.total} images have an alt attribute.`
          : `${images.missingAlt} of ${images.total} images have no alt attribute.`,
  })
  add({
    id: 'canonical',
    group: 'Search',
    label: 'Canonical URL',
    level: meta.canonical ? 'pass' : 'warn',
    detail: meta.canonical ?? 'Not set. Helps search engines pick one address when the page is reachable from several.',
  })
  if (meta.robots && /noindex/i.test(meta.robots)) {
    add({ id: 'robots', group: 'Search', label: 'Indexing allowed', level: 'fail', detail: `robots says "${meta.robots}". This page asks to stay out of search results.` })
  }
  add({
    id: 'favicon',
    group: 'Search',
    label: 'Favicon',
    level: meta.favicon ? 'pass' : 'warn',
    detail: meta.favicon ? 'Declared in the HTML.' : 'No icon link in the HTML. Browsers will try /favicon.ico.',
  })
  add({
    id: 'og',
    group: 'Social preview',
    label: 'Open Graph title and description',
    level: meta.ogTitle && meta.ogDescription ? 'pass' : meta.ogTitle || meta.ogDescription ? 'warn' : 'fail',
    detail:
      meta.ogTitle && meta.ogDescription
        ? 'Both set, so shared links get a proper headline and summary.'
        : 'Missing og:title or og:description. Apps will guess from the page title.',
  })
  add({
    id: 'ogimage',
    group: 'Social preview',
    label: 'Preview image',
    level: meta.ogImage ? 'pass' : 'fail',
    detail: meta.ogImage ? 'og:image is set.' : 'No og:image. Shared links will appear as plain text with no picture.',
  })
  add({
    id: 'twitter',
    group: 'Social preview',
    label: 'Large card on X',
    level: meta.twitterCard ? 'pass' : 'info',
    detail: meta.twitterCard ? `twitter:card is "${meta.twitterCard}".` : 'No twitter:card tag. X falls back to a small preview.',
  })

  const secure: [string, string, string][] = [
    ['strict-transport-security', 'HSTS', 'Tells browsers to always use HTTPS for this site.'],
    ['x-content-type-options', 'X-Content-Type-Options', 'Stops browsers from guessing file types.'],
    ['content-security-policy', 'Content-Security-Policy', 'Limits where scripts can load from.'],
    ['referrer-policy', 'Referrer-Policy', 'Controls what the site shares when visitors click away.'],
  ]
  for (const [h, label, why] of secure) {
    add({
      id: h,
      group: 'Security headers',
      label,
      level: headers[h] ? 'pass' : h === 'content-security-policy' || h === 'referrer-policy' ? 'info' : 'warn',
      detail: headers[h] ? headers[h] : `Not set. ${why}`,
    })
  }
  const framing = headers['x-frame-options'] || /frame-ancestors/i.test(headers['content-security-policy'] ?? '')
  add({
    id: 'framing',
    group: 'Security headers',
    label: 'Clickjacking protection',
    level: framing ? 'pass' : 'warn',
    detail: framing ? 'X-Frame-Options or frame-ancestors is set.' : 'Other sites can load this page in a frame.',
  })
  if (headers['x-powered-by']) {
    add({ id: 'powered', group: 'Security headers', label: 'Stack disclosed', level: 'info', detail: `X-Powered-By: ${headers['x-powered-by']}` })
  }

  const weights = { pass: 1, warn: 0.5, fail: 0, info: -1 }
  const scored = checks.filter((c) => c.level !== 'info')
  const score = Math.round((scored.reduce((s, c) => s + weights[c.level], 0) / scored.length) * 100)

  return {
    requestedUrl: url.href,
    finalUrl: finalUrl.href,
    status: res.status,
    redirects,
    timeMs,
    bytes,
    contentType,
    meta,
    headings,
    images,
    links: { internal, external },
    headers,
    checks,
    score,
    checkedAt: new Date().toISOString(),
  }
}
