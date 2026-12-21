import { lookup as dnsLookup } from 'node:dns/promises'
import http from 'node:http'
import https from 'node:https'
import { isIP, type LookupFunction } from 'node:net'
import { pipeline, Readable } from 'node:stream'
import zlib from 'node:zlib'

// Network guard for the inspector.
//
// Decides whether an IP address is on the public internet, so the inspector never
// fetches loopback, private, link-local, metadata or other special-use addresses.
//
// Addresses are parsed into numbers and checked against CIDR ranges. Comparing
// strings is not safe: URL parsing and DNS can return the same address in several
// spellings (for example ::ffff:127.0.0.1 and ::ffff:7f00:1).

type Range = readonly [base: bigint, bits: number]

/** IPv4 ranges that are never fetched. */
const BLOCKED_V4: readonly Range[] = [
  v4('0.0.0.0', 8), // "this network"
  v4('10.0.0.0', 8), // private
  v4('100.64.0.0', 10), // carrier-grade NAT
  v4('127.0.0.0', 8), // loopback
  v4('169.254.0.0', 16), // link-local, cloud metadata
  v4('172.16.0.0', 12), // private
  v4('192.0.0.0', 24), // IETF protocol assignments
  v4('192.0.2.0', 24), // documentation
  v4('192.88.99.0', 24), // 6to4 relay anycast
  v4('192.168.0.0', 16), // private
  v4('198.18.0.0', 15), // benchmarking
  v4('198.51.100.0', 24), // documentation
  v4('203.0.113.0', 24), // documentation
  v4('224.0.0.0', 4), // multicast
  v4('240.0.0.0', 4), // reserved, broadcast
]

/** IPv6 prefixes whose last 32 bits are an IPv4 address that is checked with the IPv4 rules. */
const EMBEDS_V4: readonly Range[] = [
  v6('::ffff:0:0', 96), // IPv4-mapped
  v6('64:ff9b::', 96), // NAT64 well-known prefix
]

/** Only global unicast (2000::/3) can be public; these parts of it are not. */
const GLOBAL_UNICAST = v6('2000::', 3)
const BLOCKED_V6_GLOBAL: readonly Range[] = [
  v6('2001::', 23), // IETF protocol assignments, including Teredo 2001::/32
  v6('2001:db8::', 32), // documentation
  v6('2002::', 16), // 6to4, embeds an IPv4 address
  v6('3fff::', 20), // documentation
]
// Everything outside 2000::/3 is refused, which covers ::, ::1, ::/96 IPv4-compatible,
// 64:ff9b:1::/48 local NAT64, 100::/64 discard, 5f00::/16 SRv6, fc00::/7 unique local,
// fe80::/10 link-local, fec0::/10 site-local and ff00::/8 multicast.

/** Strips URL brackets and an IPv6 zone id, and lower-cases the address. */
export function normaliseAddress(input: string): string {
  let s = input.trim().toLowerCase()
  if (s.startsWith('[') && s.endsWith(']')) s = s.slice(1, -1)
  const zone = s.indexOf('%')
  if (zone !== -1) s = s.slice(0, zone)
  return s
}

/** True only for an address that is safe to fetch. Anything that does not parse is refused. */
export function isPublicAddress(input: string): boolean {
  const ip = normaliseAddress(input)
  const family = isIP(ip)
  if (family === 4) return isPublicV4(parseV4(ip))
  if (family === 6) {
    const n = parseV6(ip)
    if (n === null) return false
    if (EMBEDS_V4.some((r) => inRange(n, r, 128))) return isPublicV4(n & 0xffffffffn)
    if (!inRange(n, GLOBAL_UNICAST, 128)) return false
    return !BLOCKED_V6_GLOBAL.some((r) => inRange(n, r, 128))
  }
  return false
}

function isPublicV4(n: bigint | null): boolean {
  if (n === null) return false
  return !BLOCKED_V4.some((r) => inRange(n, r, 32))
}

function inRange(n: bigint, [base, bits]: Range, width: number): boolean {
  const shift = BigInt(width - bits)
  return n >> shift === base >> shift
}

function parseV4(ip: string): bigint | null {
  const parts = ip.split('.')
  if (parts.length !== 4) return null
  let n = 0n
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null
    const v = Number(p)
    if (v > 255) return null
    n = (n << 8n) | BigInt(v)
  }
  return n
}

function parseV6(ip: string): bigint | null {
  let s = ip
  // A dotted IPv4 tail (::ffff:1.2.3.4) becomes two hex groups.
  const tail = s.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/)
  if (tail) {
    const v = parseV4(tail[2])
    if (v === null) return null
    s = `${tail[1]}${(v >> 16n).toString(16)}:${(v & 0xffffn).toString(16)}`
  }
  const halves = s.split('::')
  if (halves.length > 2) return null
  const head = halves[0] ? halves[0].split(':') : []
  const rest = halves.length === 2 && halves[1] ? halves[1].split(':') : []
  const missing = 8 - head.length - rest.length
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null
  const groups = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill('0'), ...rest]
  let n = 0n
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null
    n = (n << 16n) | BigInt(parseInt(g, 16))
  }
  return n
}

function v4(ip: string, bits: number): Range {
  const n = parseV4(ip)
  if (n === null) throw new Error(`bad range ${ip}`)
  return [n, bits]
}

function v6(ip: string, bits: number): Range {
  const n = parseV6(ip)
  if (n === null) throw new Error(`bad range ${ip}`)
  return [n, bits]
}

export type Resolved = { address: string; family: 4 | 6 }
export type Lookup = (host: string) => Promise<{ address: string; family: number }[]>

/** The hostname has no DNS answer. */
export class DnsError extends Error {}
/** The hostname is, or resolves to, an address that is not public. */
export class BlockedAddressError extends Error {}

const systemLookup: Lookup = (host) => dnsLookup(host, { all: true, verbatim: true })

/**
 * Resolves a hostname once and returns the address to connect to. Every DNS answer must be
 * public, otherwise the request is refused. The caller connects to the returned address only,
 * so a second lookup can't swap in a private one (DNS rebinding).
 */
export async function resolvePublic(hostname: string, lookup: Lookup = systemLookup): Promise<Resolved> {
  const host = normaliseAddress(hostname)
  const family = isIP(host)
  if (family) {
    if (!isPublicAddress(host)) throw new BlockedAddressError(host)
    return { address: host, family: family === 6 ? 6 : 4 }
  }
  let answers: { address: string; family: number }[]
  try {
    answers = await lookup(host)
  } catch {
    throw new DnsError(host)
  }
  if (!answers.length) throw new DnsError(host)
  if (answers.some((a) => !isPublicAddress(a.address))) throw new BlockedAddressError(host)
  const first = answers[0]
  const address = normaliseAddress(first.address)
  return { address, family: isIP(address) === 6 ? 6 : 4 }
}

export type PinnedResponse = {
  status: number
  headers: Headers
  body: ReadableStream<Uint8Array> | null
}

const NULL_BODY_STATUSES = new Set([101, 204, 205, 304])

/**
 * Sends one GET request to `url`, connecting only to `target`, the address that was already
 * checked. The URL's hostname is still used for the Host header and for TLS (SNI and the
 * certificate check). Redirects are not followed.
 */
export function requestPinned(
  url: URL,
  target: Resolved,
  options: { headers: Record<string, string>; signal: AbortSignal },
): Promise<PinnedResponse> {
  const pinnedLookup: LookupFunction = (_hostname, lookupOptions, callback) => {
    if (lookupOptions.all) callback(null, [{ address: target.address, family: target.family }])
    else callback(null, target.address, target.family)
  }
  return new Promise((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http
    const req = client.request(
      url,
      { method: 'GET', headers: options.headers, signal: options.signal, agent: false, lookup: pinnedLookup },
      (res) => {
        const headers = new Headers()
        for (let i = 0; i + 1 < res.rawHeaders.length; i += 2) {
          try {
            headers.append(res.rawHeaders[i], res.rawHeaders[i + 1])
          } catch {
            // Skip a header that the Headers class refuses.
          }
        }
        const status = res.statusCode ?? 0
        if (NULL_BODY_STATUSES.has(status)) {
          res.resume()
          resolve({ status, headers, body: null })
          return
        }
        resolve({ status, headers, body: Readable.toWeb(decoded(res)) as ReadableStream<Uint8Array> })
      },
    )
    req.on('error', reject)
    req.end()
  })
}

/** Undoes a content encoding the server applied, as fetch() would. */
function decoded(res: http.IncomingMessage): Readable {
  const encoding = String(res.headers['content-encoding'] ?? '').trim().toLowerCase()
  const decoder =
    encoding === 'gzip' || encoding === 'x-gzip'
      ? zlib.createGunzip()
      : encoding === 'deflate'
        ? zlib.createInflate()
        : encoding === 'br'
          ? zlib.createBrotliDecompress()
          : null
  if (!decoder) return res
  return pipeline(res, decoder, () => {})
}
